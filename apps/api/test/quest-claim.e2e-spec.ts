import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { EventsService } from './../src/events/events.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { ProgressionService } from './../src/progression/progression.service.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

const ARIA = 'cred-demo-001';
const QUEST = 'quest-defeat-black-knight'; // 100 gold, 30 merit

// Requires a migrated and seeded database at DATABASE_URL. Resets Aria.
describe('Quest reward claim (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let events: EventsService;
  let progression: ProgressionService;
  let staff: Record<string, string>;
  let ariaId: string;

  const claim = (id: string) =>
    request(app.getHttpServer()).post(`/api/v1/player-quests/${id}/claim`).set(staff);

  const createQuest = (status: 'ACCEPTED' | 'COMPLETED') =>
    prisma.playerQuest.create({ data: { playerId: ariaId, questId: QUEST, status } });

  const payouts = (id: string) =>
    prisma.meritLedger.count({ where: { sourceType: 'QUEST_REWARD', sourceId: id } });

  const aria = () => prisma.adventurerProfile.findUniqueOrThrow({ where: { id: ariaId } });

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
    progression = app.get(ProgressionService);
    staff = await staffAuthHeader(app);
    const credential = await prisma.credential.findUniqueOrThrow({ where: { value: ARIA } });
    ariaId = credential.adventurerId;
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await prisma.playerQuest.deleteMany({ where: { playerId: ariaId } });
    await prisma.adventurerProfile.update({
      where: { id: ariaId },
      data: { gold: 50, merit: 20, level: 2, lastSeenLevel: 2 },
    });
  });

  afterAll(async () => {
    await prisma.playerQuest.deleteMany({ where: { playerId: ariaId } });
    await app.close();
  });

  it('pays gold and merit once and says so when claimed again', async () => {
    const quest = await createQuest('COMPLETED');

    const res = await claim(quest.id).expect(201);
    expect(res.body).toMatchObject({
      success: true,
      alreadyClaimed: false,
      playerQuest: { id: quest.id, status: 'claimed' },
      reward: { gold: 100, merit: 30 },
      player: { id: ariaId, name: 'Aria', gold: 150, merit: 50 },
    });
    const again = await claim(quest.id).expect(201);
    expect(again.body).toMatchObject({ alreadyClaimed: true, player: { gold: 150, merit: 50 } });

    expect(await aria()).toMatchObject({ gold: 150, merit: 50 });
    expect(await payouts(quest.id)).toBe(1);
  });

  it('pays once when the same reward is claimed concurrently', async () => {
    const quest = await createQuest('COMPLETED');
    const emitSpy = vi.spyOn(events, 'emitQuestRewardClaimed');
    const emitLeaderboard = vi.spyOn(events, 'emitLeaderboardChanged');

    const claims = await Promise.all(Array.from({ length: 5 }, () => claim(quest.id)));

    expect(claims.map((res) => res.status)).toEqual([201, 201, 201, 201, 201]);
    expect(claims.filter((res) => !res.body.alreadyClaimed)).toHaveLength(1);
    expect(await aria()).toMatchObject({ gold: 150, merit: 50 });
    expect(await payouts(quest.id)).toBe(1);
    expect(emitSpy).toHaveBeenCalledTimes(1);
    expect(emitLeaderboard).toHaveBeenCalledTimes(1);
  });

  it('pays nothing and stays claimable when a write fails', async () => {
    const quest = await createQuest('COMPLETED');
    const emitSpy = vi.spyOn(events, 'emitQuestRewardClaimed');
    vi.spyOn(progression, 'syncLevel').mockRejectedValueOnce(new Error('write failed'));

    await claim(quest.id).expect(500);
    expect(emitSpy).not.toHaveBeenCalled();
    expect(await aria()).toMatchObject({ gold: 50, merit: 20 });
    expect(await payouts(quest.id)).toBe(0);

    await claim(quest.id).expect(201);
    expect(await aria()).toMatchObject({ gold: 150, merit: 50 });
  });

  it('rejects unfinished and unknown quests', async () => {
    const quest = await createQuest('ACCEPTED');
    await claim(quest.id).expect(400);
    await claim('missing').expect(404);
    expect(await aria()).toMatchObject({ gold: 50, merit: 20 });
  });

  it('does not list a claimed quest as active after the full guild flow', async () => {
    const server = app.getHttpServer();
    const accepted = await request(server)
      .post('/api/v1/player-quests')
      .set(staff)
      .send({ credentialValue: ARIA, questId: QUEST })
      .expect(201);
    await prisma.playerQuest.update({
      where: { id: accepted.body.id },
      data: { status: 'COMPLETED', progress: 1, completedAt: new Date() },
    });
    await claim(accepted.body.id).expect(201);

    const scan = await request(server)
      .post('/api/v1/guild/scan')
      .set(staff)
      .send({ credentialValue: ARIA })
      .expect(201);
    expect(scan.body.activeQuest).toBeNull();
  });
});
