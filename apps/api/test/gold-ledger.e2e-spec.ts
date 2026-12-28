import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { AuthService } from './../src/auth/auth.service.js';
import { BattlesService } from './../src/battles/battles.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { UsersService } from './../src/users/users.service.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

type Headers = Record<string, string>;
type Entry = { amount: number; balanceAfter: number; sourceType: string; operator: string | null };

const ADMIN = 'e2e-gold-admin';
const KIDS = 'E2E 帳本冒險者';
const PRIZE = 'E2E 帳本獎品';
const QUEST = 'quest-defeat-black-knight'; // 200 gold, 20 merit

// Requires a migrated and seeded database at DATABASE_URL.
describe('Gold ledger (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let staff: Headers;
  let admin: Headers;
  let requestCount = 0;

  const call = (auth: Headers, method: 'get' | 'post', path: string, body?: object) =>
    request(app.getHttpServer())[method](`/api/v1${path}`).set(auth).send(body);
  const newId = () => `e2e-gold-${Date.now()}-${(requestCount += 1)}`;
  const createKid = async () => {
    const { body } = await call(admin, 'post', '/adventurers/register', {
      displayName: KIDS,
    }).expect(201);
    return { id: body.id as string, card: body.credentials[0].value as string };
  };
  const adjust = (id: string, amount: number, requestId = newId(), reason = '測試調整') =>
    call(admin, 'post', `/admin/adventurers/${id}/gold`, { amount, reason, requestId });
  const history = async (id: string): Promise<{ gold: number; entries: Entry[] }> =>
    (await call(admin, 'get', `/admin/adventurers/${id}/gold`).expect(200)).body;
  const mismatchOf = async (id: string) => {
    const { body } = await call(admin, 'get', '/admin/gold-audit').expect(200);
    return body.mismatches.find((row: { adventurerId: string }) => row.adventurerId === id);
  };
  const cleanUp = async () => {
    await prisma.user.deleteMany({ where: { adventurerProfile: { displayName: KIDS } } });
    await prisma.prize.deleteMany({ where: { name: PRIZE } });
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
    await cleanUp();
    await prisma.user.deleteMany({ where: { username: ADMIN } });

    staff = await staffAuthHeader(app);
    await app.get(UsersService).create({ username: ADMIN, password: 'e2e-password', role: 'ADMIN' });
    const { accessToken } = await app
      .get(AuthService)
      .login({ username: ADMIN, password: 'e2e-password' });
    admin = { Authorization: `Bearer ${accessToken}` };
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await cleanUp();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { username: ADMIN } });
    await app.close();
  });

  it('is for admins only', async () => {
    for (const [headers, status] of [[{}, 401], [staff, 403]] as [Headers, number][]) {
      await call(headers, 'get', '/admin/adventurers/any/gold').expect(status);
      await call(headers, 'post', '/admin/adventurers/any/gold', {}).expect(status);
      await call(headers, 'get', '/admin/gold-audit').expect(status);
    }
  });

  it('records every way gold is earned and spent, and adds up', async () => {
    const kid = await createKid();

    // Battle: the reward is the boss's, so win it with a single blow
    const battle = (
      await call(staff, 'post', '/battles', {
        credentialValue: kid.card,
        bossId: 'boss-01',
        requestId: newId(),
      }).expect(201)
    ).body;
    vi.spyOn(app.get(BattlesService) as any, 'rollBaseDamage').mockReturnValue(9999);
    const won = await call(staff, 'post', `/battles/${battle.id}/attack`, { requestId: newId() }).expect(201);
    const bossGold = won.body.reward.gold as number;

    const quest = await prisma.playerQuest.create({
      data: { playerId: kid.id, questId: QUEST, status: 'COMPLETED' },
      include: { quest: true },
    });
    await call(staff, 'post', `/player-quests/${quest.id}/claim`).expect(201);

    const shopItem = await prisma.shopItem.findFirstOrThrow({
      where: { shopId: 'shop-01', enabled: true, requiredRankId: null, item: { enabled: true } },
      orderBy: { price: 'asc' },
    });
    await call(staff, 'post', '/shops/shop-01/purchases', {
      credentialValue: kid.card,
      itemId: shopItem.itemId,
      requestId: newId(),
    }).expect(201);

    const prize = await prisma.prize.create({ data: { name: PRIZE, price: 100, stock: 5 } });
    await call(staff, 'post', '/prizes/redemptions', {
      credentialValue: kid.card,
      prizeId: prize.id,
      requestId: newId(),
    }).expect(201);
    const redemption = await prisma.prizeRedemption.findFirstOrThrow({ where: { prizeId: prize.id } });
    await call(admin, 'post', `/admin/prize-redemptions/${redemption.id}/cancel`).expect(200);
    await call(admin, 'post', `/admin/prize-redemptions/${redemption.id}/cancel`).expect(409);

    await adjust(kid.id, -5).expect(200);

    const { gold, entries } = await history(kid.id);
    expect(entries.map((e) => [e.sourceType, e.amount, e.operator]).reverse()).toEqual([
      ['BATTLE_VICTORY', bossGold, 'staff'],
      ['QUEST_REWARD', quest.quest.rewardGold, 'staff'],
      ['SHOP_PURCHASE', -shopItem.price, 'staff'],
      ['PRIZE_REDEMPTION', -100, 'staff'],
      ['PRIZE_CANCELLATION', 100, ADMIN],
      ['ADMIN_ADJUSTMENT', -5, ADMIN],
    ]);
    expect(gold).toBe(entries.reduce((sum, e) => sum + e.amount, 0));
    let balance = 0;
    for (const entry of [...entries].reverse()) {
      balance += entry.amount;
      expect(entry.balanceAfter).toBe(balance);
    }
    expect(await mismatchOf(kid.id)).toBeUndefined();
  });

  it('counts a repeated adjustment once, also when sent at the same time', async () => {
    const kid = await createKid();
    const id = newId();
    const results = await Promise.all([1, 2, 3, 4].map(() => adjust(kid.id, 70, id)));
    expect(results.map((res) => res.status)).toEqual([200, 200, 200, 200]);
    expect(await history(kid.id)).toMatchObject({ gold: 70, entries: [{ amount: 70 }] });

    // Taking everything twice: the second finds too little gold, yet succeeds
    const takeAll = newId();
    await adjust(kid.id, -70, takeAll).expect(200);
    await adjust(kid.id, -70, takeAll).expect(200);
    expect((await history(kid.id)).gold).toBe(0);

    const { body } = await adjust(kid.id, 99, id).expect(409);
    expect(body.code).toBe('REQUEST_ID_REUSED');
  });

  it('never lets the balance go below zero', async () => {
    const kid = await createKid();
    await adjust(kid.id, 100).expect(200);
    const results = await Promise.all([1, 2, 3].map(() => adjust(kid.id, -60)));
    expect(results.filter((res) => res.status === 409)).toHaveLength(2);
    expect((await history(kid.id)).gold).toBe(40);
    await expect(
      prisma.adventurerProfile.update({ where: { id: kid.id }, data: { gold: -1 } }),
    ).rejects.toThrow();
  });

  it('needs a reason and a whole amount, and an existing adventurer', async () => {
    const kid = await createKid();
    await adjust(kid.id, 10, newId(), '   ').expect(400);
    for (const amount of [0, 1.5, 100_001, -100_001]) await adjust(kid.id, amount).expect(400);
    await adjust('nobody', 10).expect(404);
    await call(admin, 'get', '/admin/adventurers/nobody/gold').expect(404);
    expect(await history(kid.id)).toEqual({ gold: 0, entries: [] });
  });

  it('reports a balance changed outside the ledger', async () => {
    const kid = await createKid();
    await adjust(kid.id, 30).expect(200);
    await prisma.adventurerProfile.update({ where: { id: kid.id }, data: { gold: 45 } });
    expect(await mismatchOf(kid.id)).toEqual({
      adventurerId: kid.id,
      displayName: KIDS,
      gold: 45,
      ledgerTotal: 30,
    });
  });
});
