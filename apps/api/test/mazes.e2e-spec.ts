import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { AuthService } from './../src/auth/auth.service.js';
import { BattlesService } from './../src/battles/battles.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { UsersService } from './../src/users/users.service.js';
import { endActiveBattles } from './helpers/battles.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

const ARIA = 'cred-demo-001';
const LEON = 'cred-demo-002';
const ADMIN = 'e2e-maze-admin';
const NAME = 'E2E 迷宮';
const TOWN = { name: '小鎮', story: '歡迎光臨', event: 'STORY' };
const MINE = { name: '礦坑', story: '', event: 'CHEST', gold: 20 };
const FOREST = { name: '森林', story: '', event: 'ENEMY', bossId: 'slime' };
const CASTLE = { name: '王城', story: '', event: 'KING', bossId: 'dungeon-king' };
const MAZE = {
  name: NAME,
  story: '',
  enabled: true,
  kingLast: true,
  rewardsPerDay: 1,
  places: [TOWN, MINE, FOREST, CASTLE],
};

// Requires a migrated and seeded database at DATABASE_URL. Resets Aria and Leon.
describe('Mazes (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let staff: Record<string, string>;
  let admin: Record<string, string>;
  let ariaId: string;
  let leonId: string;
  let baseDamage: ReturnType<typeof vi.spyOn>;

  const call = (
    headers: Record<string, string>,
    method: 'get' | 'post' | 'put' | 'delete' | 'patch',
    path: string,
    body?: object,
  ) => request(app.getHttpServer())[method](`/api/v1${path}`).set(headers).send(body);
  const create = async (changes: object = {}) =>
    (await call(admin, 'post', '/admin/mazes', { ...MAZE, ...changes }).expect(201)).body;
  const arrive = async (place: { id: string }, body: object = {}) =>
    (
      await call(staff, 'post', `/mazes/places/${place.id}/arrive`, {
        credentialValue: ARIA,
        ...body,
      }).expect(200)
    ).body;
  const openChest = (visitId: string) => call(staff, 'post', `/mazes/visits/${visitId}/open-chest`);
  const fight = (place: { id: string }, credentialValue = ARIA) =>
    call(staff, 'post', '/battles/maze', {
      credentialValue,
      placeId: place.id,
      requestId: randomUUID(),
    });
  const attack = async (battleId: string) =>
    (
      await call(staff, 'post', `/battles/${battleId}/attack`, { requestId: randomUUID() }).expect(
        201,
      )
    ).body;
  const win = async (place: { id: string }) => {
    baseDamage.mockReturnValue(999);
    const state = await attack((await fight(place).expect(201)).body.id);
    expect(state.status).toBe('victory');
    return state;
  };
  const aria = () => prisma.adventurerProfile.findUniqueOrThrow({ where: { id: ariaId } });
  const cleanUp = async () => {
    const players = { in: [ariaId, leonId] };
    await endActiveBattles(prisma);
    await prisma.maze.deleteMany({ where: { name: NAME } });
    await prisma.chest.deleteMany({ where: { adventurerId: players } });
    await prisma.playerQuest.deleteMany({ where: { playerId: players } });
    await prisma.battle.deleteMany({
      where: { playerId: players, displayId: { startsWith: 'maze-' } },
    });
    await prisma.adventurerProfile.update({
      where: { id: ariaId },
      data: { gold: 50, merit: 20, level: 2, lastSeenLevel: 2 },
    });
    await prisma.boss.update({ where: { id: 'slime' }, data: { attackPower: 6 } });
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
    await app.get(UsersService).create({ username: ADMIN, password: 'mazes-e2e', role: 'ADMIN' });
    const login = await app.get(AuthService).login({ username: ADMIN, password: 'mazes-e2e' });
    admin = { Authorization: `Bearer ${login.accessToken}` };
    const ownerOf = async (value: string) =>
      (await prisma.credential.findUniqueOrThrow({ where: { value } })).adventurerId;
    ariaId = await ownerOf(ARIA);
    leonId = await ownerOf(LEON);
  });

  beforeEach(async () => {
    await cleanUp();
    baseDamage = vi.spyOn(app.get(BattlesService) as any, 'rollBaseDamage');
  });

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    await cleanUp();
    await prisma.user.deleteMany({ where: { username: ADMIN } });
    await app.close();
  });

  it('is edited by admins and played by staff', async () => {
    await call({}, 'get', '/mazes').expect(401);
    await call(staff, 'get', '/admin/mazes').expect(403);
    await call(staff, 'post', '/admin/mazes', MAZE).expect(403);

    const maze = await create();
    expect(maze.places.map((place: any) => place.name)).toEqual(['小鎮', '礦坑', '森林', '王城']);
    expect(maze.places[2]).toMatchObject({ gold: 0, boss: { id: 'slime', name: '史萊姆' } });

    const open = async () =>
      (await call(staff, 'get', '/mazes').expect(200)).body.map(({ id }: any) => id);
    expect(await open()).toContain(maze.id);
    await call(admin, 'put', `/admin/mazes/${maze.id}`, { ...MAZE, enabled: false }).expect(200);
    expect(await open()).not.toContain(maze.id);

    await call(admin, 'delete', `/admin/mazes/${maze.id}`).expect(204);
    await call(admin, 'delete', `/admin/mazes/${maze.id}`).expect(404);
  });

  it('refuses mazes that cannot be played', async () => {
    const other = await create();
    for (const places of [
      [],
      [CASTLE, CASTLE],
      [{ ...FOREST, bossId: 'nobody' }],
      [{ name: '森林', story: '', event: 'ENEMY' }],
      [{ name: '礦坑', story: '', event: 'CHEST' }],
      [{ ...TOWN, name: '  ' }],
    ]) {
      await call(admin, 'post', '/admin/mazes', { ...MAZE, places }).expect(400);
    }
    const mine = await create();
    await call(admin, 'put', `/admin/mazes/${mine.id}`, {
      ...MAZE,
      places: [{ ...TOWN, id: other.places[0].id }],
    }).expect(400);
  });

  it('leads from the first place to the king and pays each event once', async () => {
    const { places } = await create();
    const [town, mine, forest, castle] = places;

    expect(await arrive(castle)).toMatchObject({ status: 'locked', visitId: null });
    await fight(castle).expect(409);
    await fight(forest).expect(409);

    expect(await arrive(town)).toMatchObject({ status: 'done', paid: true });

    const chest = await arrive(mine);
    expect(chest).toMatchObject({ status: 'ready', place: { event: 'CHEST', gold: 20 } });
    const opened = await Promise.all([openChest(chest.visitId), openChest(chest.visitId)]);
    expect(opened.map(({ status, body }) => [status, body])).toEqual([
      [200, { gold: 20, mazeCompleted: false }],
      [200, { gold: 20, mazeCompleted: false }],
    ]);
    expect((await aria()).gold).toBe(70);
    expect(await prisma.goldLedger.findUnique({
      where: { sourceType_sourceId: { sourceType: 'MAZE_CHEST', sourceId: chest.visitId } },
    })).toMatchObject({ amount: 20, note: `${NAME}：礦坑` });

    expect(await arrive(forest)).toMatchObject({ status: 'ready' });
    const slime = await win(forest);
    expect(slime).toMatchObject({
      bossName: '史萊姆',
      reward: { gold: 10, merit: 0, item: null, chestId: null },
    });
    await fight(forest).expect(409);
    expect(await arrive(forest)).toMatchObject({ status: 'done' });

    expect(await arrive(castle)).toMatchObject({
      status: 'ready',
      progress: [{ done: true }, { done: true }, { done: true }, { done: false }],
    });
    const king = await win(castle);
    expect(king.reward).toMatchObject({ gold: 120, merit: 20, chestId: expect.any(String) });
    expect(await aria()).toMatchObject({ gold: 200, merit: 40 });
    expect(await arrive(town)).toMatchObject({ status: 'completed' });
  });

  it('lets a loser try again without losing what was done', async () => {
    const { places } = await create({ places: [TOWN, FOREST] });
    await arrive(places[0]);
    await arrive(places[1]);
    await prisma.boss.update({ where: { id: 'slime' }, data: { attackPower: 900 } });
    baseDamage.mockReturnValue(1);
    const lost = await attack((await fight(places[1]).expect(201)).body.id);
    expect(lost).toMatchObject({ status: 'defeat', reward: null });

    expect(await arrive(places[1])).toMatchObject({
      status: 'ready',
      progress: [{ done: true }, { done: false }],
    });
    expect((await win(places[1])).reward).toMatchObject({ gold: 10 });
  });

  it('can be walked again on the same day, for fun', async () => {
    const { places } = await create({ places: [MINE, CASTLE] });
    const walk = async (startOver: boolean) => {
      const { visitId, paid } = await arrive(places[0], { startOver });
      const { body } = await openChest(visitId).expect(200);
      await arrive(places[1]);
      return { paid, gold: body.gold, reward: (await win(places[1])).reward };
    };

    expect(await walk(false)).toMatchObject({ paid: true, gold: 20, reward: { gold: 120 } });
    const paidGold = (await aria()).gold;
    expect(await arrive(places[0])).toMatchObject({ status: 'completed' });
    expect(await walk(true)).toEqual({ paid: false, gold: 0, reward: null });
    expect((await aria()).gold).toBe(paidGold);
    expect(await prisma.chest.count({ where: { adventurerId: ariaId } })).toBe(1);

    // A new day pays again
    await prisma.mazeRun.updateMany({
      where: { adventurerId: ariaId },
      data: { startedAt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    });
    expect(await arrive(places[0])).toMatchObject({ status: 'ready', paid: true });
  });

  it('runs battles at different places at the same time', async () => {
    const { places } = await create({ places: [FOREST, { ...FOREST, name: '沼澤' }] });
    await arrive(places[0]);
    await arrive(places[1], { credentialValue: LEON });
    await fight(places[0]).expect(201);
    await fight(places[0]).expect(409);
    await fight(places[1], LEON).expect(201);
  });

  it('keeps progress when an admin edits the maze during play', async () => {
    const maze = await create();
    const [town, mine] = maze.places;
    await arrive(town);
    const { body } = await call(admin, 'put', `/admin/mazes/${maze.id}`, {
      ...MAZE,
      places: [{ ...MINE, id: mine.id }, { ...TOWN, id: town.id, name: '大鎮' }],
    }).expect(200);
    expect(body.places.map(({ id }: any) => id)).toEqual([mine.id, town.id]);
    expect(await arrive(mine)).toMatchObject({
      status: 'ready',
      progress: [
        { name: '礦坑', done: false },
        { name: '大鎮', done: true },
      ],
    });
  });

  it('gives each enemy its own strength and keeps maze enemies off the boss station', async () => {
    const { places } = await create({ places: [FOREST] });
    await arrive(places[0]);
    baseDamage.mockReturnValue(1);
    const { body } = await fight(places[0]).expect(201);
    expect(body).toMatchObject({ bossHp: 60, bossAttackPower: 6 });
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const { playerHp } = await attack(body.id);
    expect(body.playerHp - playerHp).toBe(Math.max(1, 8 - body.playerDefense));

    await call(staff, 'post', '/battles', {
      credentialValue: LEON,
      bossId: 'slime',
      displayId: 'maze-e2e-station',
      requestId: randomUUID(),
    }).expect(400);
  });
});
