import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { EventsService } from './../src/events/events.service.js';
import { GoldService } from './../src/gold/gold.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { ProgressionService } from './../src/progression/progression.service.js';
import { QuestsService } from './../src/quests/quests.service.js';
import { endActiveBattles } from './helpers/battles.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

const ARIA = 'cred-demo-001';
const QUEST = 'quest-defeat-black-knight';

// Requires a migrated and seeded database at DATABASE_URL. Resets Aria.
// A boss victory pays 120 gold and 10 merit.
describe('Boss reward payout (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let events: EventsService;
  let gold: GoldService;
  let progression: ProgressionService;
  let quests: QuestsService;
  let staff: Record<string, string>;
  let ariaId: string;

  const newId = () => randomUUID();
  const post = (path: string, body: object = {}) =>
    request(app.getHttpServer()).post(`/api/v1${path}`).set(staff).send(body);
  const aria = () => prisma.adventurerProfile.findUniqueOrThrow({ where: { id: ariaId } });
  const quest = () => prisma.playerQuest.findFirstOrThrow({ where: { playerId: ariaId } });
  const attack = (id: string, requestId = newId()) => post(`/battles/${id}/attack`, { requestId });
  // Aria's battle, one blow away from victory
  const fightToLastBlow = async () => {
    const battle = await post('/battles', {
      credentialValue: ARIA,
      bossId: 'boss-01',
      requestId: newId(),
    }).expect(201);
    for (let turn = 1; turn < 4; turn++) {
      expect((await attack(battle.body.id).expect(201)).body.status).toBe('active');
    }
    return battle.body.id as string;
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
    gold = app.get(GoldService);
    progression = app.get(ProgressionService);
    quests = app.get(QuestsService);
    staff = await staffAuthHeader(app);
    const credential = await prisma.credential.findUniqueOrThrow({ where: { value: ARIA } });
    ariaId = credential.adventurerId;
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(Math, 'random').mockReturnValue(0.9999); // four turns to win
    await endActiveBattles(prisma);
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
    const id = await fightToLastBlow();
    const won = (await attack(id).expect(201)).body;
    expect(won).toMatchObject({ status: 'victory', reward: { gold: 120, merit: 10 } });
    expect(await aria()).toMatchObject({ gold: 170, merit: 30 });
    expect((await quest()).status).toBe('COMPLETED');
    expect(await prisma.battle.findUnique({ where: { id } })).toMatchObject({
      status: 'victory',
      bossHp: 0,
      rewardGold: 120,
      rewardMerit: 10,
    });

    await attack(id).expect(409);
    expect(await aria()).toMatchObject({ gold: 170, merit: 30 });
  });

  it.each(['gold', 'level', 'quest'])(
    'does not count the final blow when saving the %s fails',
    async (part) => {
      const id = await fightToLastBlow();
      const saved = await prisma.battle.findUnique({ where: { id } });
      const emit = vi.spyOn(events, 'emit');
      const target = {
        gold: () => vi.spyOn(gold, 'change'),
        level: () => vi.spyOn(progression, 'syncLevel'),
        quest: () => vi.spyOn(quests, 'onBossDefeated'),
      }[part]!();
      target.mockRejectedValueOnce(new Error('write failed') as never);

      const requestId = newId();
      const refused = await attack(id, requestId).expect(503);
      expect(refused.body.code).toBe('BATTLE_NOT_SAVED');
      expect(emit).not.toHaveBeenCalled();
      expect(await aria()).toMatchObject({ gold: 50, merit: 20 });
      expect((await quest()).status).toBe('ACCEPTED');
      expect(await prisma.battle.findUnique({ where: { id } })).toEqual(saved);

      const won = (await attack(id, requestId).expect(201)).body;
      expect(won.status).toBe('victory');
      expect(await aria()).toMatchObject({ gold: 170, merit: 30 });
      expect((await quest()).status).toBe('COMPLETED');
      expect(await prisma.meritLedger.count({ where: { sourceId: id } })).toBe(1);
      const types = emit.mock.calls.map(([type]) => type);
      for (const type of ['battle.victory', 'reward.received', 'leaderboard.changed', 'quest.completed']) {
        expect(types.filter((emitted) => emitted === type)).toHaveLength(1);
      }
    },
  );
});
