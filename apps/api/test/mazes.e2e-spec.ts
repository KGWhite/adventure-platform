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
import type { Direction } from './../src/mazes/maze-maps.js';
import type { MazeWalk } from './../src/mazes/mazes.types.js';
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
  mode: 'ON_SITE',
  keepHp: false,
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
    await prisma.boss.update({ where: { id: 'dungeon-king' }, data: { attackPower: 15 } });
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

  describe('surprises', () => {
    const BOXES = { name: '怪房間', story: '', event: 'SURPRISE', gold: 15, surprises: ['BOXES'] };
    const ACTION = { ...BOXES, name: '練武場', surprises: ['ACTION'] };
    const answer = (visitId: string, body: object = {}) =>
      call(staff, 'post', `/mazes/visits/${visitId}/surprise`, body);
    /** Tests decide where the blessing is. */
    const putBlessingIn = (visitId: string, box: number) =>
      prisma.mazeVisit.update({ where: { id: visitId }, data: { draw: box } });

    it('needs options and gold', async () => {
      for (const changes of [{ surprises: [] }, { surprises: ['NOPE'] }, { gold: undefined }]) {
        await call(admin, 'post', '/admin/mazes', {
          ...MAZE,
          places: [{ ...BOXES, ...changes }],
        }).expect(400);
      }
      const { places } = await create({ places: [BOXES] });
      expect(places[0]).toMatchObject({ gold: 15, surprises: ['BOXES'] });
    });

    it('is drawn once, pays everyone the same and blesses the next battle', async () => {
      const { places } = await create({ places: [BOXES, FOREST, { ...FOREST, name: '沼澤' }] });
      const { visitId, ...arrival } = await arrive(places[0]);
      expect(arrival).toMatchObject({
        status: 'ready',
        blessed: false,
        surprise: { surprise: 'BOXES', task: null, tries: [], result: null },
      });
      expect((await arrive(places[0])).visitId).toBe(visitId);

      await putBlessingIn(visitId, 1);
      await answer(visitId).expect(400);
      await answer(visitId, { choice: 3 }).expect(400);
      const answers = await Promise.all([answer(visitId, { choice: 1 }), answer(visitId, { choice: 1 })]);
      for (const { status, body } of answers) {
        expect(status).toBe(200);
        expect(body.surprise.result).toEqual({ gold: 15, blessed: true, answer: null });
      }
      expect((await aria()).gold).toBe(65);

      expect(await arrive(places[1])).toMatchObject({ blessed: true });
      const { body: abandoned } = await fight(places[1]).expect(201);
      expect(abandoned).toMatchObject({ bossHp: 40, bossMaxHp: 60 });
      await call(staff, 'post', `/battles/${abandoned.id}/abandon`, {
        requestId: randomUUID(),
      }).expect(200);
      expect((await fight(places[1]).expect(201)).body.bossHp).toBe(40);
      await endActiveBattles(prisma);
      await win(places[1]);
      expect(await arrive(places[2])).toMatchObject({ blessed: false });
      expect((await fight(places[2]).expect(201)).body.bossHp).toBe(60);
    });

    it('pays without a blessing after the wrong box or a skip', async () => {
      const { places } = await create({ places: [BOXES, ACTION, FOREST] });
      const { visitId } = await arrive(places[0]);
      await putBlessingIn(visitId, 1);
      const wrong = await answer(visitId, { choice: 0 }).expect(200);
      expect(wrong.body.surprise.result).toEqual({ gold: 15, blessed: false, answer: null });

      const action = await arrive(places[1]);
      const skipped = await answer(action.visitId, { skip: true }).expect(200);
      expect(skipped.body.surprise.result).toEqual({ gold: 15, blessed: false, answer: null });
      expect(await arrive(places[2])).toMatchObject({ blessed: false });
      expect((await aria()).gold).toBe(80);
    });

    it('swaps a task and is done once the child did it', async () => {
      const { places } = await create({ places: [ACTION] });
      const { visitId, surprise } = await arrive(places[0]);
      const { body: other } = await call(
        staff,
        'post',
        `/mazes/visits/${visitId}/another-task`,
      ).expect(200);
      expect(other.task).not.toBe(surprise.task);
      expect((await arrive(places[0])).surprise.task).toBe(other.task);
      expect((await answer(visitId).expect(200)).body).toMatchObject({
        surprise: { task: other.task, result: { blessed: true } },
        mazeCompleted: true,
      });
    });

    it('plays rock paper scissors until someone wins, keeping the hand secret', async () => {
      const { places } = await create({ places: [{ ...BOXES, surprises: ['RPS'] }, FOREST] });
      const { visitId, surprise } = await arrive(places[0]);
      expect(surprise).toEqual({ surprise: 'RPS', task: null, tries: [], result: null });

      await putBlessingIn(visitId, 1);
      const tie = { choice: 1, turn: 0 };
      // Sent twice, counted once
      for (const { status, body } of await Promise.all([answer(visitId, tie), answer(visitId, tie)])) {
        expect(status).toBe(200);
        expect(body).toMatchObject({ surprise: { tries: [1], result: null }, mazeCompleted: false });
      }
      expect((await arrive(places[0])).surprise.tries).toEqual([1]);
      expect((await aria()).gold).toBe(50);

      await putBlessingIn(visitId, 1);
      const won = await answer(visitId, { choice: 2, turn: 1 }).expect(200);
      expect(won.body.surprise).toMatchObject({
        tries: [1, 2],
        result: { gold: 15, blessed: true, answer: 1 },
      });
    });

    it('gives two tries at a riddle, by button or element card', async () => {
      const RIDDLE = { ...BOXES, surprises: ['RIDDLE'] };
      const { places } = await create({
        places: [RIDDLE, { ...RIDDLE, name: '橋' }, { ...RIDDLE, name: '塔' }, FOREST],
      });
      // The first riddle is about a fire: the answer is water
      const start = async (place: { id: string }) => {
        const { visitId } = await arrive(place);
        await prisma.mazeVisit.update({ where: { id: visitId }, data: { draw: 0 } });
        return visitId;
      };
      const wrong = { choice: 0 };

      const first = await start(places[0]);
      await answer(first, { card: 'card-strike-001' }).expect(409);
      await answer(first, { card: 'nope' }).expect(404);
      expect((await answer(first, wrong).expect(200)).body.surprise).toMatchObject({
        task: expect.any(String),
        tries: [0],
        result: null,
      });
      const right = await answer(first, { card: 'card-water-001', turn: 1 }).expect(200);
      expect(right.body.surprise.result).toEqual({ gold: 15, blessed: true, answer: 1 });

      const second = await start(places[1]);
      await answer(second, wrong).expect(200);
      const lost = await answer(second, { choice: 2, turn: 1 }).expect(200);
      expect(lost.body.surprise.result).toEqual({ gold: 15, blessed: false, answer: 1 });

      const third = await start(places[2]);
      await answer(third, wrong).expect(200);
      const skipped = await answer(third, { skip: true }).expect(200);
      expect(skipped.body.surprise).toMatchObject({
        tries: [],
        result: { gold: 15, blessed: false, answer: null },
      });
    });

    it('pays nothing on a later run of the day', async () => {
      const { places } = await create({ places: [ACTION] });
      await answer((await arrive(places[0])).visitId).expect(200);
      const again = await arrive(places[0], { startOver: true });
      expect((await answer(again.visitId).expect(200)).body.surprise.result).toEqual({
        gold: 0,
        blessed: true,
        answer: null,
      });
      expect((await aria()).gold).toBe(65);
    });
  });

  describe('on the big screen', () => {
    const SCREEN = { mode: 'SCREEN', mapId: 'forest', keepHp: true, kingLast: false };
    // On the forest map: spot 1 is the mine, 2 the forest, K the castle
    const PLACES = [MINE, FOREST, CASTLE];

    const enter = (maze: { id: string }, body: object = {}) =>
      call(staff, 'post', `/mazes/${maze.id}/enter`, { credentialValue: ARIA, ...body });
    const walk = async (): Promise<MazeWalk> =>
      (await call(staff, 'get', '/mazes/walk').expect(200)).body.walk;
    const move = (from: number, direction: Direction) =>
      call(staff, 'post', '/mazes/walk/move', { from, direction });

    /** Presses direction keys along the shortest way to a mark on the map. */
    const walkTo = async (mark: string): Promise<MazeWalk> => {
      let state = await walk();
      const cells = state.map.rows.join('');
      const columns = state.map.rows[0].length;
      const steps: [Direction, number][] = [
        ['UP', -columns],
        ['DOWN', columns],
        ['LEFT', -1],
        ['RIGHT', 1],
      ];
      const goal = cells.indexOf(mark);
      const toGoal = new Map([[goal, 0]]);
      for (const [cell, distance] of toGoal) {
        for (const [, step] of steps) {
          const next = cell + step;
          if (cells[next] !== '#' && !toGoal.has(next)) toGoal.set(next, distance + 1);
        }
      }
      while (state.position !== goal) {
        const { position } = state;
        const [direction] = steps.find(
          ([, step]) => toGoal.get(position + step) === toGoal.get(position)! - 1,
        )!;
        state = (await move(position, direction).expect(200)).body;
        expect(state.position).not.toBe(position);
      }
      return state;
    };

    it('needs a map with room for every place', async () => {
      const refuse = (changes: object) =>
        call(admin, 'post', '/admin/mazes', { ...MAZE, ...SCREEN, ...changes }).expect(400);
      await refuse({ mapId: undefined });
      await refuse({ mapId: 'nowhere' });
      await refuse({ places: Array(6).fill(TOWN) });
      const { body } = await call(admin, 'get', '/admin/mazes/maps').expect(200);
      expect(body.map(({ id, spots }: any) => [id, spots])).toEqual([
        ['forest', 5],
        ['dungeon', 7],
        ['castle', 9],
      ]);
    });

    it('walks to the king and shows what the run brought', async () => {
      const maze = await create({ ...SCREEN, places: PLACES });
      const entrance = (await enter(maze).expect(200)).body;
      expect(entrance).toMatchObject({ here: null, trail: [entrance.position], gold: 0 });
      expect(entrance.player).toMatchObject({ name: 'Aria' });
      expect(entrance.player.id).toBeUndefined();

      // A wall, then the same press sent twice
      expect((await move(entrance.position, 'UP').expect(200)).body.position).toBe(
        entrance.position,
      );
      const first = (await move(entrance.position, 'DOWN').expect(200)).body;
      expect(first.position).not.toBe(entrance.position);
      expect((await move(entrance.position, 'DOWN').expect(200)).body).toMatchObject({
        position: first.position,
        path: [],
      });

      const mine = await walkTo('1');
      expect(mine.here).toMatchObject({ status: 'ready', place: { name: '礦坑' } });
      await openChest(mine.here!.visitId!).expect(200);
      expect(await walk()).toMatchObject({ gold: 20, here: { status: 'done' } });

      // The king is the end, with the slime left behind
      const castle = await walkTo('K');
      expect(castle).toMatchObject({ completed: false, here: { status: 'ready' } });
      await win(maze.places[2]);
      expect(await walk()).toMatchObject({ completed: true, gold: 140, paid: true });
      expect((await enter(maze).expect(200)).body).toMatchObject({ completed: true });
      expect((await enter(maze, { startOver: true }).expect(200)).body).toMatchObject({
        completed: false,
        paid: false,
        position: entrance.position,
      });
    });

    it('carries wounds to the next battle and heals a loser', async () => {
      const maze = await create({ ...SCREEN, places: PLACES });
      await enter(maze).expect(200);
      await walkTo('2');
      baseDamage.mockReturnValue(1);
      const { body: started } = await fight(maze.places[1]).expect(201);
      expect(started).toMatchObject({ displayId: 'maze-01', playerHp: started.playerMaxHp });

      // Nobody moves or leaves while fighting; the same adventurer may come back
      const { position } = await walk();
      await move(position, 'UP').expect(409);
      await call(staff, 'post', '/mazes/walk/leave').expect(409);
      await enter(maze, { credentialValue: LEON }).expect(409);
      await enter(maze).expect(200);

      const { playerHp } = await attack(started.id);
      expect(playerHp).toBeLessThan(started.playerMaxHp);
      baseDamage.mockReturnValue(999);
      expect((await attack(started.id)).status).toBe('victory');
      expect((await walk()).player.hp).toBe(playerHp);

      await walkTo('K');
      await prisma.boss.update({ where: { id: 'dungeon-king' }, data: { attackPower: 900 } });
      baseDamage.mockReturnValue(1);
      const { body: king } = await fight(maze.places[2]).expect(201);
      expect(king.playerHp).toBe(playerHp);
      expect((await attack(king.id)).status).toBe('defeat');
      expect((await walk()).player.hp).toBe(king.playerMaxHp);
      expect((await fight(maze.places[2]).expect(201)).body.playerHp).toBe(king.playerMaxHp);
    });

    it('shows one adventurer at a time and lets each continue where they left', async () => {
      const maze = await create({ ...SCREEN, places: PLACES });
      await enter(maze).expect(200);
      const { position, trail } = await walkTo('2');
      await enter(maze, { credentialValue: LEON }).expect(200);
      expect((await walk()).player.name).toBe('Leon');
      await fight(maze.places[1]).expect(409);

      expect((await enter(maze).expect(200)).body).toMatchObject({ position, trail });
      await call(staff, 'post', '/mazes/walk/leave').expect(204);
      expect(await walk()).toBeNull();
      await move(position, 'UP').expect(409);
      expect((await enter(maze).expect(200)).body).toMatchObject({ position, trail });
    });

    it('starts at the entrance again on a new map, with the places already done', async () => {
      const maze = await create({ ...SCREEN, places: PLACES });
      await enter(maze).expect(200);
      const mine = await walkTo('1');
      await openChest(mine.here!.visitId!).expect(200);
      const { places } = maze;
      await call(admin, 'put', `/admin/mazes/${maze.id}`, {
        ...MAZE,
        ...SCREEN,
        mapId: 'castle',
        places: PLACES.map((place, i) => ({ ...place, id: places[i].id })),
      }).expect(200);
      await move(mine.position, 'UP').expect(409);
      const { body } = await enter(maze).expect(200);
      expect(body).toMatchObject({ map: { id: 'castle' }, gold: 20, trail: [body.position] });
      expect(body.places.map(({ done }: any) => done)).toEqual([true, false, false]);
    });

    it('shows a surprise on the map', async () => {
      const room = { name: '怪房間', story: '', event: 'SURPRISE', gold: 15, surprises: ['ACTION'] };
      const maze = await create({ ...SCREEN, places: [room, CASTLE] });
      await enter(maze).expect(200);
      const { here } = await walkTo('1');
      expect(here).toMatchObject({ status: 'ready', surprise: { result: null } });
      await call(staff, 'post', `/mazes/visits/${here!.visitId}/surprise`, {}).expect(200);
      expect(await walk()).toMatchObject({
        gold: 15,
        blessed: true,
        here: { status: 'done', surprise: { result: { gold: 15, blessed: true, answer: null } } },
      });
      await walkTo('K');
      expect((await fight(maze.places[1]).expect(201)).body).toMatchObject({
        bossHp: 200,
        bossMaxHp: 220,
      });
    });

    it('keeps the two ways of playing apart', async () => {
      const screen = await create({ ...SCREEN, places: PLACES });
      const onSite = await create({ places: PLACES });
      await call(staff, 'post', `/mazes/places/${screen.places[0].id}/arrive`, {
        credentialValue: ARIA,
      }).expect(409);
      await enter(onSite).expect(409);
    });
  });
});
