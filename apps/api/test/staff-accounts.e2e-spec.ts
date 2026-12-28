import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

const NEW_STAFF = 'e2e-new-staff';

// Requires a migrated and seeded database at DATABASE_URL.
describe('Staff accounts (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const login = async (username: string, password: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password })
      .expect(200);
    return { Authorization: `Bearer ${res.body.accessToken}` };
  };
  const create = (body: object, headers: Record<string, string> = {}) =>
    request(app.getHttpServer()).post('/api/v1/users/staff').set(headers).send(body);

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
    await prisma.user.deleteMany({ where: { username: NEW_STAFF } });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { username: NEW_STAFF } });
    await app.close();
  });

  it('lets an admin create a staff account that can operate stations', async () => {
    const admin = await login('admin', 'admin123');
    const res = await create({ username: ` ${NEW_STAFF} `, password: 'long-enough' }, admin).expect(201);
    expect(res.body).toMatchObject({ username: NEW_STAFF, role: 'STAFF' });
    expect(res.body).not.toHaveProperty('passwordHash');

    const list = await request(app.getHttpServer())
      .get('/api/v1/users/staff')
      .set(admin)
      .expect(200);
    expect(list.body).toContainEqual(expect.objectContaining({ username: NEW_STAFF }));
    for (const account of list.body) {
      expect(account.role).toBe('STAFF');
      expect(account).not.toHaveProperty('passwordHash');
    }

    const staff = await login(NEW_STAFF, 'long-enough');
    await request(app.getHttpServer())
      .put('/api/v1/stage')
      .set(staff)
      .send({ nodeId: null })
      .expect(200);

    await create({ username: NEW_STAFF, password: 'long-enough' }, admin).expect(409);
  });

  it('validates input and never accepts a role', async () => {
    const admin = await login('admin', 'admin123');
    await create({ username: 'e2e-x', password: 'short' }, admin).expect(400);
    await create({ username: '   ', password: 'long-enough' }, admin).expect(400);
    await create({ username: 'e2e-x', password: 'long-enough', role: 'ADMIN' }, admin).expect(400);
  });

  it('is limited to admins', async () => {
    const body = { username: 'e2e-x', password: 'long-enough' };
    const server = app.getHttpServer();
    await create(body).expect(401);
    await request(server).get('/api/v1/users/staff').expect(401);
    for (const [username, password] of [['staff', 'staff123'], ['adventurer', 'adventurer123']]) {
      const headers = await login(username, password);
      await create(body, headers).expect(403);
      await request(server).get('/api/v1/users/staff').set(headers).expect(403);
    }
  });
});
