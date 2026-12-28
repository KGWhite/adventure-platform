import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import type { Rank } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { AuthService } from './../src/auth/auth.service.js';
import { EventsService } from './../src/events/events.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { PromotionsService } from './../src/promotions/promotions.service.js';
import { UsersService } from './../src/users/users.service.js';
import { endActiveBattles } from './helpers/battles.js';

const ARIA = 'cred-demo-001';
const PASSWORD = 'exam-e2e-password';
const MANAGER = 'e2e-exam-manager';
const CLERK = 'e2e-exam-clerk';
const ADMIN = 'e2e-exam-admin';
const PLAYER = 'aria';

// Requires a migrated and seeded database at DATABASE_URL. Resets Aria.
describe('Promotion exam (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ariaId: string;
  let rankE: Rank;
  const tokens: Record<string, string> = {};
  const usernames = { in: [MANAGER, CLERK, ADMIN] };

  const call = (as: string, method: 'get' | 'post' | 'patch', path: string, body: object = {}) => {
    const req = request(app.getHttpServer())[method](`/api/v1${path}`);
    if (as) req.set('Authorization', `Bearer ${tokens[as]}`);
    return method === 'get' ? req : req.send(body);
  };
  const startExam = () => call(CLERK, 'post', '/battles/exam', { credentialValue: ARIA, requestId: randomUUID() });
  const attack = async (id: string) =>
    (await call(CLERK, 'post', `/battles/${id}/attack`, { requestId: randomUUID() }).expect(201)).body;
  const submit = (as: string, extra: object = {}) =>
    call(as, 'post', '/promotions', { adventurerId: ariaId, ...extra });
  const setExam = (data: Partial<Pick<Rank, 'examRequired' | 'examHp' | 'examTurnLimit'>>) =>
    prisma.rank.update({ where: { id: rankE.id }, data });
  const setAria = (rank: string, merit: number) =>
    prisma.adventurerProfile.update({
      where: { id: ariaId },
      data: { merit, currentRank: { connect: { code: rank } } },
    });
  const profile = () =>
    prisma.adventurerProfile.findUniqueOrThrow({
      where: { id: ariaId },
      include: { currentRank: true },
    });
  const clearRecords = async () => {
    await prisma.promotionRequest.deleteMany({ where: { adventurerId: ariaId } });
    await prisma.promotionExamPass.deleteMany({ where: { adventurerId: ariaId } });
  };
  const passExam = async () => {
    await setExam({ examHp: 1 });
    const battle = (await startExam().expect(201)).body;
    return attack(battle.id);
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
    ariaId = (await prisma.credential.findUniqueOrThrow({ where: { value: ARIA } })).adventurerId;
    rankE = await prisma.rank.findUniqueOrThrow({ where: { code: 'E' } });

    await prisma.user.deleteMany({ where: { username: usernames } });
    const users = app.get(UsersService);
    const staff = { password: PASSWORD, role: 'STAFF' } as const;
    await users.create({ ...staff, username: MANAGER, isGuildManager: true });
    await users.create({ ...staff, username: CLERK });
    await users.create({ username: ADMIN, password: PASSWORD, role: 'ADMIN' });
    for (const username of [...usernames.in, PLAYER]) {
      const password = username === PLAYER ? 'adventurer123' : PASSWORD;
      tokens[username] = (await app.get(AuthService).login({ username, password })).accessToken;
    }
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await endActiveBattles(prisma);
    await clearRecords();
    await setExam({ examRequired: true, examHp: 150, examTurnLimit: 8 });
    await setAria('F', 100);
  });

  afterAll(async () => {
    await clearRecords();
    const { examRequired, examHp, examTurnLimit } = rankE;
    await setExam({ examRequired, examHp, examTurnLimit });
    await setAria('F', 20);
    await prisma.user.deleteMany({ where: { username: usernames } });
    await app.close();
  });

  it('offers the exam only with enough merit', async () => {
    await setAria('F', 99);
    const res = await startExam().expect(409);
    expect(res.body.code).toBe('MERIT_TOO_LOW');
    await call('', 'post', '/battles/exam', { credentialValue: ARIA }).expect(401);
    await call(PLAYER, 'post', '/battles/exam', { credentialValue: ARIA }).expect(403);

    await setAria('F', 100);
    const scan = await call(CLERK, 'post', '/battles/scan', { credentialValue: ARIA });
    expect(scan.body.promotion.exam).toEqual({
      required: true,
      passed: false,
      hp: 150,
      turnLimit: 8,
    });
  });

  it('must be won before applying, and pays nothing itself', async () => {
    const refused = await submit(MANAGER, { approve: true }).expect(409);
    expect(refused.body.code).toBe('EXAM_REQUIRED');

    const events = app.get(EventsService);
    const emitVictory = vi.spyOn(events, 'emitBattleVictory');
    const emitReward = vi.spyOn(events, 'emitRewardReceived');
    const before = await profile();
    const won = await passExam();
    expect(won).toMatchObject({
      status: 'victory',
      reward: null,
      exam: { rank: { code: 'E' }, turnsLeft: 7 },
    });
    expect(emitVictory.mock.calls[0][1].exam?.rank.code).toBe('E');
    expect(emitReward).not.toHaveBeenCalled();
    const after = await profile();
    expect([after.gold, after.merit, after.currentRank.code]).toEqual([
      before.gold,
      before.merit,
      'F',
    ]);

    const again = await startExam().expect(409);
    expect(again.body.code).toBe('EXAM_PASSED');
    await submit(CLERK).expect(201);
  });

  it('keeps the pass after a rejection, but not for the rank after', async () => {
    await passExam();
    const { id } = (await submit(CLERK).expect(201)).body.promotion.pendingRequest;
    await call(MANAGER, 'post', `/promotions/${id}/reject`).expect(200);

    const res = await submit(MANAGER, { approve: true }).expect(201);
    expect(res.body.promotion).toMatchObject({ rank: { code: 'E' }, exam: { passed: false } });
    await setAria('E', 300);
    const refused = await submit(CLERK).expect(409);
    expect(refused.body.code).toBe('EXAM_REQUIRED');
  });

  it('is lost when the turns run out and can be retried at once', async () => {
    await setExam({ examHp: 9999, examTurnLimit: 2 });
    const battle = (await startExam().expect(201)).body;
    expect(await attack(battle.id)).toMatchObject({ status: 'active', exam: { turnsLeft: 1 } });
    const lost = await attack(battle.id);
    expect(lost).toMatchObject({ status: 'defeat', exam: { turnsLeft: 0 } });
    expect(lost.playerHp).toBeGreaterThan(0);
    await call(CLERK, 'post', `/battles/${battle.id}/attack`, { requestId: randomUUID() }).expect(409);

    expect((await submit(CLERK).expect(409)).body.code).toBe('EXAM_REQUIRED');
    expect((await profile()).merit).toBe(100);
    await startExam().expect(201);
  });

  it('counts a win on the last turn', async () => {
    await setExam({ examTurnLimit: 1 });
    expect(await passExam()).toMatchObject({ status: 'victory', exam: { turnsLeft: 0 } });
  });

  it('does not count the final blow when the pass cannot be saved', async () => {
    await setExam({ examHp: 1 });
    const { id } = (await startExam().expect(201)).body;
    vi.spyOn(app.get(PromotionsService), 'recordExamPass').mockRejectedValueOnce(
      new Error('connection lost'),
    );
    const requestId = randomUUID();
    const refused = await call(CLERK, 'post', `/battles/${id}/attack`, { requestId }).expect(503);
    expect(refused.body.code).toBe('BATTLE_NOT_SAVED');
    const battle = (await call(CLERK, 'get', `/battles/${id}`)).body;
    expect(battle).toMatchObject({ status: 'active', bossHp: 1, exam: { turnsLeft: 8 } });
    expect((await submit(CLERK).expect(409)).body.code).toBe('EXAM_REQUIRED');

    const retried = await call(CLERK, 'post', `/battles/${id}/attack`, { requestId }).expect(201);
    expect(retried.body.status).toBe('victory');
    await submit(CLERK).expect(201);
  });

  it('lets only guild managers waive the exam, with a reason', async () => {
    const refused = await submit(CLERK, { examWaiverReason: '時間不夠' }).expect(403);
    expect(refused.body.code).toBe('GUILD_MANAGER_REQUIRED');
    const blank = await submit(MANAGER, { examWaiverReason: ' ' }).expect(409);
    expect(blank.body.code).toBe('EXAM_REQUIRED');

    await submit(MANAGER, { approve: true, examWaiverReason: ' 時間不夠 ' }).expect(201);
    expect((await profile()).currentRank.code).toBe('E');
    const list = await call(ADMIN, 'get', '/promotions?status=APPROVED').expect(200);
    expect(
      list.body.find((entry: { adventurer: { id: string } }) => entry.adventurer.id === ariaId)
        .examWaiverReason,
    ).toBe('時間不夠');
  });

  it('still reviews requests sent before the exam existed', async () => {
    await setExam({ examRequired: false });
    expect((await startExam().expect(409)).body.code).toBe('EXAM_NOT_REQUIRED');
    const { id } = (await submit(CLERK).expect(201)).body.promotion.pendingRequest;
    await setExam({ examRequired: true });

    expect((await startExam().expect(409)).body.code).toBe('PROMOTION_PENDING');
    await call(MANAGER, 'post', `/promotions/${id}/approve`).expect(200);
  });

  it('lets admins change the difficulty', async () => {
    const path = `/ranks/${rankE.id}/exam`;
    const settings = { examRequired: true, examHp: 220, examTurnLimit: 6 };
    await call(MANAGER, 'patch', path, settings).expect(403);
    await call(ADMIN, 'patch', path, { ...settings, examHp: 0 }).expect(400);
    await call(ADMIN, 'patch', '/ranks/unknown/exam', settings).expect(404);
    await call(ADMIN, 'patch', path, settings).expect(200);

    const battle = (await startExam().expect(201)).body;
    expect(battle).toMatchObject({ bossMaxHp: 220, exam: { turnLimit: 6 } });
  });

  it('shows adventurers their own exam status', async () => {
    await call('', 'get', '/promotions/mine').expect(401);
    await call(ADMIN, 'get', '/promotions/mine').expect(404);
    await passExam();
    const res = await call(PLAYER, 'get', '/promotions/mine').expect(200);
    expect(res.body).toMatchObject({ nextRank: { code: 'E' }, exam: { passed: true } });
  });
});
