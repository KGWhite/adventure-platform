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

const ARIA = 'cred-demo-001';
const QUEST = 'quest-defeat-black-knight';
const PASSWORD = 'rank-up-e2e';
const MANAGER = 'e2e-rank-manager';
const CLERK = 'e2e-rank-clerk';
const PLAYER = 'e2e-rank-player';
const BOSS = 'e2e-rank-admin';

// Requires a migrated and seeded database at DATABASE_URL. Resets Aria. Exams
// are switched off here; promotion-exam.e2e-spec.ts covers them.
describe('Rank Up (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let events: EventsService;
  let ariaId: string;
  const tokens: Record<string, string> = {};

  const call = (
    as: string,
    method: 'get' | 'post' | 'patch',
    path: string,
    body: object = {},
  ) => {
    const req = request(app.getHttpServer())[method](`/api/v1${path}`);
    if (as) req.set('Authorization', `Bearer ${tokens[as]}`);
    return method === 'get' ? req : req.send(body);
  };
  const submit = (as: string, extra: object = {}) =>
    call(as, 'post', '/promotions', { adventurerId: ariaId, ...extra });
  const scan = () =>
    call(CLERK, 'post', '/guild/scan', { credentialValue: ARIA }).expect(201);
  const setAria = async (rank: string, merit: number) =>
    prisma.adventurerProfile.update({
      where: { id: ariaId },
      data: { merit, currentRank: { connect: { code: rank } } },
    });
  const ariaRank = async () =>
    (
      await prisma.adventurerProfile.findUniqueOrThrow({
        where: { id: ariaId },
        include: { currentRank: true },
      })
    ).currentRank.code;
  const usernames = { in: [MANAGER, CLERK, PLAYER, BOSS] };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    events = app.get(EventsService);
    const credential = await prisma.credential.findUniqueOrThrow({
      where: { value: ARIA },
    });
    ariaId = credential.adventurerId;
    await prisma.rank.updateMany({ data: { examRequired: false } });

    await prisma.user.deleteMany({ where: { username: usernames } });
    const users = app.get(UsersService);
    await users.create({
      username: MANAGER,
      password: PASSWORD,
      role: 'STAFF',
      isGuildManager: true,
    });
    await users.create({ username: CLERK, password: PASSWORD, role: 'STAFF' });
    await users.create({
      username: PLAYER,
      password: PASSWORD,
      isGuildManager: true,
    });
    await users.create({ username: BOSS, password: PASSWORD, role: 'ADMIN' });
    for (const username of usernames.in) {
      tokens[username] = (
        await app.get(AuthService).login({ username, password: PASSWORD })
      ).accessToken;
    }
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await prisma.promotionRequest.deleteMany({
      where: { adventurerId: ariaId },
    });
    await prisma.playerQuest.deleteMany({ where: { playerId: ariaId } });
    await prisma.quest.update({
      where: { id: QUEST },
      data: { requiredRankId: null },
    });
    await setAria('F', 100);
  });

  afterAll(async () => {
    await prisma.promotionRequest.deleteMany({
      where: { adventurerId: ariaId },
    });
    await prisma.quest.update({
      where: { id: QUEST },
      data: { requiredRankId: null },
    });
    await setAria('F', 20);
    await prisma.rank.updateMany({ data: { examRequired: true } });
    await prisma.user.deleteMany({ where: { username: usernames } });
    await app.close();
  });

  it('needs the merit threshold of the next rank', async () => {
    await setAria('F', 99);
    const refused = await submit(CLERK).expect(409);
    expect(refused.body.code).toBe('MERIT_TOO_LOW');

    await setAria('F', 100);
    const res = await submit(CLERK).expect(201);
    expect(res.body.rankUp).toBeNull();
    expect(res.body.promotion.pendingRequest.requestedBy).toBe(CLERK);
    expect(await ariaRank()).toBe('F');
  });

  it('shows the real rank and promotion status on a guild scan', async () => {
    const res = await scan();
    expect(res.body.player.rank).toBe('Rank F');
    expect(res.body.promotion).toMatchObject({
      rank: { code: 'F' },
      nextRank: { code: 'E', promotionThreshold: 100 },
      pendingRequest: null,
    });
  });

  it('lets a guild manager submit and approve in one step, and unlocks shop items', async () => {
    const emit = vi.spyOn(events, 'emitAdventurerRankUp');
    const emitLeaderboard = vi.spyOn(events, 'emitLeaderboardChanged');
    const res = await submit(MANAGER, {
      approve: true,
      displayId: 'guild-01',
    }).expect(201);

    expect(res.body.promotion.rank.code).toBe('E');
    expect(
      res.body.rankUp.unlockedItems
        .map((item: { id: string }) => item.id)
        .sort(),
    ).toEqual(['item-chain-mail', 'item-iron-sword']);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emitLeaderboard).toHaveBeenCalledTimes(1);

    const profile = await prisma.adventurerProfile.findUniqueOrThrow({
      where: { id: ariaId },
    });
    expect(profile.merit).toBe(100);
    const manager = await prisma.user.findUniqueOrThrow({
      where: { username: MANAGER },
    });
    const [record] = await prisma.promotionRequest.findMany({
      where: { adventurerId: ariaId },
    });
    expect(record).toMatchObject({
      status: 'APPROVED',
      requestedBy: manager.id,
      reviewedBy: manager.id,
    });

    const shop = await call(CLERK, 'post', '/shops/shop-01/scan', {
      credentialValue: ARIA,
    });
    expect(JSON.stringify(shop.body)).not.toContain('RANK_REQUIRED');

    // Already celebrated at the counter
    expect((await scan()).body.rankUp).toBeNull();
  });

  it('keeps reviews to admins and guild managers', async () => {
    const refused = await submit(CLERK, { approve: true }).expect(403);
    expect(refused.body.code).toBe('GUILD_MANAGER_REQUIRED');
    await submit(PLAYER).expect(403);
    await submit('').expect(401);

    const { id } = (await submit(CLERK).expect(201)).body.promotion
      .pendingRequest;
    for (const action of ['approve', 'reject']) {
      await call(CLERK, 'post', `/promotions/${id}/${action}`).expect(403);
      await call(PLAYER, 'post', `/promotions/${id}/${action}`).expect(403);
    }
    await call(MANAGER, 'get', '/promotions').expect(403);
    expect(await ariaRank()).toBe('F');
  });

  it('applies a guild manager change to a signed-in staff account at once', async () => {
    const clerk = await prisma.user.findUniqueOrThrow({
      where: { username: CLERK },
    });
    const setManager = (as: string, isGuildManager: boolean) =>
      call(as, 'patch', `/users/staff/${clerk.id}`, { isGuildManager });

    await setManager(MANAGER, true).expect(403);
    const res = await setManager(BOSS, true).expect(200);
    expect(res.body.isGuildManager).toBe(true);
    expect(res.body.passwordHash).toBeUndefined();
    await submit(CLERK, { approve: true }).expect(201);
    await setManager(BOSS, false).expect(200);

    const player = await prisma.user.findUniqueOrThrow({
      where: { username: PLAYER },
    });
    await call(BOSS, 'patch', `/users/staff/${player.id}`, {
      isGuildManager: true,
    }).expect(404);
  });

  it('allows one open request at a time, even for concurrent submissions', async () => {
    const results = await Promise.all([
      submit(CLERK),
      submit(MANAGER),
      submit(CLERK),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409, 409]);
    const refused = results.find((res) => res.status === 409);
    expect(refused?.body.code).toBe('PROMOTION_PENDING');
  });

  it('promotes once when two reviewers approve together', async () => {
    await setAria('F', 5000);
    const { id } = (await submit(CLERK).expect(201)).body.promotion
      .pendingRequest;
    const results = await Promise.all([
      call(MANAGER, 'post', `/promotions/${id}/approve`),
      call(BOSS, 'post', `/promotions/${id}/approve`),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(await ariaRank()).toBe('E');
  });

  it('refuses an approval that no longer matches the adventurer', async () => {
    const { id } = (await submit(CLERK).expect(201)).body.promotion
      .pendingRequest;
    await setAria('E', 100);
    const res = await call(MANAGER, 'post', `/promotions/${id}/approve`).expect(
      409,
    );
    expect(res.body.code).toBe('PROMOTION_OUTDATED');
    const record = await prisma.promotionRequest.findUniqueOrThrow({
      where: { id },
    });
    expect(record.status).toBe('PENDING');
  });

  it('keeps the rank on rejection and allows applying again', async () => {
    const { id } = (await submit(CLERK).expect(201)).body.promotion
      .pendingRequest;
    const res = await call(MANAGER, 'post', `/promotions/${id}/reject`, {
      note: '再練習一下',
    }).expect(200);
    expect(res.body.promotion.pendingRequest).toBeNull();
    expect(await ariaRank()).toBe('F');

    const list = await call(BOSS, 'get', '/promotions?status=REJECTED').expect(
      200,
    );
    expect(
      list.body.find((entry: { id: string }) => entry.id === id),
    ).toMatchObject({
      requestedBy: CLERK,
      reviewedBy: MANAGER,
      reviewNote: '再練習一下',
    });
    await submit(CLERK).expect(201);
  });

  it('plays the ceremony once at the next scan after a back office approval', async () => {
    const { id } = (await submit(CLERK).expect(201)).body.promotion
      .pendingRequest;
    const emit = vi.spyOn(events, 'emitAdventurerRankUp');
    await call(BOSS, 'post', `/promotions/${id}/approve`).expect(200);
    expect(emit).not.toHaveBeenCalled();

    expect((await scan()).body.rankUp).toMatchObject({
      fromRank: { code: 'F' },
      toRank: { code: 'E' },
    });
    expect(emit).toHaveBeenCalledTimes(1);
    expect((await scan()).body.rankUp).toBeNull();
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('stops at the highest rank', async () => {
    await setAria('S', 99_999);
    expect((await scan()).body.promotion.nextRank).toBeNull();
    const res = await submit(MANAGER, { approve: true }).expect(409);
    expect(res.body.code).toBe('MAX_RANK');
  });

  it('enforces the rank a quest requires', async () => {
    await prisma.quest.update({
      where: { id: QUEST },
      data: { requiredRank: { connect: { code: 'E' } } },
    });
    const accept = () =>
      call(CLERK, 'post', '/player-quests', {
        credentialValue: ARIA,
        questId: QUEST,
      });
    const refused = await accept().expect(409);
    expect(refused.body.code).toBe('RANK_REQUIRED');
    await setAria('E', 100);
    await accept().expect(201);
  });
});
