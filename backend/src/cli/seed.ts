// Development data only. Usage:
//   npm run seed         create the sample societies and users
//   npm run owner-code   print the sample platform owner's current sign-in code
import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { InvitationsService, MembershipsService } from '../access/index.js';
import { AppModule } from '../app.module.js';
import { AuditService } from '../audit/index.js';
import { hashPassword, UsersService } from '../auth/index.js';
import { base32Encode, decrypt, encrypt, totpAt } from '../common/crypto.js';
import { CONFIG, type Config } from '../config.js';
import { DatabaseService, type Role, type SocietyStatus } from '../database/index.js';

// Shorter than the app allows for real users; acceptable for local sample data only.
const PASSWORD = '123456';
/** Sample invitations stay open instead of lapsing after a week. */
const NEVER = new Date('2099-12-31T00:00:00Z');
const OWNER = 'owner@societyhub.test';

type Person = [email: string, name: string, role: Role];

const SOCIETIES: {
  name: string;
  address: string;
  registration: string;
  status: SocietyStatus;
  people: Person[];
  pending: Person[];
}[] = [
  {
    name: 'Sample Heights',
    address: '12 Baner Road, Pune 411045',
    registration: 'SAMPLE-REG-001',
    status: 'active',
    people: [
      ['admin@sample.test', 'Asha Kulkarni', 'society_admin'],
      ['treasurer@sample.test', 'Vikram Shah', 'treasurer'],
      ['committee@sample.test', 'Meera Nair', 'committee'],
      ['resident@sample.test', 'Ravi Deshpande', 'resident'],
      ['resident2@sample.test', 'Farah Khan', 'resident'],
      ['resident3@sample.test', 'Joseph Mathew', 'resident'],
      ['guard@sample.test', 'Suresh Pawar', 'guard'],
      ['staff@sample.test', 'Imran Shaikh', 'staff'],
    ],
    pending: [['newresident@sample.test', 'Neha Joshi', 'resident']],
  },
  {
    name: 'Demo Residency',
    address: '4 Lake View Road, Bengaluru 560034',
    registration: 'SAMPLE-REG-002',
    status: 'setup',
    people: [
      ['admin@demo.test', 'Kiran Rao', 'society_admin'],
      // Same person as in Sample Heights, to show membership of two societies.
      ['resident@sample.test', 'Ravi Deshpande', 'committee'],
      ['resident@demo.test', 'Lata Iyer', 'resident'],
    ],
    pending: [['guard@demo.test', 'Mohan Das', 'guard']],
  },
];

const config0 = new URL(process.env.DATABASE_URL ?? 'postgres://missing');
if (process.env.NODE_ENV === 'production' || !['127.0.0.1', 'localhost'].includes(config0.hostname)) {
  console.error('Sample data has a published password; it is only for a local development database.');
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
const config = app.get<Config>(CONFIG);
const db = app.get(DatabaseService);
const users = app.get(UsersService);
const invitations = app.get(InvitationsService);
const memberships = app.get(MembershipsService);
const audit = app.get(AuditService);

try {
  const existing = await db.run({}, (tx) => users.findByEmail(tx, OWNER));

  if (process.argv.includes('--code')) {
    if (!existing) throw new Error('Run "npm run seed" first');
    const secret = decrypt(existing.totp_secret_enc!, config.encryptionKey);
    const now = Date.now();
    console.log(`${totpAt(secret, Math.floor(now / 30_000))}  (changes in ${30 - (Math.floor(now / 1000) % 30)}s)`);
  } else if (existing) {
    console.log('Sample data is already there. Nothing was changed.');
  } else {
    await seed();
  }
} finally {
  await app.close();
}

async function seed() {
  const secret = base32Encode(randomBytes(20));
  const passwordHash = await hashPassword(PASSWORD);
  const ownerId = await db.run({}, (tx) =>
    users.create(tx, {
      email: OWNER,
      name: 'Platform Owner',
      passwordHash,
      totpSecretEnc: encrypt(secret, config.encryptionKey),
    }),
  );

  const links: string[] = [];
  for (const society of SOCIETIES) {
    const societyId = await db.run({ platform: true }, async (tx) => {
      const { id } = await tx
        .insertInto('society')
        .values({
          name: society.name,
          address: society.address,
          registration_details: society.registration,
          status: society.status,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await audit.record(tx, {
        societyId: id,
        actorUserId: ownerId,
        action: 'society.created',
        entityType: 'society',
        entityId: id,
        detail: { name: society.name },
      });
      return id;
    });

    // The owner invites the admin; the admin invites everyone else.
    let inviter = ownerId;
    const invite = ([email, name, role]: Person) =>
      db.run({ societyId }, (tx) =>
        invitations.create(tx, { societyId, email, name, role, invitedBy: inviter }),
      );
    for (const person of society.people) {
      const { token } = await invite(person);
      await invitations.accept(token, PASSWORD, person[1], `seed-${societyId}`);
      if (person[2] === 'society_admin') {
        inviter = (await db.run({}, (tx) => users.findByEmail(tx, person[0])))!.id;
      }
    }
    for (const person of society.pending) {
      const { id, token } = await invite(person);
      await db.run({ societyId }, (tx) =>
        tx.updateTable('invitation').set({ expires_at: NEVER }).where('id', '=', id).execute(),
      );
      links.push(`${person[0]}: ${config.appUrl}/accept-invite?token=${token}`);
    }

    // Some history for the audit log: one withdrawn invitation, one removed member.
    if (society.name === 'Sample Heights') {
      const withdrawn = await invite(['typo@sample.test', 'Wrong Address', 'resident']);
      await invitations.revoke(societyId, withdrawn.id, inviter);
      const leaver: Person = ['movedout@sample.test', 'Old Tenant', 'resident'];
      const { token } = await invite(leaver);
      await invitations.accept(token, PASSWORD, leaver[1], `seed-${societyId}`);
      const all = await memberships.list(societyId, { limit: 200, offset: 0 });
      await memberships.end(societyId, all.find((m) => m.email === leaver[0])!.id, inviter);
    }
  }

  console.log(`Sample data created.

Password for every sample account: ${PASSWORD}
Platform owner: ${OWNER}
  sign-in code:  npm run owner-code
  or add this key to an authenticator app: ${secret}
${SOCIETIES.map((s) => `\n${s.name}\n${s.people.map(([email, , role]) => `  ${role.padEnd(14)} ${email}`).join('\n')}`).join('\n')}

Invitations left open, to try accepting:
  ${links.join('\n  ')}`);
}
