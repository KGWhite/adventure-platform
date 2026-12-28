import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { AuthService } from './../src/auth/auth.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { UsersService } from './../src/users/users.service.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

const ADMIN = 'e2e-registration-admin';
const NAME = 'E2E 新冒險者';

// Requires a migrated and seeded database at DATABASE_URL.
describe('Adventurer registration (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let staff: Record<string, string>;
  let admin: Record<string, string>;

  const register = (body: object, auth: Record<string, string> = admin) =>
    request(app.getHttpServer()).post('/api/v1/adventurers/register').set(auth).send(body);
  const cleanUp = () =>
    prisma.user.deleteMany({
      where: { OR: [{ username: ADMIN }, { adventurerProfile: { displayName: NAME } }] },
    });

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
    await cleanUp();

    staff = await staffAuthHeader(app);
    await app.get(UsersService).create({ username: ADMIN, password: 'e2e-password', role: 'ADMIN' });
    const { accessToken } = await app
      .get(AuthService)
      .login({ username: ADMIN, password: 'e2e-password' });
    admin = { Authorization: `Bearer ${accessToken}` };
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('creates the account, the profile and a working card from a name', async () => {
    const { body } = await register({ displayName: ` ${NAME} ` }).expect(201);

    expect(body).toMatchObject({
      displayName: NAME,
      level: 1,
      gold: 0,
      merit: 0,
      currentRank: { code: 'F' },
      user: { role: 'USER' },
    });
    expect(body.user).not.toHaveProperty('passwordHash');
    expect(body.credentials).toHaveLength(1);
    expect(body.credentials[0]).toMatchObject({ type: 'QRCODE', enabled: true });

    const scan = await request(app.getHttpServer())
      .post('/api/v1/guild/scan')
      .set(staff)
      .send({ credentialValue: body.credentials[0].value });
    expect(scan.status).toBeLessThan(300);
    expect(scan.body.player).toMatchObject({ id: body.id, name: NAME });
  });

  it('gives adventurers with the same name different cards', async () => {
    const first = await register({ displayName: NAME }).expect(201);
    const second = await register({ displayName: NAME }).expect(201);
    expect(second.body.id).not.toBe(first.body.id);
    expect(second.body.credentials[0].value).not.toBe(first.body.credentials[0].value);
  });

  it('accepts a starting rank and rejects an unknown one', async () => {
    const rank = await prisma.rank.findUniqueOrThrow({ where: { code: 'E' } });
    const res = await register({ displayName: NAME, rankId: rank.id }).expect(201);
    expect(res.body.currentRank.code).toBe('E');

    const users = await prisma.user.count();
    await register({ displayName: NAME, rankId: 'no-such-rank' }).expect(400);
    expect(await prisma.user.count()).toBe(users);
  });

  it('rejects a blank or overlong name', async () => {
    await register({ displayName: '   ' }).expect(400);
    await register({ displayName: 'x'.repeat(31) }).expect(400);
  });

  it('is for admins only', async () => {
    await register({ displayName: NAME }, {}).expect(401);
    await register({ displayName: NAME }, staff).expect(403);
  });

  it('does not show card tokens to visitors', async () => {
    const adventurer = await prisma.adventurerProfile.findFirstOrThrow({
      where: { credentials: { some: {} } },
      include: { credentials: true },
    });
    const paths = [
      '/adventurers',
      `/adventurers/${adventurer.id}`,
      `/adventurers/${adventurer.id}/credentials`,
      '/credentials',
      `/credentials/${adventurer.credentials[0].id}`,
    ];
    for (const path of paths) {
      await request(app.getHttpServer()).get(`/api/v1${path}`).expect(401);
      await request(app.getHttpServer()).get(`/api/v1${path}`).set(staff).expect(200);
    }
  });
});
