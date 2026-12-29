import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { WebSocket } from 'ws';
import { AppModule } from './../src/app.module.js';
import { EventsService } from './../src/events/events.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { StageService } from './../src/stage/stage.service.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

const ARIA = 'cred-demo-001';
const STATION = 'e2e-screen';

interface Message {
  type: string;
  displayId?: string;
  data?: any;
}

// Requires a migrated and seeded database at DATABASE_URL.
describe('Screens (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let staff: Record<string, string>;
  let open: WebSocket[] = [];

  const post = (path: string, body: object = {}) =>
    request(app.getHttpServer()).post(`/api/v1${path}`).set(staff).send(body);
  const setStage = (nodeId: string | null) =>
    request(app.getHttpServer()).put('/api/v1/stage').set(staff).send({ nodeId }).expect(200);
  const startBattle = async (): Promise<string> =>
    (
      await post('/battles', {
        credentialValue: ARIA,
        bossId: 'boss-01',
        displayId: STATION,
        requestId: randomUUID(),
      }).expect(201)
    ).body.id;
  const attack = (id: string) => post(`/battles/${id}/attack`, { requestId: randomUUID() });

  /** Connects a screen; `next` returns its messages one by one. */
  const connect = (displayId = STATION) => {
    const { port } = app.getHttpServer().address() as AddressInfo;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?displayId=${displayId}`);
    open.push(ws);
    const messages: Message[] = [];
    const closed = new Promise<number>((resolve) => ws.on('close', resolve));
    ws.on('error', () => {});
    ws.on('message', (data) => messages.push(JSON.parse(data.toString())));
    const next = async () => {
      await vi.waitFor(() => expect(messages.length).toBeGreaterThan(0), { timeout: 2000 });
      return messages.shift()!;
    };
    return { ws, messages, closed, next };
  };

  const boot = async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    staff = await staffAuthHeader(app);
  };
  const cleanUp = () => prisma.battle.deleteMany({ where: { displayId: STATION } });

  beforeAll(async () => {
    await boot();
    await cleanUp();
  });

  afterEach(async () => {
    open.forEach((ws) => ws.terminate());
    open = [];
    vi.restoreAllMocks();
    await cleanUp();
  });

  afterAll(async () => {
    await setStage(null);
    await app.close();
  });

  it('sends the current station first, then every switch once', async () => {
    await setStage('shop-01');
    const screen = connect('stage');

    expect(await screen.next()).toMatchObject({
      type: 'screen.snapshot',
      displayId: 'stage',
      data: { stage: { nodeId: 'shop-01' }, battle: null },
    });
    await setStage('boss-01');
    expect(await screen.next()).toMatchObject({
      type: 'stage.changed',
      data: { nodeId: 'boss-01', previousNodeId: 'shop-01' },
    });
    expect(screen.messages).toEqual([]);
  });

  it('returns to the same station after a restart', async () => {
    await setStage('guild-01');
    await app.close();
    await boot();

    expect((await connect('stage').next()).data.stage.nodeId).toBe('guild-01');
  });

  it('shows turns played while the screen was away, and later ones once', async () => {
    const id = await startBattle();
    const before = connect();
    expect((await before.next()).data.battle).toMatchObject({ battleId: id, turnNumber: 0 });
    before.ws.terminate();

    await attack(id).expect(201);
    const { body: missed } = await attack(id).expect(201);

    const after = connect();
    const { battle } = (await after.next()).data;
    expect(battle).toEqual({
      battleId: id,
      player: {
        name: missed.playerName,
        rank: expect.any(String),
        hp: missed.playerHp,
        maxHp: missed.playerMaxHp,
      },
      boss: { id: 'boss-01', name: missed.bossName, hp: missed.bossHp, maxHp: missed.bossMaxHp },
      turnNumber: 2,
      exam: null,
      training: null,
      castSlot: [],
      comboDeadline: null,
    });

    await attack(id).expect(201);
    expect((await after.next()).type).toBe('battle.attack');
    expect(await after.next()).toMatchObject({ type: 'battle.damage', data: { turnNumber: 3 } });
    expect(after.messages).toEqual([]);
  });

  it('shows the running battle after a restart', async () => {
    const id = await startBattle();
    const { body: turn } = await attack(id).expect(201);
    await app.close();
    await boot();

    expect((await connect().next()).data.battle).toMatchObject({
      battleId: id,
      boss: { hp: turn.bossHp },
      turnNumber: 1,
    });
  });

  it('shows a running training run', async () => {
    const { id } = (
      await post('/battles/training', {
        credentialValue: ARIA,
        displayId: STATION,
        requestId: randomUUID(),
      }).expect(201)
    ).body;
    const { body: turn } = await attack(id).expect(201);

    expect((await connect().next()).data.battle).toMatchObject({
      battleId: id,
      training: { turnsLeft: 4, totalDamage: turn.lastTurn.playerDamage },
    });
  });

  it('holds back events until the snapshot is sent', async () => {
    const stage = app.get(StageService);
    const getStage = stage.getStage.bind(stage);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const spy = vi.spyOn(stage, 'getStage').mockImplementation(async () => {
      await held;
      return getStage();
    });
    const screen = connect();
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    app.get(EventsService).emitStationCleared({ nodeId: STATION });
    release();

    expect((await screen.next()).type).toBe('screen.snapshot');
    expect((await screen.next()).type).toBe('station.cleared');
    expect(screen.messages).toEqual([]);
  });

  it('only gets its own events and those for everyone', async () => {
    const screen = connect();
    await screen.next();
    app.get(EventsService).emitStationCleared({ nodeId: 'another-station' });
    app.get(EventsService).emitShopsChanged();

    expect((await screen.next()).type).toBe('shops.changed');
  });

  it('closes the connection when there is no snapshot, so the screen retries', async () => {
    vi.spyOn(app.get(StageService), 'getStage').mockRejectedValue(new Error('database down'));

    expect(await connect().closed).toBe(1011);
  });

  it('needs a displayId and survives malformed messages', async () => {
    expect(await connect('').closed).toBe(1008);

    const broken = connect();
    await broken.next();
    broken.ws.send('not json');
    (broken.ws as any)._socket.write(Buffer.from([0xff, 0xff, 0xff, 0xff]));
    await broken.closed;
    await request(app.getHttpServer())
      .get(`/api/v1/events/status?displayId=${STATION}`)
      .expect(200)
      .expect(({ body }) => expect(body.wsClients).toBe(0));
  });

  it('sends a heartbeat and drops screens that stopped answering', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      await app.close();
      await boot();
      const alive = connect();
      const silent = connect();
      await vi.waitFor(() => expect(alive.messages.length + silent.messages.length).toBe(2));
      // A browser that lost its network no longer answers pings
      (silent.ws as any)._receiver.removeAllListeners('ping');
      alive.messages.length = 0;

      for (let beat = 1; beat <= 3; beat++) {
        vi.advanceTimersByTime(10_000);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      expect(alive.messages.map(({ type }) => type)).toEqual(['heartbeat', 'heartbeat', 'heartbeat']);
      expect(alive.ws.readyState).toBe(WebSocket.OPEN);
      await silent.closed;
    } finally {
      vi.useRealTimers();
    }
  });
});
