import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { AuthService } from './../src/auth/auth.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { UsersService } from './../src/users/users.service.js';

const ADMIN = 'e2e-lost-card-admin';
const STAFF = 'e2e-lost-card-staff';
const NAME = 'E2E 掉卡冒險者';

// Requires a migrated and seeded database at DATABASE_URL.
describe('Lost cards and passwords (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let staffId: string;
  let staff: Record<string, string>;
  let admin: Record<string, string>;

  const call = (
    auth: Record<string, string>,
    method: 'get' | 'post' | 'put' | 'patch',
    path: string,
    body?: object,
  ) => request(app.getHttpServer())[method](`/api/v1${path}`).set(auth).send(body);
  const login = async (username: string, password: string) => {
    const { accessToken } = await app.get(AuthService).login({ username, password });
    return { Authorization: `Bearer ${accessToken}` };
  };
  const register = async () => {
    const { body } = await call(admin, 'post', '/adventurers/register', {
      displayName: NAME,
    }).expect(201);
    return { adventurerId: body.id as string, card: body.credentials[0] };
  };
  const cleanUp = () =>
    prisma.user.deleteMany({
      where: {
        OR: [
          { username: { in: [ADMIN, STAFF] } },
          { adventurerProfile: { displayName: NAME } },
        ],
      },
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

    const users = app.get(UsersService);
    await users.create({ username: ADMIN, password: 'e2e-password', role: 'ADMIN' });
    staffId = (await users.create({ username: STAFF, password: 'e2e-password', role: 'STAFF' })).id;
    admin = await login(ADMIN, 'e2e-password');
    staff = await login(STAFF, 'e2e-password');
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('refuses a lost card at every station until it is found', async () => {
    const { card } = await register();
    const body = { credentialValue: card.value };
    const stations: [string, object][] = [
      ['/guild/scan', body],
      ['/battles/scan', body],
      ['/shops/shop-01/scan', body],
      ['/status/scan', body],
    ];

    const off = await call(admin, 'patch', `/credentials/${card.id}`, { enabled: false });
    expect(off.body).toMatchObject({ id: card.id, enabled: false });
    for (const [path, payload] of stations) {
      const res = await call(staff, 'post', path, payload).expect(400);
      expect(res.body.code).toBe('CREDENTIAL_DISABLED');
    }

    await call(admin, 'patch', `/credentials/${card.id}`, { enabled: true }).expect(200);
    for (const [path, payload] of stations) {
      expect((await call(staff, 'post', path, payload)).status).toBeLessThan(300);
    }
  });

  it('replaces a card without touching the progress', async () => {
    const { adventurerId, card } = await register();
    await prisma.adventurerProfile.update({ where: { id: adventurerId }, data: { gold: 42 } });

    const { body: issued } = await call(admin, 'post', `/credentials/${card.id}/replace`).expect(201);
    expect(issued).toMatchObject({ adventurerId, type: card.type, enabled: true });
    expect(issued.value).not.toBe(card.value);

    await call(staff, 'post', '/guild/scan', { credentialValue: card.value }).expect(400);
    const scan = await call(staff, 'post', '/guild/scan', { credentialValue: issued.value });
    expect(scan.body.player).toMatchObject({ id: adventurerId, gold: 42 });
  });

  it('lets only admins manage cards and passwords', async () => {
    const { card } = await register();
    await call(staff, 'patch', `/credentials/${card.id}`, { enabled: false }).expect(403);
    await call(staff, 'post', `/credentials/${card.id}/replace`).expect(403);
    await call(staff, 'put', `/users/staff/${staffId}/password`, { password: 'x'.repeat(8) }).expect(403);
    await call(admin, 'patch', '/credentials/nope', { enabled: false }).expect(404);
    await call(admin, 'post', '/credentials/nope/replace').expect(404);
  });

  it('signs staff out everywhere when their password is reset', async () => {
    const path = `/users/staff/${staffId}/password`;
    await call(admin, 'put', path, { password: 'short' }).expect(400);
    await call(staff, 'get', '/auth/me').expect(200);

    const reset = await call(admin, 'put', path, { password: 'brand-new-password' }).expect(200);
    expect(reset.body).not.toHaveProperty('passwordHash');
    expect(reset.body).not.toHaveProperty('tokenVersion');

    await call(staff, 'get', '/auth/me').expect(401);
    await expect(login(STAFF, 'e2e-password')).rejects.toThrow('Invalid username or password');
    const again = await login(STAFF, 'brand-new-password');
    await call(again, 'get', '/auth/me').expect(200);
  });

  it('lets an admin change their own password and keeps only that session', async () => {
    const change = (auth: Record<string, string>, currentPassword: string, newPassword: string) =>
      call(auth, 'put', '/auth/password', { currentPassword, newPassword });
    const elsewhere = await login(ADMIN, 'e2e-password');

    await change({}, 'e2e-password', 'changed-password').expect(401);
    await change(await login(STAFF, 'brand-new-password'), 'brand-new-password', 'changed-password').expect(403);
    await change(admin, 'e2e-password', 'short').expect(400);
    const wrong = await change(admin, 'not-my-password', 'changed-password').expect(400);
    expect(wrong.body.code).toBe('WRONG_PASSWORD');
    await call(elsewhere, 'get', '/auth/me').expect(200);

    const { body } = await change(admin, 'e2e-password', 'changed-password').expect(200);
    expect(body.user).not.toHaveProperty('passwordHash');
    await call(elsewhere, 'get', '/auth/me').expect(401);
    admin = { Authorization: `Bearer ${body.accessToken}` };
    await call(admin, 'get', '/auth/me').expect(200);
    await expect(login(ADMIN, 'e2e-password')).rejects.toThrow('Invalid username or password');
    await login(ADMIN, 'changed-password');
  });

  it('does not reset the password of an account that is not staff', async () => {
    const { id } = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN } });
    await call(admin, 'put', `/users/staff/${id}/password`, { password: 'long-enough' }).expect(404);
    await call(admin, 'get', '/auth/me').expect(200);
  });
});
