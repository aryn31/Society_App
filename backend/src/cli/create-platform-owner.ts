// Usage: npm run create-owner -- you@example.com "Your Name"
import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { hashPassword, UsersService } from '../auth/index.js';
import { base32Encode, encrypt } from '../common/crypto.js';
import { CONFIG, type Config } from '../config.js';
import { DatabaseService } from '../database/index.js';

const [email, name] = process.argv.slice(2);
if (!email || !name) {
  console.error('Usage: npm run create-owner -- <email> "<name>"');
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
const config = app.get<Config>(CONFIG);
const users = app.get(UsersService);
const password = randomBytes(15).toString('base64url');
const secret = base32Encode(randomBytes(20));
const address = email.trim().toLowerCase();
const passwordHash = await hashPassword(password);

const created = await app.get(DatabaseService).run({}, async (tx) => {
  if (await users.findByEmail(tx, address)) return false;
  await users.create(tx, {
    email: address,
    name,
    passwordHash,
    totpSecretEnc: encrypt(secret, config.encryptionKey),
  });
  return true;
});
await app.close();

if (!created) {
  console.error('An account with that email already exists');
  process.exit(1);
}
console.log(`Platform owner created. These are shown once; save them now.
Password:        ${password}
Authenticator:   otpauth://totp/SocietyHub:${encodeURIComponent(address)}?secret=${secret}&issuer=SocietyHub
Setup key:       ${secret}`);
