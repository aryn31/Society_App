import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { hashPassword, UsersService } from '../src/auth/index.js';
import { base32Encode, encrypt, totpAt } from '../src/common/crypto.js';
import { CONFIG, type Config } from '../src/config.js';
import { DatabaseService, type Role } from '../src/database/index.js';
import { Mailer, type Mail } from '../src/mail/index.js';
import { TEST_DB, withDatabase } from './env.js';

process.env.DATABASE_URL = withDatabase(process.env.DATABASE_URL!, TEST_DB);
export const adminUrl = withDatabase(process.env.DATABASE_ADMIN_URL!, TEST_DB);

export const PASSWORD = 'correct-horse-battery';

class MemoryMailer extends Mailer {
  readonly sent: Mail[] = [];
  async send(mail: Mail) {
    this.sent.push(mail);
  }
}

export async function startApp(overrides: [unknown, unknown][] = []) {
  const mailer = new MemoryMailer();
  let builder = Test.createTestingModule({ imports: [AppModule] }).overrideProvider(Mailer).useValue(mailer);
  for (const [token, value] of overrides) builder = builder.overrideProvider(token as never).useValue(value);
  const module = await builder.compile();
  const app: INestApplication = module.createNestApplication({ logger: ['error'], rawBody: true });
  configureApp(app);
  await app.init();
  return { app, mailer, http: request(app.getHttpServer()) };
}

export type Harness = Awaited<ReturnType<typeof startApp>>;

export async function adminQuery(text: string, values: unknown[] = []) {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    return await client.query(text, values);
  } finally {
    await client.end();
  }
}

export const clearRateLimits = () => adminQuery('TRUNCATE rate_limit');

export const tokenFrom = (mailer: MemoryMailer, to: string): string => {
  const mail = mailer.sent.findLast((m) => m.to === to);
  if (!mail) throw new Error(`No mail to ${to}`);
  return new URL(mail.text.split('\n').at(-1)!).searchParams.get('token')!;
};

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function login(h: Harness, email: string, password = PASSWORD) {
  const response = await h.http.post('/v1/auth/login').send({ email, password }).expect(200);
  return response.body as { accessToken: string; refreshToken: string };
}

export async function createOwner(h: Harness, email: string) {
  const secret = base32Encode(randomBytes(20));
  const passwordHash = await hashPassword(PASSWORD);
  const key = h.app.get<Config>(CONFIG).encryptionKey;
  await h.app.get(DatabaseService).run({}, (tx) =>
    h.app.get(UsersService).create(tx, {
      email,
      name: 'Owner',
      passwordHash,
      totpSecretEnc: encrypt(secret, key),
    }),
  );
  return { email, secret, code: () => totpAt(secret, Math.floor(Date.now() / 30_000)) };
}

export async function accept(h: Harness, email: string) {
  await h.http
    .post('/v1/auth/invitations/accept')
    .send({ token: tokenFrom(h.mailer, email), password: PASSWORD })
    .expect(204);
  return login(h, email);
}

export async function createSociety(h: Harness, ownerToken: string, slug: string) {
  const email = `admin@${slug}.test`;
  const response = await h.http
    .post('/v1/platform/societies')
    .set(bearer(ownerToken))
    .send({ name: slug, address: '1 Test Road', adminEmail: email, adminName: `${slug} admin` })
    .expect(201);
  const tokens = await accept(h, email);
  return { id: response.body.id as string, email, ...tokens };
}

export async function addMember(h: Harness, society: { id: string; accessToken: string }, email: string, role: Role) {
  await h.http
    .post(`/v1/societies/${society.id}/invitations`)
    .set(bearer(society.accessToken))
    .send({ email, name: email.split('@')[0], role })
    .expect(201);
  return accept(h, email);
}
