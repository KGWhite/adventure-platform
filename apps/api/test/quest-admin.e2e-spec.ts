import { randomUUID } from 'node:crypto';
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

const ARIA = 'cred-demo-001';
const TITLE = 'E2E 狩獵委託';
const ADMIN = 'e2e-quest-admin';
const DRAFT = {
  title: TITLE,
  description: '測試用委託',
  objectiveType: 'defeat_boss',
  targetId: 'boss-01',
  targetCount: 1,
  rewardGold: 70,
  rewardMerit: 7,
  requiredRankCode: null,
  enabled: true,
};

// Requires a migrated and seeded database at DATABASE_URL. Resets Aria.
describe('Quest and reward admin (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let events: EventsService;
  let staff: Record<string, string>;
  let admin: Record<string, string>;
  let ariaId: string;

  const call = (
    auth: Record<string, string>,
    method: 'get' | 'post' | 'put' | 'patch',
    path: string,
    body: object = {},
  ) => {
    const req = request(app.getHttpServer())
      [method](`/api/v1${path}`)
      .set(auth);
    return method === 'get' ? req : req.send(body);
  };
  const create = async (changes: object = {}) =>
    (await call(admin, 'post', '/quests', { ...DRAFT, ...changes }).expect(201))
      .body;
  const accept = (questId: string) =>
    call(staff, 'post', '/player-quests', { credentialValue: ARIA, questId });
  const publicIds = async () =>
    (await call({}, 'get', '/quests').expect(200)).body.map(
      (quest: { id: string }) => quest.id,
    );
  const winBattle = async () => {
    const battle = await call(staff, 'post', '/battles', {
      credentialValue: ARIA,
      bossId: 'boss-01',
      requestId: randomUUID(),
    }).expect(201);
    let state = battle.body;
    while (state.status === 'active') {
      state = (
        await call(staff, 'post', `/battles/${battle.body.id}/attack`, {
          requestId: randomUUID(),
        }).expect(
          201,
        )
      ).body;
    }
    return state;
  };
  const cleanUp = async () => {
    await prisma.playerQuest.deleteMany({ where: { playerId: ariaId } });
    await prisma.quest.deleteMany({ where: { title: TITLE } });
    await prisma.boss.update({
      where: { id: 'boss-01' },
      data: { hp: 150, maxHp: 150, attackPower: 15, rewardGold: 120, rewardMerit: 10 },
    });
  };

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
    staff = await staffAuthHeader(app);
    await prisma.user.deleteMany({ where: { username: ADMIN } });
    await app
      .get(UsersService)
      .create({ username: ADMIN, password: 'quest-e2e', role: 'ADMIN' });
    const login = await app
      .get(AuthService)
      .login({ username: ADMIN, password: 'quest-e2e' });
    admin = { Authorization: `Bearer ${login.accessToken}` };
    const credential = await prisma.credential.findUniqueOrThrow({
      where: { value: ARIA },
    });
    ariaId = credential.adventurerId;
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(Math, 'random').mockReturnValue(0.9999); // four turns to win
    await cleanUp();
    await prisma.adventurerProfile.update({
      where: { id: ariaId },
      data: {
        gold: 50,
        merit: 20,
        level: 2,
        lastSeenLevel: 2,
        currentRank: { connect: { code: 'F' } },
      },
    });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await cleanUp();
    await prisma.user.deleteMany({ where: { username: ADMIN } });
    await app.close();
  });

  it('is limited to admins', async () => {
    const boss = { maxHp: 1, attackPower: 1, rewardGold: 1, rewardMerit: 1 };
    for (const [auth, status] of [
      [{}, 401],
      [staff, 403],
    ] as const) {
      await call(auth, 'get', '/admin/quests').expect(status);
      await call(auth, 'post', '/quests', DRAFT).expect(status);
      await call(auth, 'put', '/quests/quest-starter-001', DRAFT).expect(
        status,
      );
      await call(auth, 'patch', '/bosses/boss-01', boss).expect(
        status,
      );
    }
  });

  it('creates a quest that adventurers can complete for its reward', async () => {
    const emit = vi.spyOn(events, 'emitQuestsChanged');
    const quest = await create({ title: `  ${TITLE}  ` });
    expect(quest).toMatchObject({
      title: TITLE,
      rewardGold: 70,
      rewardMerit: 7,
      enabled: true,
    });
    expect(emit).toHaveBeenCalledTimes(1);
    expect(await publicIds()).toContain(quest.id);

    const held = (await accept(quest.id).expect(201)).body;
    await winBattle();
    const claim = await call(
      staff,
      'post',
      `/player-quests/${held.id}/claim`,
    ).expect(201);
    expect(claim.body.reward).toEqual({ gold: 70, merit: 7, chestId: null });
  });

  it('rejects invalid definitions', async () => {
    const invalid = [
      { title: '   ' },
      { targetCount: 0 },
      { rewardGold: -1 },
      { rewardMerit: 1.5 },
      { rewardGold: 100_001 },
      { targetId: 'no-such-boss' },
      { requiredRankCode: 'Z' },
    ];
    for (const changes of invalid) {
      await call(admin, 'post', '/quests', { ...DRAFT, ...changes }).expect(
        400,
      );
    }
    await call(admin, 'put', '/quests/no-such-quest', DRAFT).expect(404);
    expect(await prisma.quest.count({ where: { title: TITLE } })).toBe(0);
  });

  describe('staff-confirmed quests', () => {
    const NOTE = '通關密語：星星';
    const CONFIRMED = {
      ...DRAFT,
      objectiveType: 'staff_confirm',
      targetId: undefined,
      targetCount: undefined,
      staffNote: NOTE,
      perPersonLimit: 1,
    };
    const confirm = (id: string, auth = staff) =>
      call(auth, 'post', `/player-quests/${id}/confirm`);
    const abandon = (id: string, auth = staff) =>
      call(auth, 'post', `/player-quests/${id}/abandon`);
    const scan = async () =>
      (
        await call(staff, 'post', '/guild/scan', {
          credentialValue: ARIA,
        }).expect(201)
      ).body;

    it('pays on confirmation, once, and then reaches the limit', async () => {
      const quest = await create(CONFIRMED);
      expect(quest).toMatchObject({
        objectiveType: 'staff_confirm',
        targetId: null,
        targetCount: 1,
        perPersonLimit: 1,
      });
      const held = (await accept(quest.id).expect(201)).body;
      expect(held.staffNote).toBe(NOTE);

      // Beating a boss does not finish it, and it cannot skip confirmation
      await winBattle();
      await call(staff, 'post', `/player-quests/${held.id}/claim`).expect(400);

      const before = await prisma.adventurerProfile.findUniqueOrThrow({
        where: { id: ariaId },
      });
      const results = await Promise.all(
        Array.from({ length: 4 }, () => confirm(held.id)),
      );
      expect(results.map((res) => res.status)).toEqual([201, 201, 201, 201]);
      const paid = results.filter((res) => !res.body.alreadyClaimed);
      expect(paid).toHaveLength(1);
      expect(paid[0].body).toMatchObject({
        reward: { gold: 70, merit: 7 },
        playerQuest: { status: 'claimed', progress: 1 },
      });
      expect(
        await prisma.adventurerProfile.findUniqueOrThrow({
          where: { id: ariaId },
        }),
      ).toMatchObject({ gold: before.gold + 70, merit: before.merit + 7 });
      const saved = await prisma.playerQuest.findUniqueOrThrow({
        where: { id: held.id },
        include: { confirmer: true },
      });
      expect(saved.confirmer?.username).toBe('staff');

      const offer = (await scan()).availableQuests.find(
        (entry: { id: string }) => entry.id === quest.id,
      );
      expect(offer.limitReached).toBe(true);
      expect((await accept(quest.id).expect(409)).body.code).toBe(
        'QUEST_LIMIT_REACHED',
      );
    });

    it('shows the staff note to staff and admins only', async () => {
      const quest = await create(CONFIRMED);
      await accept(quest.id).expect(201);
      const emit = vi.spyOn(events, 'emitGuildScanned');

      expect((await scan()).staffNote).toBe(NOTE);
      expect(JSON.stringify(emit.mock.calls)).not.toContain(NOTE);
      for (const path of [
        '/quests',
        `/quests/${quest.id}`,
        `/player-quests/player/${ariaId}`,
      ]) {
        const res = await call({}, 'get', path).expect(200);
        expect(res.text).toContain(TITLE);
        expect(res.text).not.toContain(NOTE);
      }
      const list = await call(admin, 'get', '/admin/quests').expect(200);
      expect(list.text).toContain(NOTE);
    });

    it('lets staff abandon an unfinished quest, which does not count', async () => {
      const quest = await create(CONFIRMED);
      const first = (await accept(quest.id).expect(201)).body;
      const emit = vi.spyOn(events, 'emitQuestAbandoned');

      await abandon(first.id).expect(201);
      await abandon(first.id).expect(409);
      await confirm(first.id).expect(400);
      expect(emit).toHaveBeenCalledTimes(1);

      const second = (await accept(quest.id).expect(201)).body;
      await confirm(second.id).expect(201);
      await abandon(second.id).expect(409);
      await abandon('missing').expect(404);
    });

    it('keeps an achieved boss quest and never confirms one by hand', async () => {
      const quest = await create();
      const held = (await accept(quest.id).expect(201)).body;
      expect(held.staffNote).toBeNull();
      await confirm(held.id).expect(400);
      await winBattle();
      await abandon(held.id).expect(409);
      await call(staff, 'post', `/player-quests/${held.id}/claim`).expect(201);
      await accept(quest.id).expect(201); // no limit set
    });

    it('gives one quest when two counters accept at once', async () => {
      const quest = await create(CONFIRMED);
      const results = await Promise.all([accept(quest.id), accept(quest.id)]);
      expect(results.map((res) => res.status).sort((a, b) => a - b)).toEqual([201, 400]);
    });

    it('is limited to staff and validates its settings', async () => {
      await confirm('any', {}).expect(401);
      await abandon('any', {}).expect(401);
      for (const changes of [
        { objectiveType: 'scripted' },
        { objectiveType: undefined },
        { perPersonLimit: 0 },
        { staffNote: 'x'.repeat(301) },
      ]) {
        await call(admin, 'post', '/quests', {
          ...CONFIRMED,
          ...changes,
        }).expect(400);
      }
    });
  });

  it('sets and clears the required rank', async () => {
    const quest = await create({ requiredRankCode: 'E' });
    expect(quest.requiredRank.code).toBe('E');
    expect((await accept(quest.id).expect(409)).body.code).toBe(
      'RANK_REQUIRED',
    );

    await call(admin, 'put', `/quests/${quest.id}`, DRAFT).expect(200);
    await accept(quest.id).expect(201);
  });

  it('hides a disabled quest but lets its holder finish it', async () => {
    const quest = await create();
    const held = (await accept(quest.id).expect(201)).body;
    await call(admin, 'put', `/quests/${quest.id}`, {
      ...DRAFT,
      enabled: false,
    }).expect(200);

    expect(await publicIds()).not.toContain(quest.id);
    const list = await call(admin, 'get', '/admin/quests').expect(200);
    expect(
      list.body.find((entry: { id: string }) => entry.id === quest.id),
    ).toMatchObject({
      enabled: false,
      activeCount: 1,
    });

    await winBattle();
    await call(staff, 'post', `/player-quests/${held.id}/claim`).expect(201);
    await accept(quest.id).expect(400);
  });

  it('shows an empty board when every quest is disabled', async () => {
    const enabled = await prisma.quest.findMany({ where: { enabled: true } });
    const ids = { id: { in: enabled.map((quest) => quest.id) } };
    await prisma.quest.updateMany({ where: ids, data: { enabled: false } });
    try {
      expect(await publicIds()).toEqual([]);
    } finally {
      await prisma.quest.updateMany({ where: ids, data: { enabled: true } });
    }
  });

  it('pays the boss reward set when the battle started', async () => {
    const setReward = (rewardGold: number, rewardMerit: number) =>
      call(admin, 'patch', '/bosses/boss-01', {
        maxHp: 150,
        attackPower: 15,
        rewardGold,
        rewardMerit,
      });

    expect((await setReward(300, 25).expect(200)).body).toMatchObject({
      rewardGold: 300,
    });
    expect((await winBattle()).reward).toMatchObject({
      gold: 300,
      merit: 25,
    });
    const aria = await prisma.adventurerProfile.findUniqueOrThrow({
      where: { id: ariaId },
    });
    expect(aria).toMatchObject({ gold: 350, merit: 45 });

    await setReward(-1, 0).expect(400);
    await call(admin, 'patch', '/bosses/nope', {
      maxHp: 1,
      attackPower: 1,
      rewardGold: 1,
      rewardMerit: 1,
    }).expect(404);
  });
});
