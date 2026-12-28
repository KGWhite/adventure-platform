import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { AuthService } from './../src/auth/auth.service.js';
import { BattlesService } from './../src/battles/battles.service.js';
import { ChestsService } from './../src/chests/chests.service.js';
import { EventsService } from './../src/events/events.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { UsersService } from './../src/users/users.service.js';
import { endActiveBattles } from './helpers/battles.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

const ARIA = 'cred-demo-001';
const STATION = 'boss-chests';
const ADMIN = 'e2e-chest-admin';
const QUEST_TITLE = 'E2E 寶箱委託';
const DEFAULTS = { dropPercent: 30, maxDryWins: 3, skillPercent: 30, itemPercent: 30, gold: 50 };

// Requires a migrated and seeded database at DATABASE_URL. Resets Aria and her
// items. Every battle is won with one blow; rolls are set by each test.
describe('Treasure chests (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let staff: Record<string, string>;
  let admin: Record<string, string>;
  let ariaId: string;

  const post = (path: string, body: object = {}) =>
    request(app.getHttpServer()).post(`/api/v1${path}`).set(staff).send(body);
  const saveSettings = (settings: object, headers = admin) =>
    request(app.getHttpServer()).put('/api/v1/admin/chest-settings').set(headers).send(settings);
  const roll = (percent: number) =>
    vi.spyOn(app.get(ChestsService) as any, 'rollPercent').mockReturnValue(percent);
  const start = async (path = '/battles') =>
    (
      await post(path, {
        credentialValue: ARIA,
        displayId: STATION,
        requestId: randomUUID(),
        ...(path === '/battles' && { bossId: 'boss-01' }),
      }).expect(201)
    ).body;
  const win = async () => {
    const { id } = await start();
    const { body } = await post(`/battles/${id}/attack`, { requestId: randomUUID() }).expect(201);
    expect(body.status).toBe('victory');
    return body.reward.chestId as string | null;
  };
  const open = (id: string) => post(`/chests/${id}/open?displayId=${STATION}`);
  const giveChest = async () =>
    (
      await prisma.chest.create({
        data: { adventurerId: ariaId, sourceType: 'QUEST_REWARD', sourceId: randomUUID() },
      })
    ).id;
  const guildScan = async () =>
    (await post('/guild/scan', { credentialValue: ARIA }).expect(201)).body;
  const gold = async () =>
    (await prisma.adventurerProfile.findUniqueOrThrow({ where: { id: ariaId } })).gold;
  const cleanUp = async () => {
    await endActiveBattles(prisma);
    await prisma.chestSettings.deleteMany();
    await prisma.chest.deleteMany({ where: { adventurerId: ariaId } });
    await prisma.playerItem.deleteMany({ where: { playerId: ariaId } });
    await prisma.item.updateMany({ data: { inChests: true } });
    await prisma.playerQuest.deleteMany({ where: { playerId: ariaId } });
    await prisma.quest.deleteMany({ where: { title: QUEST_TITLE } });
    await prisma.battle.deleteMany({ where: { playerId: ariaId, displayId: STATION } });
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
    await app.get(UsersService).create({ username: ADMIN, password: 'chests-e2e', role: 'ADMIN' });
    const login = await app.get(AuthService).login({ username: ADMIN, password: 'chests-e2e' });
    admin = { Authorization: `Bearer ${login.accessToken}` };
    ariaId = (await prisma.credential.findUniqueOrThrow({ where: { value: ARIA } })).adventurerId;
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(app.get(BattlesService) as any, 'rollBaseDamage').mockReturnValue(1000);
    await cleanUp();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await cleanUp();
    await prisma.user.deleteMany({ where: { username: ADMIN } });
    await app.close();
  });

  describe('drops', () => {
    it('drops on the first victory, then by chance, and always after three dry ones', async () => {
      roll(99);
      expect(await win()).toEqual(expect.any(String));
      for (let i = 0; i < 3; i++) expect(await win()).toBeNull();
      expect(await win()).toEqual(expect.any(String));
      expect(await win()).toBeNull();

      roll(29.9);
      expect(await win()).toEqual(expect.any(String));
      expect((await guildScan()).chestIds).toHaveLength(3);
    });

    it('drops nothing from bosses when the rate is 0', async () => {
      await saveSettings({ ...DEFAULTS, dropPercent: 0 }).expect(200);
      expect(await win()).toBeNull();
    });

    it('drops nothing from training', async () => {
      await prisma.trainingSettings.deleteMany();
      const { id } = await start('/battles/training');
      for (let turn = 0; turn < 5; turn++) {
        await post(`/battles/${id}/attack`, { requestId: randomUUID() }).expect(201);
      }
      expect((await guildScan()).chestIds).toEqual([]);
      await prisma.meritLedger.deleteMany({ where: { sourceId: id } });
    });

    it('comes with a quest that promises one, once', async () => {
      const { body: quest } = await request(app.getHttpServer())
        .post('/api/v1/quests')
        .set(admin)
        .send({
          title: QUEST_TITLE,
          description: '測試用委託',
          objectiveType: 'staff_confirm',
          rewardGold: 0,
          rewardMerit: 1,
          rewardChest: true,
          enabled: true,
        })
        .expect(201);
      expect(quest.rewardChest).toBe(true);
      const { body: accepted } = await post('/player-quests', {
        credentialValue: ARIA,
        questId: quest.id,
      }).expect(201);

      const { body: paid } = await post(`/player-quests/${accepted.id}/confirm`).expect(201);
      await post(`/player-quests/${accepted.id}/confirm`).expect(201);
      expect(paid.reward.chestId).toEqual(expect.any(String));
      expect((await guildScan()).chestIds).toEqual([paid.reward.chestId]);
    });
  });

  describe('opening', () => {
    it('gives gold once, also when two phones open it together', async () => {
      roll(60);
      const id = await giveChest();
      const emit = vi.spyOn(app.get(EventsService), 'emit');

      const answers = await Promise.all([open(id).expect(200), open(id).expect(200)]);
      await open(id).expect(200);

      for (const { body } of answers) {
        expect(body).toMatchObject({ chestId: id, content: { type: 'GOLD', gold: 50 } });
      }
      expect(await gold()).toBe(100);
      expect(await prisma.goldLedger.count({ where: { sourceType: 'CHEST', sourceId: id } })).toBe(1);
      expect(emit.mock.calls.filter(([type]) => type === 'chest.opened')).toEqual([
        ['chest.opened', STATION, answers[0].body],
      ]);
      expect((await guildScan()).chestIds).toEqual([]);
    });

    it('teaches each secret skill once, then gives gold', async () => {
      roll(0);
      const skills = [];
      for (let i = 0; i < 3; i++) {
        const { body } = await open(await giveChest()).expect(200);
        skills.push(body.content.skill.id);
      }
      expect(skills.sort()).toEqual(['flame-burst', 'gale-step', 'water-shield']);
      expect((await open(await giveChest()).expect(200)).body.content).toEqual({ type: 'GOLD', gold: 50 });
    });

    it('gives only items that are allowed and not owned yet, then gold', async () => {
      roll(30);
      await prisma.item.updateMany({ data: { inChests: false } });
      await prisma.item.updateMany({
        where: { id: { in: ['item-iron-sword', 'item-chain-mail'] } },
        data: { inChests: true },
      });
      await prisma.playerItem.create({ data: { playerId: ariaId, itemId: 'item-iron-sword' } });

      const { body } = await open(await giveChest()).expect(200);
      expect(body.content).toMatchObject({ type: 'ITEM', item: { id: 'item-chain-mail' } });
      expect((await guildScan()).inventory.items).toHaveLength(2);
      expect((await open(await giveChest()).expect(200)).body.content.type).toBe('GOLD');
    });

    it('is for staff, and only for chests that exist', async () => {
      const id = await giveChest();
      await request(app.getHttpServer()).post(`/api/v1/chests/${id}/open`).expect(401);
      await open('no-such-chest').expect(404);
    });
  });

  it('casts a learned secret skill and shows it on the status screen', async () => {
    const play = (id: string, cardValue: string) =>
      post(`/battles/${id}/cards`, { cardValue, requestId: randomUUID() }).expect(200);
    const statusSecrets = async () =>
      (await post('/status/scan', { credentialValue: ARIA }).expect(200)).body.secretSkills;
    vi.spyOn(app.get(BattlesService) as any, 'rollBaseDamage').mockReturnValue(20);
    expect(await statusSecrets()).toEqual([{ learned: false }, { learned: false }, { learned: false }]);

    const before = await start();
    await play(before.id, 'card-fire-001');
    expect((await play(before.id, 'card-fire-002')).body.result).toBe('fizzled');
    await post(`/battles/${before.id}/abandon`).expect(200);

    await prisma.chest.create({
      data: {
        adventurerId: ariaId,
        sourceType: 'QUEST_REWARD',
        sourceId: randomUUID(),
        openedAt: new Date(),
        skillId: 'flame-burst',
      },
    });
    const after = await start();
    await play(after.id, 'card-fire-001');
    expect((await play(after.id, 'card-fire-002')).body).toMatchObject({
      result: 'cast',
      skill: { id: 'flame-burst', damage: 35, bossCountered: true, lockedSkill: null },
    });
    expect((await statusSecrets())[0]).toEqual({
      learned: true,
      id: 'flame-burst',
      name: '烈焰爆',
      cards: ['FIRE', 'FIRE'],
    });
  });

  it('lets only admins read and change the rates', async () => {
    const read = (headers: Record<string, string>) =>
      request(app.getHttpServer()).get('/api/v1/admin/chest-settings').set(headers);
    await read(staff).expect(403);
    expect((await read(admin).expect(200)).body).toEqual(DEFAULTS);

    await saveSettings(DEFAULTS, staff).expect(403);
    await saveSettings({ ...DEFAULTS, skillPercent: 71 }).expect(400);
    await saveSettings({ ...DEFAULTS, dropPercent: 101 }).expect(400);
    const changed = { dropPercent: 50, maxDryWins: 1, skillPercent: 0, itemPercent: 0, gold: 20 };
    await saveSettings(changed).expect(200);
    expect((await read(admin).expect(200)).body).toEqual(changed);

    roll(0);
    expect((await open(await giveChest()).expect(200)).body.content).toEqual({ type: 'GOLD', gold: 20 });
  });
});
