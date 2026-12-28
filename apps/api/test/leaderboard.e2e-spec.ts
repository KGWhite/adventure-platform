import { INestApplication } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

const PREFIX = 'e2e-leaderboard-';
// High enough to stay above any other adventurer in the database
const TOP = 1_000_000;

// Requires a migrated and seeded database at DATABASE_URL.
describe('Leaderboard (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let rankId: string;

  const addAdventurer = (name: string, merit: number) =>
    prisma.adventurerProfile.create({
      data: {
        displayName: name,
        merit,
        currentRank: { connect: { id: rankId } },
        user: { create: { username: `${PREFIX}${name}`, passwordHash: 'unused' } },
      },
    });
  const board = async () =>
    (await request(app.getHttpServer()).get('/api/v1/leaderboard').expect(200)).body.entries;
  const cleanUp = () => prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.setGlobalPrefix('api/v1');
    await app.init();
    prisma = app.get(PrismaService);
    rankId = (await prisma.rank.findFirstOrThrow({ orderBy: { order: 'asc' } })).id;
    await cleanUp();
  });

  afterEach(cleanUp);
  afterAll(() => app.close());

  it('orders by merit without login, sharing a place on equal merit', async () => {
    await addAdventurer('third', TOP + 1);
    await addAdventurer('tied-a', TOP + 5);
    await addAdventurer('tied-b', TOP + 5);
    await addAdventurer('first', TOP + 9);

    const entries = await board();
    expect(
      entries.slice(0, 4).map(({ place, name }: { place: number; name: string }) => [place, name]),
    ).toEqual([
      [1, 'first'],
      [2, 'tied-a'],
      [2, 'tied-b'],
      [4, 'third'],
    ]);
  });

  it('returns only what the big screen shows', async () => {
    await addAdventurer('first', TOP);

    const [entry] = await board();
    expect(entry).toEqual({
      place: 1,
      name: 'first',
      rank: { code: expect.any(String), name: expect.any(String) },
      level: 5,
      merit: TOP,
    });
  });

  it('lists at most ten adventurers', async () => {
    for (let i = 0; i < 11; i += 1) await addAdventurer(`many-${i}`, TOP + i);

    const entries = await board();
    expect(entries).toHaveLength(10);
    expect(entries.map(({ name }: { name: string }) => name)).not.toContain('many-0');
  });

  it('leaves out adventurers without merit', async () => {
    await addAdventurer('newcomer', 0);

    const entries = await board();
    expect(entries.every(({ merit }: { merit: number }) => merit > 0)).toBe(true);
  });
});
