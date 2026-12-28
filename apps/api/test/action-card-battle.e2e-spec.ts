import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import { ActionCardType } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { endActiveBattles } from './helpers/battles.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

// Requires a migrated and seeded database at DATABASE_URL.
describe('Action Card Battle (e2e)', () => {
  let app: INestApplication<App>;
  let staff: Record<string, string>;
  let prisma: PrismaService;

  const DISABLED = 'card-e2e-disabled';

  const startBattle = async () => {
    await endActiveBattles(prisma);
    const res = await request(app.getHttpServer())
      .post('/api/v1/battles')
      .set(staff)
      .send({ credentialValue: 'cred-demo-002', bossId: 'boss-01', displayId: 'boss-e2e', requestId: randomUUID() })
      .expect(201);
    return res.body.id as string;
  };

  const playCard = (battleId: string, cardValue: string) =>
    request(app.getHttpServer())
      .post(`/api/v1/battles/${battleId}/cards`)
      .set(staff)
      .send({ cardValue, requestId: randomUUID() });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    staff = await staffAuthHeader(app);
    prisma = app.get(PrismaService);
    await prisma.actionCard.upsert({
      where: { value: DISABLED },
      update: { enabled: false },
      create: { value: DISABLED, type: ActionCardType.FIRE, enabled: false },
    });
  });

  afterAll(async () => {
    await prisma.actionCard.deleteMany({ where: { value: DISABLED } });
    await app.close();
  });

  it('AC1: lists the 12 seeded action cards, 3 per type', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/action-cards').expect(200);
    const seeded = res.body.filter((card: any) => card.value.match(/^card-\w+-00\d$/));
    expect(seeded).toHaveLength(12);
    for (const type of ['STRIKE', 'FIRE', 'WATER', 'WIND']) {
      expect(seeded.filter((card: any) => card.type === type)).toHaveLength(3);
    }
  });

  it('charges and casts a combo over HTTP', async () => {
    const battleId = await startBattle();
    const charged = await playCard(battleId, 'card-fire-001').expect(200);
    expect(charged.body).toMatchObject({ result: 'charged', castSlot: [{ type: 'FIRE' }] });

    const cast = await playCard(battleId, 'card-wind-001').expect(200);
    expect(cast.body).toMatchObject({ result: 'cast', skill: { id: 'fire-tornado' }, castSlot: [] });
    expect(cast.body.skill.damage).toBeGreaterThanOrEqual(64);
  });

  it('AC10: rejects unknown and disabled cards and unknown battles', async () => {
    const battleId = await startBattle();
    expect((await playCard(battleId, 'card-nope').expect(404)).body.code).toBe('CARD_NOT_FOUND');
    expect((await playCard(battleId, DISABLED).expect(400)).body.code).toBe('CARD_DISABLED');
    expect((await playCard('battle-missing', 'card-fire-001').expect(404)).body.code).toBe(
      'BATTLE_NOT_FOUND',
    );
    await request(app.getHttpServer())
      .post(`/api/v1/battles/${battleId}/cards`)
      .set(staff)
      .send({ requestId: randomUUID() })
      .expect(400);
  });
});
