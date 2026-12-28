import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { EventsService } from './../src/events/events.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { ProgressionService } from './../src/progression/progression.service.js';
import { QuestsService } from './../src/quests/quests.service.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

const ARIA = 'cred-demo-001';
const QUEST = 'quest-defeat-black-knight';

// Requires a migrated and seeded database at DATABASE_URL. Resets Aria.
// A boss victory pays 120 gold and 10 merit.
describe('Boss reward payout (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let events: EventsService;
  let progression: ProgressionService;
  let quests: QuestsService;
  let staff: Record<string, string>;
  let ariaId: string;

  const post = (path: string, body: object = {}) =>
    request(app.getHttpServer()).post(`/api/v1${path}`).set(staff).send(body);
  const aria = () => prisma.adventurerProfile.findUniqueOrThrow({ where: { id: ariaId } });
  const quest = () => prisma.playerQuest.findFirstOrThrow({ where: { playerId: ariaId } });
  const winBattle = async () => {
    const battle = await post('/battles', { credentialValue: ARIA, bossId: 'boss-01' }).expect(201);
    let state = battle.body;
    while (state.status === 'active') {
      state = (await post(`/battles/${battle.body.id}/attack`).expect(201)).body;
    }
    expect(state.status).toBe('victory');
    return state;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    events = app.get(EventsService);
    progression = app.get(ProgressionService);
    quests = app.get(QuestsService);
    staff = await staffAuthHeader(app);
    const credential = await prisma.credential.findUniqueOrThrow({ where: { value: ARIA } });
    ariaId = credential.adventurerId;
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(Math, 'random').mockReturnValue(0.9999); // four turns to win
    await prisma.playerQuest.deleteMany({ where: { playerId: ariaId } });
    await prisma.adventurerProfile.update({
      where: { id: ariaId },
      data: { gold: 50, merit: 20, level: 2, lastSeenLevel: 2 },
    });
    await post('/player-quests', { credentialValue: ARIA, questId: QUEST }).expect(201);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await prisma.playerQuest.deleteMany({ where: { playerId: ariaId } });
    await app.close();
  });

  it('pays the reward and completes the quest', async () => {
    const state = await winBattle();
    expect(state.reward.status).toBe('granted');
    expect(await aria()).toMatchObject({ gold: 170, merit: 30 });
    expect((await quest()).status).toBe('COMPLETED');

    // Nothing is pending, so asking again changes nothing
    await post(`/battles/${state.id}/reward`).expect(200);
    expect(await aria()).toMatchObject({ gold: 170, merit: 30 });
  });

  it('reports a failed payout as pending and pays it on retry', async () => {
    const emitReward = vi.spyOn(events, 'emitRewardReceived');
    const emitLeaderboard = vi.spyOn(events, 'emitLeaderboardChanged');
    const sync = vi.spyOn(progression, 'syncLevel').mockRejectedValue(new Error('write failed'));

    const state = await winBattle();
    expect(state.reward.status).toBe('pending');
    expect(emitReward).not.toHaveBeenCalled();
    expect(emitLeaderboard).not.toHaveBeenCalled();
    expect(await aria()).toMatchObject({ gold: 50, merit: 20 });
    expect((await quest()).status).toBe('ACCEPTED');

    const failed = await post(`/battles/${state.id}/reward`).expect(503);
    expect(failed.body.code).toBe('REWARD_PENDING');

    sync.mockRestore();
    const retried = await post(`/battles/${state.id}/reward`).expect(200);
    expect(retried.body.reward.status).toBe('granted');
    expect(emitReward).toHaveBeenCalledTimes(1);
    expect(emitLeaderboard).toHaveBeenCalledTimes(1);
    expect(await aria()).toMatchObject({ gold: 170, merit: 30 });
    expect((await quest()).status).toBe('COMPLETED');
  });

  it('does not pay twice when only the quest progress failed', async () => {
    vi.spyOn(quests, 'onBossDefeated').mockRejectedValueOnce(new Error('write failed'));

    const state = await winBattle();
    expect(state.reward.status).toBe('pending');
    expect(await aria()).toMatchObject({ gold: 170, merit: 30 });

    await post(`/battles/${state.id}/reward`).expect(200);
    expect(await aria()).toMatchObject({ gold: 170, merit: 30 });
    expect((await quest()).status).toBe('COMPLETED');
    expect(await prisma.meritLedger.count({ where: { sourceId: state.id } })).toBe(1);
  });

  it('only pays won battles and only for staff', async () => {
    const battle = await post('/battles', { credentialValue: ARIA, bossId: 'boss-01' }).expect(201);
    await post(`/battles/${battle.body.id}/reward`).expect(400);
    await post('/battles/missing/reward').expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/battles/${battle.body.id}/reward`)
      .expect(401);
  });
});
