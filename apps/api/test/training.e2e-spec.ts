import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { AuthService } from './../src/auth/auth.service.js';
import { BattlesService } from './../src/battles/battles.service.js';
import { EventsService } from './../src/events/events.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { QuestsService } from './../src/quests/quests.service.js';
import { UsersService } from './../src/users/users.service.js';
import { endActiveBattles } from './helpers/battles.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

const ARIA = 'cred-demo-001';
const STATION = 'training-01';
const ADMIN = 'e2e-training-admin';
const HOUR_MS = 60 * 60 * 1000;

// Requires a migrated and seeded database at DATABASE_URL. Resets Aria.
// Every plain blow deals 40.
describe('Training (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let staff: Record<string, string>;
  let admin: Record<string, string>;
  let ariaId: string;

  const post = (path: string, body: object = {}) =>
    request(app.getHttpServer()).post(`/api/v1${path}`).set(staff).send(body);
  const start = (requestId = randomUUID(), displayId = STATION) =>
    post('/battles/training', { credentialValue: ARIA, displayId, requestId });
  const attack = (id: string, requestId = randomUUID()) =>
    post(`/battles/${id}/attack`, { requestId });
  const finish = async (id: string, turns = 5) => {
    for (let turn = 1; turn < turns; turn++) await attack(id).expect(201);
    return (await attack(id).expect(201)).body;
  };
  const run = async () => finish((await start().expect(201)).body.id);
  const aria = () => prisma.adventurerProfile.findUniqueOrThrow({ where: { id: ariaId } });
  const scan = async () =>
    (await post('/battles/scan', { credentialValue: ARIA, displayId: STATION }).expect(201)).body;
  const saveSettings = (settings: object, headers = admin) =>
    request(app.getHttpServer()).put('/api/v1/training/settings').set(headers).send(settings);
  const cleanUp = async () => {
    await endActiveBattles(prisma);
    await prisma.trainingSettings.deleteMany();
    await prisma.battle.deleteMany({ where: { playerId: ariaId, displayId: { startsWith: 'training' } } });
    await prisma.goldLedger.deleteMany({ where: { adventurerId: ariaId, sourceType: 'TRAINING' } });
    await prisma.meritLedger.deleteMany({ where: { adventurerId: ariaId, sourceType: 'TRAINING' } });
    await prisma.adventurerProfile.update({
      where: { id: ariaId },
      data: { gold: 50, merit: 20, level: 2, lastSeenLevel: 2 },
    });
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
    staff = await staffAuthHeader(app);
    await prisma.user.deleteMany({ where: { username: ADMIN } });
    await app.get(UsersService).create({ username: ADMIN, password: 'training-e2e', role: 'ADMIN' });
    const login = await app.get(AuthService).login({ username: ADMIN, password: 'training-e2e' });
    admin = { Authorization: `Bearer ${login.accessToken}` };
    ariaId = (await prisma.credential.findUniqueOrThrow({ where: { value: ARIA } })).adventurerId;
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(app.get(BattlesService) as any, 'rollBaseDamage').mockReturnValue(40);
    await cleanUp();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await cleanUp();
    await prisma.user.deleteMany({ where: { username: ADMIN } });
    await app.close();
  });

  it('ends after five turns without a counter-attack and pays gold and merit', async () => {
    const { body: started } = await start().expect(201);
    expect(started).toMatchObject({
      bossName: '木人',
      training: { turnLimit: 5, turnsLeft: 5, paid: true, totalDamage: 0, bestHit: 0 },
    });

    for (let turn = 1; turn <= 3; turn++) await attack(started.id).expect(201);
    // An attack card with a charged element: element slash, 1.5 times the damage
    await post(`/battles/${started.id}/cards`, {
      cardValue: 'card-fire-001',
      requestId: randomUUID(),
    }).expect(200);
    const slash = await post(`/battles/${started.id}/cards`, {
      cardValue: 'card-strike-001',
      requestId: randomUUID(),
    }).expect(200);
    expect(slash.body.battle).toMatchObject({ status: 'active', training: { turnsLeft: 1 } });

    const emit = vi.spyOn(app.get(EventsService), 'emit');
    const { body: finished } = await attack(started.id).expect(201);
    expect(finished).toMatchObject({
      status: 'completed',
      playerHp: started.playerHp,
      training: { turnsLeft: 0, paid: true, totalDamage: 220, bestHit: 60 },
      reward: { gold: 10, merit: 5, item: null },
    });
    expect(emit).toHaveBeenCalledWith(
      'training.completed',
      STATION,
      expect.objectContaining({ training: finished.training }),
    );
    expect(await aria()).toMatchObject({ gold: 60, merit: 25 });
    const source = { sourceType: 'TRAINING' as const, sourceId: started.id };
    expect(await prisma.goldLedger.count({ where: { ...source, amount: 10 } })).toBe(1);
    expect(await prisma.meritLedger.count({ where: { ...source, amount: 5 } })).toBe(1);
    await attack(started.id).expect(409);
  });

  it('pays three runs a day and still allows more', async () => {
    expect((await scan()).paidTrainingLeft).toBe(3);
    for (let i = 0; i < 3; i++) await run();
    expect((await scan()).paidTrainingLeft).toBe(0);

    const extra = await run();
    expect(extra).toMatchObject({ status: 'completed', reward: null, training: { paid: false } });
    expect(await aria()).toMatchObject({ gold: 80, merit: 35 });

    // The next day
    const paid = await prisma.battle.findMany({ where: { playerId: ariaId, paidTraining: true } });
    expect(paid).toHaveLength(3);
    await prisma.battle.updateMany({
      where: { playerId: ariaId, paidTraining: true },
      data: { endedAt: new Date(Date.now() - 24 * HOUR_MS) },
    });
    expect((await scan()).paidTrainingLeft).toBe(3);
  });

  it('pays only one of two runs that finish together for the last paid one', async () => {
    await saveSettings({ turnLimit: 1, rewardGold: 10, rewardMerit: 5, paidRunsPerDay: 1 }).expect(200);
    const runs = [
      (await start().expect(201)).body,
      (await start(randomUUID(), 'training-02').expect(201)).body,
    ];

    const results = await Promise.all(runs.map(({ id }) => attack(id).expect(201)));
    expect(results.filter(({ body }) => body.reward !== null)).toHaveLength(1);
    expect((await aria()).gold).toBe(60);
  });

  it('counts a repeated last blow once', async () => {
    const { id } = (await start().expect(201)).body;
    for (let turn = 1; turn < 5; turn++) await attack(id).expect(201);
    const last = randomUUID();
    await attack(id, last).expect(201);
    await attack(id, last).expect(201);
    expect((await aria()).gold).toBe(60);
  });

  it('pays nothing for an abandoned run, which does not count', async () => {
    const { id } = (await start().expect(201)).body;
    await attack(id).expect(201);
    await post(`/battles/${id}/abandon`).expect(200);
    expect(await aria()).toMatchObject({ gold: 50, merit: 20 });
    expect((await scan()).paidTrainingLeft).toBe(3);
  });

  it('does not advance a boss quest', async () => {
    const progress = vi.spyOn(app.get(QuestsService), 'onBossDefeated');
    await run();
    expect(progress).not.toHaveBeenCalled();
  });

  it('lets only admins change the rules', async () => {
    const settings = { turnLimit: 2, rewardGold: 30, rewardMerit: 0, paidRunsPerDay: 1 };
    const read = async () =>
      (await request(app.getHttpServer()).get('/api/v1/training/settings').expect(200)).body;
    expect(await read()).toEqual({ turnLimit: 5, rewardGold: 10, rewardMerit: 5, paidRunsPerDay: 3 });

    await saveSettings(settings, staff).expect(403);
    await saveSettings({ ...settings, turnLimit: 0 }).expect(400);
    await saveSettings(settings).expect(200);
    expect(await read()).toEqual(settings);

    const finished = await finish((await start().expect(201)).body.id, 2);
    expect(finished).toMatchObject({ status: 'completed', reward: { gold: 30, merit: 0 } });
    expect((await scan()).paidTrainingLeft).toBe(0);
  });
});
