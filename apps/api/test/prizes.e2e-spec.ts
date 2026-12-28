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

type Headers = Record<string, string>;

const ADMIN = 'e2e-prize-admin';
const KIDS = 'E2E 兌換冒險者';
const PRIZE = 'E2E 測試獎品';
const DRAFT = {
  name: PRIZE,
  description: '',
  iconKey: 'sticker',
  price: 100,
  stock: 5,
  perPersonLimit: 1,
  requiredRankCode: null as string | null,
  sortOrder: 900,
  enabled: true,
};

// Requires a migrated and seeded database at DATABASE_URL.
describe('Prize redemption (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let events: EventsService;
  let staff: Headers;
  let admin: Headers;
  let requestCount = 0;

  const call = (auth: Headers, method: 'get' | 'post' | 'put', path: string, body?: object) =>
    request(app.getHttpServer())[method](`/api/v1${path}`).set(auth).send(body);
  const createPrize = async (changes: object = {}) =>
    (await call(admin, 'post', '/admin/prizes', { ...DRAFT, ...changes }).expect(201)).body;
  const createKid = async (gold: number, suffix = '') => {
    const { body } = await call(admin, 'post', '/adventurers/register', {
      displayName: KIDS + suffix,
    }).expect(201);
    await prisma.adventurerProfile.update({ where: { id: body.id }, data: { gold } });
    return { id: body.id as string, card: body.credentials[0].value as string };
  };
  const redeem = (card: string, prizeId: string, requestId = `e2e-prize-${(requestCount += 1)}`) =>
    call(staff, 'post', '/prizes/redemptions', { credentialValue: card, prizeId, requestId });
  const goldOf = async (id: string) =>
    (await prisma.adventurerProfile.findUniqueOrThrow({ where: { id } })).gold;
  const stockOf = async (id: string) =>
    (await prisma.prize.findUniqueOrThrow({ where: { id } })).stock;
  const countOf = (prizeId: string) => prisma.prizeRedemption.count({ where: { prizeId } });
  const cleanUp = async () => {
    await prisma.user.deleteMany({
      where: { adventurerProfile: { displayName: { startsWith: KIDS } } },
    });
    await prisma.prize.deleteMany({ where: { name: { startsWith: PRIZE } } });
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

  it('limits redeeming to staff and management to admins', async () => {
    await call({}, 'post', '/prizes/scan', {}).expect(401);
    await call({}, 'post', '/prizes/preview', {}).expect(401);
    await call({}, 'post', '/prizes/redemptions', {}).expect(401);
    await call({}, 'get', '/prizes/redemptions/mine').expect(401);
    await call({}, 'get', '/admin/prizes').expect(401);

    await call(staff, 'get', '/admin/prizes').expect(403);
    await call(staff, 'post', '/admin/prizes', DRAFT).expect(403);
    await call(staff, 'post', '/admin/prizes/any/stock', { change: 1 }).expect(403);
    await call(staff, 'get', '/admin/prize-redemptions').expect(403);
    await call(staff, 'post', '/admin/prize-redemptions/any/cancel').expect(403);
  });

  it('lists open prizes publicly and hides closed ones', async () => {
    const open = await createPrize();
    const closed = await createPrize({ enabled: false });

    const { body } = await call({}, 'get', '/prizes').expect(200);
    const ids = body.map((prize: { id: string }) => prize.id);
    expect(ids).toContain(open.id);
    expect(ids).not.toContain(closed.id);
  });

  it('takes gold and stock, keeps merit, and shows the result on the display', async () => {
    const prize = await createPrize();
    const kid = await createKid(250);
    await prisma.adventurerProfile.update({ where: { id: kid.id }, data: { merit: 30 } });
    const emit = vi.spyOn(events, 'emit');

    const { body } = await redeem(kid.card, prize.id).expect(201);
    expect(body).toMatchObject({ price: 100, prize: { name: PRIZE }, player: { gold: 150 } });
    expect(body.prizes.find(({ id }: { id: string }) => id === prize.id)).toMatchObject({
      stock: 4,
      redeemedCount: 1,
      lockedReason: 'LIMIT_REACHED',
    });
    expect(await stockOf(prize.id)).toBe(4);
    const profile = await prisma.adventurerProfile.findUniqueOrThrow({ where: { id: kid.id } });
    expect(profile).toMatchObject({ gold: 150, merit: 30 });
    expect(emit).toHaveBeenCalledWith('prize.redeemed', 'prize-01', body);
    expect(JSON.stringify(emit.mock.calls)).not.toContain(kid.card);
  });

  it('refuses a prize the adventurer cannot have and charges nothing', async () => {
    const kid = await createKid(500);
    const poor = await createKid(99);
    const expectRefused = async (card: string, changes: object, code: string) => {
      const prize = await createPrize(changes);
      const { body: scan } = await call(staff, 'post', '/prizes/scan', {
        credentialValue: card,
      }).expect(200);
      expect(scan.prizes.find(({ id }: { id: string }) => id === prize.id).lockedReason).toBe(code);
      const res = await redeem(card, prize.id).expect(409);
      expect(res.body.code).toBe(code);
      expect(await countOf(prize.id)).toBe(0);
    };

    await expectRefused(poor.card, {}, 'INSUFFICIENT_GOLD');
    await expectRefused(kid.card, { stock: 0 }, 'OUT_OF_STOCK');
    await expectRefused(kid.card, { requiredRankCode: 'E' }, 'RANK_REQUIRED');

    const closed = await createPrize({ enabled: false });
    expect((await redeem(kid.card, closed.id).expect(400)).body.code).toBe('PRIZE_NOT_AVAILABLE');
    expect((await redeem(kid.card, 'missing').expect(400)).body.code).toBe('PRIZE_NOT_AVAILABLE');
    expect(await goldOf(kid.id)).toBe(500);
    expect(await goldOf(poor.id)).toBe(99);
  });

  it('refuses a disabled card', async () => {
    const prize = await createPrize();
    const kid = await createKid(500);
    await prisma.credential.updateMany({ where: { value: kid.card }, data: { enabled: false } });

    expect((await redeem(kid.card, prize.id).expect(400)).body.code).toBe('CREDENTIAL_DISABLED');
  });

  it('charges once when the same request arrives several times', async () => {
    const prize = await createPrize();
    const kid = await createKid(500);

    const results = await Promise.all(
      Array.from({ length: 5 }, () => redeem(kid.card, prize.id, 'e2e-prize-repeat')),
    );
    expect(results.map(({ status }) => status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(results.map(({ body }) => body.redemptionId)).size).toBe(1);
    expect(await goldOf(kid.id)).toBe(400);
    expect(await stockOf(prize.id)).toBe(4);

    const other = await createPrize();
    const reused = await redeem(kid.card, other.id, 'e2e-prize-repeat').expect(409);
    expect(reused.body.code).toBe('REQUEST_ID_REUSED');
  });

  it('never exceeds the per-person limit or the gold when requests race', async () => {
    const prize = await createPrize({ perPersonLimit: 2 });
    const kid = await createKid(500);

    const statuses = (
      await Promise.all(Array.from({ length: 5 }, () => redeem(kid.card, prize.id)))
    ).map(({ status }) => status);
    expect(statuses.sort((a, b) => a - b)).toEqual([201, 201, 409, 409, 409]);
    expect(await goldOf(kid.id)).toBe(300);
  });

  it('gives the last one to a single adventurer', async () => {
    const prize = await createPrize({ stock: 1 });
    const kids = [];
    for (let i = 0; i < 4; i += 1) kids.push(await createKid(100, `-${i}`));

    const statuses = (await Promise.all(kids.map(({ card }) => redeem(card, prize.id)))).map(
      ({ status }) => status,
    );
    expect(statuses.sort((a, b) => a - b)).toEqual([201, 409, 409, 409]);
    expect(await stockOf(prize.id)).toBe(0);
  });

  it('cancels once, returning the gold and the stock and allowing another try', async () => {
    const prize = await createPrize();
    const kid = await createKid(100);
    const { redemptionId } = (await redeem(kid.card, prize.id).expect(201)).body;
    // The amount paid is returned, whatever the prize costs by now
    await call(admin, 'put', `/admin/prizes/${prize.id}`, toUpdate({ price: 40 })).expect(200);

    const cancel = () => call(admin, 'post', `/admin/prize-redemptions/${redemptionId}/cancel`);
    const statuses = (await Promise.all([cancel(), cancel(), cancel()])).map(
      ({ status }) => status,
    );
    expect(statuses.sort((a, b) => a - b)).toEqual([200, 409, 409]);
    expect(await goldOf(kid.id)).toBe(100);
    expect(await stockOf(prize.id)).toBe(5);

    await redeem(kid.card, prize.id).expect(201);
    expect(await goldOf(kid.id)).toBe(60);

    const { body } = await call(
      admin,
      'get',
      `/admin/prize-redemptions?search=${encodeURIComponent(KIDS)}`,
    ).expect(200);
    expect(body).toHaveLength(2);
    expect(body[0]).toMatchObject({ price: 40, redeemedBy: 'staff', cancelledAt: null });
    expect(body[1]).toMatchObject({ price: 100, cancelledBy: ADMIN });
  });

  it('keeps stock when a prize is edited and never adjusts it below zero', async () => {
    const prize = await createPrize();
    const kid = await createKid(100);
    await redeem(kid.card, prize.id).expect(201);
    const emit = vi.spyOn(events, 'emitPrizesChanged');

    const updated = await call(
      admin,
      'put',
      `/admin/prizes/${prize.id}`,
      toUpdate({ perPersonLimit: 3 }),
    ).expect(200);
    expect(updated.body).toMatchObject({ stock: 4, perPersonLimit: 3, redeemedCount: 1 });

    const adjust = (change: number) =>
      call(admin, 'post', `/admin/prizes/${prize.id}/stock`, { change });
    expect((await adjust(6).expect(200)).body.stock).toBe(10);
    expect((await adjust(-11).expect(409)).body.code).toBe('STOCK_OUT_OF_RANGE');
    expect((await adjust(-10).expect(200)).body.stock).toBe(0);
    expect(emit).toHaveBeenCalledTimes(3);
  });

  it('rejects invalid prizes', async () => {
    for (const changes of [
      { name: ' ' },
      { price: 0 },
      { stock: -1 },
      { perPersonLimit: 0 },
      { requiredRankCode: 'Z' },
    ]) {
      await call(admin, 'post', '/admin/prizes', { ...DRAFT, ...changes }).expect(400);
    }
    await call(admin, 'put', '/admin/prizes/missing', toUpdate()).expect(404);
  });

  it('shows adventurers only their own redemptions', async () => {
    const prize = await createPrize();
    const kid = await createKid(100);
    await redeem(kid.card, prize.id).expect(201);
    // Registered adventurers have no password of their own yet
    const aria = await prisma.user.findUniqueOrThrow({ where: { username: 'aria' } });
    const { username } = await prisma.user.update({
      where: { id: (await prisma.adventurerProfile.findUniqueOrThrow({ where: { id: kid.id } })).userId },
      data: { passwordHash: aria.passwordHash },
    });
    const namesFor = async (name: string) => {
      const { accessToken } = await app
        .get(AuthService)
        .login({ username: name, password: 'adventurer123' });
      const auth = { Authorization: `Bearer ${accessToken}` };
      const { body } = await call(auth, 'get', '/prizes/redemptions/mine').expect(200);
      return body.map(({ prizeName }: { prizeName: string }) => prizeName);
    };

    expect(await namesFor(username)).toEqual([PRIZE]);
    expect(await namesFor('aria')).not.toContain(PRIZE);
  });
});

function toUpdate(changes: object = {}) {
  const { stock: _stock, ...body } = DRAFT;
  return { ...body, ...changes };
}
