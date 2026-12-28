import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { BattlesService } from './../src/battles/battles.service.js';
import { EventsService } from './../src/events/events.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { endActiveBattles } from './helpers/battles.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

const ARIA = 'cred-demo-001';
const STATION = 'boss-recovery';

// Requires a migrated and seeded database at DATABASE_URL. Resets Aria.
// Every blow is set to deal 45 of the boss's 150 HP.
describe('Battle recovery (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let staff: Record<string, string>;
  let ariaId: string;

  const newId = () => randomUUID();
  const post = (path: string, body: object = {}) =>
    request(app.getHttpServer()).post(`/api/v1${path}`).set(staff).send(body);
  const active = async () =>
    (
      await request(app.getHttpServer())
        .get(`/api/v1/battles/active?displayId=${STATION}`)
        .set(staff)
        .expect(200)
    ).body.battle;
  const start = (requestId = newId(), path = '/battles') =>
    post(path, {
      credentialValue: ARIA,
      displayId: STATION,
      requestId,
      ...(path === '/battles' && { bossId: 'boss-01' }),
    });
  const attack = (id: string, requestId = newId()) => post(`/battles/${id}/attack`, { requestId });
  const play = (id: string, cardValue: string, requestId = newId()) =>
    post(`/battles/${id}/cards`, { cardValue, requestId });
  const aria = () => prisma.adventurerProfile.findUniqueOrThrow({ where: { id: ariaId } });
  const emittedTypes = () => {
    const spy = vi.spyOn(app.get(EventsService), 'emit');
    return () => spy.mock.calls.map(([type]) => type);
  };

  const fixDamage = () =>
    vi.spyOn(app.get(BattlesService) as any, 'rollBaseDamage').mockReturnValue(45);
  const boot = async () => {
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
    fixDamage();
  };
  // Everything the API kept in memory is gone afterwards
  const restart = async () => {
    await app.close();
    await boot();
  };

  beforeAll(async () => {
    await boot();
    ariaId = (await prisma.credential.findUniqueOrThrow({ where: { value: ARIA } })).adventurerId;
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    fixDamage();
    await endActiveBattles(prisma);
    await prisma.playerQuest.deleteMany({ where: { playerId: ariaId } });
    await prisma.promotionExamPass.deleteMany({ where: { adventurerId: ariaId } });
    await prisma.adventurerProfile.update({
      where: { id: ariaId },
      data: { gold: 50, merit: 100, level: 5, lastSeenLevel: 5 },
    });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await endActiveBattles(prisma);
    await prisma.promotionExamPass.deleteMany({ where: { adventurerId: ariaId } });
    await prisma.adventurerProfile.update({
      where: { id: ariaId },
      data: { gold: 50, merit: 20, level: 2, lastSeenLevel: 2 },
    });
    await app.close();
  });

  it('goes on after a restart and pays once', async () => {
    const { id } = (await start().expect(201)).body;
    await attack(id).expect(201);
    const lastRequest = newId();
    const before = (await attack(id, lastRequest).expect(201)).body;
    expect((await play(id, 'card-fire-001').expect(200)).body.result).toBe('charged');

    await restart();

    // The charging card is cancelled, everything else is as it was
    expect(await active()).toEqual({ ...before, castSlot: [], comboDeadline: null });
    expect((await attack(id, lastRequest).expect(201)).body.bossHp).toBe(before.bossHp);
    expect((await play(id, 'card-fire-001').expect(200)).body.result).toBe('charged');
    expect((await attack(id).expect(201)).body.lastTurn.turnNumber).toBe(3);
    const winningRequest = newId();
    expect((await attack(id, winningRequest).expect(201)).body.status).toBe('victory');
    expect(await active()).toBeNull();

    await restart();
    const again = (await attack(id, winningRequest).expect(201)).body;
    expect(again).toMatchObject({ status: 'victory', reward: { gold: 120, merit: 10 } });
    expect(await aria()).toMatchObject({ gold: 170, merit: 110 });
    expect(await prisma.goldLedger.count({ where: { sourceId: id } })).toBe(1);
  });

  it('goes on with a promotion exam after a restart', async () => {
    const { id, exam } = (await start(newId(), '/battles/exam').expect(201)).body;
    await attack(id).expect(201);
    await restart();

    expect(await active()).toMatchObject({ id, exam: { turnsLeft: exam.turnLimit - 1 } });
    await prisma.battle.update({
      where: { id },
      data: { state: { ...(await active()), bossHp: 1 } },
    });
    await restart();
    expect((await attack(id).expect(201)).body).toMatchObject({ status: 'victory', reward: null });
    expect(await prisma.promotionExamPass.count({ where: { adventurerId: ariaId } })).toBe(1);
    expect(await aria()).toMatchObject({ gold: 50, merit: 100 });
  });

  it('counts a repeated request once', async () => {
    const startId = newId();
    const [first, second] = await Promise.all([start(startId), start(startId)]);
    expect(first.body.id).toBe(second.body.id);
    const { id } = first.body;

    const types = emittedTypes();
    const attackId = newId();
    const [one, two] = await Promise.all([attack(id, attackId), attack(id, attackId)]);
    expect(one.body).toEqual(two.body);
    expect(one.body.bossHp).toBe(105);

    // Without the request ID the second would fizzle the first
    const fire = newId();
    await play(id, 'card-fire-001', fire).expect(200);
    expect((await play(id, 'card-fire-001', fire).expect(200)).body).toMatchObject({
      result: 'charged',
      castSlot: [{ type: 'FIRE' }],
    });
    const wind = newId();
    const cast = (await play(id, 'card-wind-001', wind).expect(200)).body;
    expect(cast.skill).toMatchObject({ id: 'fire-tornado', damage: 90 });
    expect((await play(id, 'card-wind-001', wind).expect(200)).body).toEqual(cast);

    expect(types()).toEqual([
      'battle.attack',
      'battle.damage',
      'card.scanned',
      'card.scanned',
      'skill.cast',
      'battle.damage',
    ]);

    const reused = await play(id, 'card-fire-001', attackId).expect(409);
    expect(reused.body.code).toBe('REQUEST_ID_REUSED');
  });

  it('requires a request ID', async () => {
    await post('/battles', { credentialValue: ARIA, bossId: 'boss-01' }).expect(400);
    await post('/battles/any/attack').expect(400);
  });

  it('allows one battle per station until it is abandoned', async () => {
    const { id } = (await start().expect(201)).body;
    expect((await start().expect(409)).body.code).toBe('BATTLE_IN_PROGRESS');
    expect((await start(newId(), '/battles/exam').expect(409)).body.code).toBe('BATTLE_IN_PROGRESS');

    const types = emittedTypes();
    expect((await post(`/battles/${id}/abandon`).expect(200)).body.status).toBe('abandoned');
    await post(`/battles/${id}/abandon`).expect(200);
    expect(types()).toEqual(['station.cleared']);
    expect((await attack(id).expect(409)).body.code).toBe('BATTLE_NOT_ACTIVE');
    expect(await aria()).toMatchObject({ gold: 50, merit: 100 });
    await start().expect(201);

    await post('/battles/missing/abandon').expect(404);
    await request(app.getHttpServer()).post(`/api/v1/battles/${id}/abandon`).expect(401);
    await request(app.getHttpServer()).get('/api/v1/battles/active').expect(401);
  });

  it('keeps the charged card when the combo cannot be saved', async () => {
    const { id } = (await start().expect(201)).body;
    await play(id, 'card-fire-001').expect(200);
    vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('connection lost'));
    const types = emittedTypes();
    const wind = newId();
    expect((await play(id, 'card-wind-001', wind).expect(503)).body.code).toBe('BATTLE_NOT_SAVED');
    expect(types()).toEqual([]);

    const cast = (await play(id, 'card-wind-001', wind).expect(200)).body;
    expect(cast).toMatchObject({ skill: { id: 'fire-tornado', damage: 90 }, battle: { bossHp: 60 } });
  });

  it('finds a turn that was saved although the database reported an error', async () => {
    const { id } = (await start().expect(201)).body;
    const transaction = prisma.$transaction.bind(prisma);
    vi.spyOn(prisma, '$transaction').mockImplementationOnce((async (run: never) => {
      await transaction(run);
      throw new Error('connection lost');
    }) as never);
    const types = emittedTypes();
    const requestId = newId();
    await attack(id, requestId).expect(503);
    expect(types()).toEqual([]);

    expect((await attack(id, requestId).expect(201)).body.bossHp).toBe(105);
    expect(types()).toEqual(['battle.damage']);
    expect((await attack(id).expect(201)).body.bossHp).toBe(60);
  });

  it('answers 503 instead of an unknown adventurer while the database is down', async () => {
    vi.spyOn(prisma.credential, 'findUnique').mockRejectedValue(
      new Prisma.PrismaClientInitializationError('connection refused', 'test'),
    );
    const scan = await post('/battles/scan', { credentialValue: ARIA }).expect(503);
    expect(scan.body.code).toBe('DATABASE_UNAVAILABLE');
    expect((await start().expect(503)).body.code).toBe('DATABASE_UNAVAILABLE');
  });
});
