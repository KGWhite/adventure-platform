import { INestApplication } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { MAX_FAILURES_PER_ACCOUNT } from './../src/auth/login-limiter.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { UsersService } from './../src/users/users.service.js';
import { staffAuthHeader } from './helpers/staff-auth.js';

// Requires a migrated and seeded database at DATABASE_URL.
const ADMIN = 'e2e-hardening-admin';
const PASSWORD = 'e2e-password';

describe('Production hardening (e2e)', () => {
  let app: INestApplication<App>;

  const login = (username: string, password: string) =>
    request(app.getHttpServer()).post('/api/v1/auth/login').send({ username, password });

  const removeAdmin = () =>
    app.get(PrismaService).user.deleteMany({ where: { username: ADMIN } });

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.setGlobalPrefix('api/v1');
    await app.init();
    await removeAdmin();
    await app.get(UsersService).create({ username: ADMIN, password: PASSWORD, role: 'ADMIN' });
  });

  afterEach(async () => {
    await removeAdmin();
    await app.close();
  });

  it('stops password guessing without blocking other accounts', async () => {
    for (let i = 0; i < MAX_FAILURES_PER_ACCOUNT; i += 1) {
      await login('staff', `guess-${i}`).expect(401);
    }

    const blocked = await login('staff', 'staff123').expect(429);
    expect(blocked.body.code).toBe('TOO_MANY_LOGIN_ATTEMPTS');
    await login('aria', 'adventurer123').expect(200);
  });

  it('stops guessing the current password when changing it', async () => {
    const token = (await login(ADMIN, PASSWORD).expect(200)).body.accessToken;
    const change = (currentPassword: string) =>
      request(app.getHttpServer())
        .put('/api/v1/auth/password')
        .set({ Authorization: `Bearer ${token}` })
        .send({ currentPassword, newPassword: 'another-password' });

    for (let i = 0; i < MAX_FAILURES_PER_ACCOUNT; i += 1) await change(`guess-${i}`).expect(400);
    await change(PASSWORD).expect(429);
  });

  it('shows accounts to admins only', async () => {
    const { id } = await app
      .get(PrismaService)
      .user.findUniqueOrThrow({ where: { username: 'staff' } });
    const server = app.getHttpServer();
    const admin = (await login(ADMIN, PASSWORD).expect(200)).body.accessToken;
    const staff = await staffAuthHeader(app);

    await request(server).get(`/api/v1/users/${id}`).expect(401);
    await request(server).get(`/api/v1/users/${id}`).set(staff).expect(403);
    const res = await request(server)
      .get(`/api/v1/users/${id}`)
      .set({ Authorization: `Bearer ${admin}` })
      .expect(200);
    expect(res.body.username).toBe('staff');
    expect(res.body).not.toHaveProperty('passwordHash');
  });
});
