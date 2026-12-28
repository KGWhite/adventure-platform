import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { AuthService } from './../src/auth/auth.service.js';
import { EventsService } from './../src/events/events.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { UsersService } from './../src/users/users.service.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

const ADMIN = 'e2e-shop-admin';
const BUYER = 'E2E 商店顧客';
const NAME = 'E2E 測試之弓';
const ITEMS = '/admin/shops/shop-01/items';
const DRAFT = {
  name: NAME,
  description: '測試用商品',
  type: 'WEAPON',
  attack: 5,
  defense: 0,
  iconKey: 'bow',
  price: 60,
  requiredRankCode: null as string | null,
  sortOrder: 50,
  enabled: true,
};

// Requires a migrated and seeded database at DATABASE_URL.
describe('Shop admin (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let events: EventsService;
  let staff: Record<string, string>;
  let admin: Record<string, string>;
  let buyerId: string;
  let card: string;

  const call = (
    auth: Record<string, string>,
    method: 'get' | 'post' | 'put',
    path: string,
    body?: object,
  ) => request(app.getHttpServer())[method](`/api/v1${path}`).set(auth).send(body);
  const create = async (changes: object = {}) =>
    (await call(admin, 'post', ITEMS, { ...DRAFT, ...changes }).expect(201)).body;
  const offer = async (itemId: string) => {
    const { body } = await call(staff, 'post', '/shops/shop-01/scan', {
      credentialValue: card,
    }).expect(200);
    return body.items.find((item: { itemId: string }) => item.itemId === itemId);
  };
  const buy = (itemId: string) =>
    call(staff, 'post', '/shops/shop-01/purchases', {
      credentialValue: card,
      itemId,
      equip: true,
      requestId: `e2e-shop-admin-${itemId}`,
    });
  const cleanUp = async () => {
    await prisma.user.deleteMany({
      where: { OR: [{ username: ADMIN }, { adventurerProfile: { displayName: BUYER } }] },
    });
    await prisma.shopItem.deleteMany({ where: { item: { name: NAME } } });
    await prisma.item.deleteMany({ where: { name: NAME } });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    events = app.get(EventsService);
    await cleanUp();

    staff = await staffAuthHeader(app);
    await app.get(UsersService).create({ username: ADMIN, password: 'e2e-password', role: 'ADMIN' });
    const { accessToken } = await app
      .get(AuthService)
      .login({ username: ADMIN, password: 'e2e-password' });
    admin = { Authorization: `Bearer ${accessToken}` };

    const buyer = await call(admin, 'post', '/adventurers/register', { displayName: BUYER });
    buyerId = buyer.body.id;
    card = buyer.body.credentials[0].value;
    await prisma.adventurerProfile.update({ where: { id: buyerId }, data: { gold: 1000 } });
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('sells a new item and applies later stat changes to its owner', async () => {
    const emit = vi.spyOn(events, 'emit');
    const item = await create();
    expect(item).toMatchObject({ name: NAME, price: 60, enabled: true, ownerCount: 0 });
    expect(emit).toHaveBeenCalledWith('shops.changed', 'all', {});
    emit.mockRestore();

    const bought = await buy(item.itemId).expect(201);
    expect(bought.body.player).toMatchObject({ gold: 940, attack: 5 });

    const saved = await call(admin, 'put', `${ITEMS}/${item.itemId}`, { ...DRAFT, attack: 9 });
    expect(saved.body).toMatchObject({ attack: 9, ownerCount: 1 });
    const inventory = await call({}, 'get', `/players/${buyerId}/inventory`).expect(200);
    expect(inventory.body.attack).toBe(9);
  });

  it('takes an item off sale but keeps it in the admin list', async () => {
    const item = await create();
    await call(admin, 'put', `${ITEMS}/${item.itemId}`, { ...DRAFT, enabled: false }).expect(200);

    expect(await offer(item.itemId)).toBeUndefined();
    expect((await buy(item.itemId)).status).toBeGreaterThanOrEqual(400);
    const list = await call(admin, 'get', ITEMS).expect(200);
    expect(list.body).toContainEqual(
      expect.objectContaining({ itemId: item.itemId, enabled: false }),
    );
  });

  it('sets and removes the rank limit and the price', async () => {
    const item = await create({ requiredRankCode: 'E', price: 70 });
    expect(await offer(item.itemId)).toMatchObject({ price: 70, lockedReason: 'RANK_REQUIRED' });

    await call(admin, 'put', `${ITEMS}/${item.itemId}`, { ...DRAFT, price: 80 }).expect(200);
    expect(await offer(item.itemId)).toMatchObject({
      price: 80,
      requiredRank: null,
      lockedReason: null,
    });
  });

  it('rejects invalid items', async () => {
    const invalid = [
      { name: ' ' },
      { price: -1 },
      { price: 1.5 },
      { attack: 100 },
      { type: 'HAT' },
      { requiredRankCode: 'NOPE' },
    ];
    for (const changes of invalid) {
      await call(admin, 'post', ITEMS, { ...DRAFT, ...changes }).expect(400);
    }

    const item = await create();
    await call(admin, 'put', `${ITEMS}/${item.itemId}`, { ...DRAFT, type: 'ARMOR' }).expect(400);
    await call(admin, 'put', `${ITEMS}/no-such-item`, DRAFT).expect(404);
    await call(admin, 'get', '/admin/shops/no-such-shop/items').expect(404);
  });

  it('is for admins only', async () => {
    await call({}, 'get', ITEMS).expect(401);
    await call(staff, 'get', ITEMS).expect(403);
    await call(staff, 'post', ITEMS, DRAFT).expect(403);
    await call(staff, 'put', `${ITEMS}/item-iron-sword`, DRAFT).expect(403);
  });
});
