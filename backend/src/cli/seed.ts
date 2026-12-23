// Development data only. Usage:
//   npm run seed         create the sample societies and users
//   npm run owner-code   print the sample platform owner's current sign-in code
import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { InvitationsService, MembershipsService } from '../access/index.js';
import { AppModule } from '../app.module.js';
import { BillsService, ChargesService, PaymentsService } from '../billing/index.js';
import { AuditService } from '../audit/index.js';
import { hashPassword, UsersService } from '../auth/index.js';
import { base32Encode, decrypt, encrypt, totpAt } from '../common/crypto.js';
import { CONFIG, type Config } from '../config.js';
import { DatabaseService, type Role, type SocietyStatus } from '../database/index.js';
import { BlacklistService, BookingsService } from '../community/index.js';
import { ComplaintsService, NoticesService } from '../operations/index.js';
import { PlansService, SubscriptionsService } from '../plans/index.js';
import { SocietiesService } from '../societies/index.js';
import { ImportService, PropertyService } from '../property/index.js';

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
  } else {
    if (!existing) await seed();
    else console.log('Sample accounts are already there.');
    await seedSocietyData();
    await seedBilling();
    await seedOperations();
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

/** Plans, towers, flats and residents for the sample societies. Skips what already exists. */
async function seedSocietyData() {
  const plans = app.get(PlansService);
  const imports = app.get(ImportService);
  const property = app.get(PropertyService);
  const owner = (await db.run({}, (tx) => users.findByEmail(tx, OWNER)))!;

  if (!(await plans.list()).length) {
    for (const [name, period, pricePaise] of [['Basic', 'monthly', 150000], ['Standard', 'quarterly', 420000], ['Premium', 'yearly', 1500000]] as const) {
      await plans.create({ name, period, pricePaise }, owner.id);
    }
    console.log('Added sample plans.');
  }

  const flats: Record<string, string> = {
    'Sample Heights': `tower,flat,floor,type,area_sqft,owner_name,owner_email
A,101,1,2BHK,950,Asha Kulkarni,admin@sample.test
A,102,1,2BHK,950,Ravi Deshpande,resident@sample.test
A,201,2,3BHK,1350,Sanjay Gupta,
A,202,2,3BHK,1350,,
B,104,1,1BHK,620,Joseph Mathew,resident3@sample.test
B,302,3,2BHK,950,Neha Joshi,newresident@sample.test
C,401,4,3BHK,1400,,`,
    'Demo Residency': `tower,flat,floor,type,area_sqft,owner_name,owner_email
P,101,1,2BHK,900,Lata Iyer,resident@demo.test
P,102,1,2BHK,900,,`,
  };

  const all = await db.run({ platform: true }, (tx) => tx.selectFrom('society').select(['id', 'name']).execute());
  for (const society of all) {
    const csv = flats[society.name];
    if (!csv || (await property.summary(society.id)).flats > 0) continue;
    await imports.run(society.id, Buffer.from(csv), owner.id);
    const [plan] = (await plans.list()).filter((p) => p.name === (society.name === 'Sample Heights' ? 'Standard' : 'Basic'));
    if (plan) await db.run({ platform: true }, (tx) => plans.subscribe(tx, society.id, plan.id, undefined, owner.id));
    if (society.name === 'Sample Heights') {
      const [flat] = await property.listFlats(society.id, { search: 'A-201', limit: 1, offset: 0 });
      await property.addResident(society.id, flat!.id, { name: 'Farah Khan', email: 'resident2@sample.test', relation: 'tenant' }, owner.id);
      const [ravi] = await property.listFlats(society.id, { search: 'A-102', limit: 1, offset: 0 });
      await property.addResident(society.id, ravi!.id, { name: 'Anita Deshpande', relation: 'family' }, owner.id);
      await property.addVehicle(society.id, ravi!.id, { number: 'MH12AB1234', kind: 'car' }, owner.id);
      await db.run({ societyId: society.id }, (tx) =>
        tx.updateTable('society')
          .set({
            rules: 'Keep the gate area clear.\nQuiet hours are 10 pm to 7 am.',
            emergency_contacts: JSON.stringify([{ name: 'Fire', phone: '101' }, { name: 'Ambulance', phone: '108' }]),
          })
          .where('id', '=', society.id)
          .execute(),
      );
    }
    console.log(`Added flats and residents to ${society.name}.`);
  }
}

/** Charges, three months of bills and a few payments for Sample Heights. Skips if it already has charges. */
async function seedBilling() {
  const [society] = await db.run({ platform: true }, (tx) => tx.selectFrom('society').select('id').where('name', '=', 'Sample Heights').execute());
  const admin = await db.run({}, (tx) => users.findByEmail(tx, 'admin@sample.test'));
  if (!society || !admin) return;
  const charges = app.get(ChargesService);
  if ((await charges.list(society.id)).length) return;
  const bills = app.get(BillsService);
  const payments = app.get(PaymentsService);
  const property = app.get(PropertyService);

  await charges.create(society.id, { name: 'Maintenance', basis: 'flat', amountPaise: 250000, taxBp: 0 } as never, admin.id);
  await charges.create(society.id, { name: 'Sinking fund', basis: 'sqft', amountPaise: 150, taxBp: 0 } as never, admin.id);
  await charges.create(society.id, { name: 'Car parking', basis: 'car', amountPaise: 30000, taxBp: 0 } as never, admin.id);
  await charges.saveSettings(society.id, { dueDay: 10, lateFeePaise: 25000, graceDays: 5 }, admin.id);

  const now = new Date();
  const months = [2, 1, 0].map((back) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
  for (const period of months) await bills.issue(society.id, period, admin.id);
  await bills.applyLateFees(society.id);

  const flat = async (label: string) => (await property.listFlats(society.id, { search: label, limit: 1, offset: 0 }))[0]!.id;
  const pay = async (label: string, amountPaise: number, method: 'cash' | 'cheque' | 'bank_transfer', reference?: string) =>
    payments.recordOffline(society.id, { flatId: await flat(label), amountPaise, method, reference }, admin.id);
  await pay('A-101', 600000, 'bank_transfer', 'UTR100200');
  await pay('A-201', 300000, 'cash');
  await pay('B-104', 270000, 'cheque', '000451');
  console.log('Added sample charges, bills and payments to Sample Heights.');
}

function dayOffset(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

/** Complaints, notices, bookings, a blacklist entry, subscription states and a group. Skips what is already there. */
async function seedOperations() {
  const owner = (await db.run({}, (tx) => users.findByEmail(tx, OWNER)))!;
  const sample = (await db.run({ platform: true }, (tx) => tx.selectFrom('society').select(['id']).where('name', '=', 'Sample Heights').execute()))[0];
  const demo = (await db.run({ platform: true }, (tx) => tx.selectFrom('society').select(['id', 'status']).where('name', '=', 'Demo Residency').execute()))[0];
  const user = async (email: string) => (await db.run({}, (tx) => users.findByEmail(tx, email)))!;
  if (!sample || !(await user('admin@sample.test'))) return;
  const subscriptions = app.get(SubscriptionsService);
  const societies = app.get(SocietiesService);

  const none = async (table: 'complaint' | 'notice' | 'booking' | 'blacklist_entry' | 'subscription_payment') =>
    !(await db.run({ platform: true, societyId: sample.id }, (tx) => tx.selectFrom(table).select('id').where('society_id', '=', sample.id).limit(1).execute())).length;
  const [admin, ravi, farah, joseph, imran] = await Promise.all(
    ['admin@sample.test', 'resident@sample.test', 'resident2@sample.test', 'resident3@sample.test', 'staff@sample.test'].map(user),
  );
  {
    if (await none('complaint')) {
    const complaints = app.get(ComplaintsService);
    const manager = { userId: admin!.id, manager: true };
    const worker = { userId: imran!.id, manager: false };
    const raise = async (by: string, category: never, title: string, description: string) =>
      (await complaints.create(sample.id, by, { category, title, description })).id;

    const tap = await raise(ravi!.id, 'plumbing' as never, 'Kitchen tap is leaking', 'The tap in the kitchen drips all day. Water collects under the sink.');
    const lift = await raise(farah!.id, 'lift' as never, 'Lift in Tower A stops between floors', 'It happened twice this week, once with children inside.');
    const noise = await raise(joseph!.id, 'noise' as never, 'Loud music after 11 pm', 'The flat above plays music late on weekends.');
    const garbage = await raise(ravi!.id, 'cleaning' as never, 'Garbage not collected from the B wing', 'Bins have overflowed for three days.');
    await raise(farah!.id, 'parking' as never, 'Visitor parked in my slot', 'A car has been in slot 14 since Monday.');

    await complaints.triage(sample.id, tap, manager, { priority: 'high', assigneeUserId: imran!.id });
    await complaints.comment(sample.id, tap, manager, 'Check the washer first, then the pipe joint.', true);
    await complaints.setStatus(sample.id, tap, worker, { status: 'in_progress' });
    await complaints.triage(sample.id, lift, manager, { priority: 'high' });
    await complaints.comment(sample.id, lift, manager, 'The lift company has been called; they come tomorrow.', false);
    await complaints.triage(sample.id, noise, manager, { priority: 'low', assigneeUserId: imran!.id });
    await complaints.setStatus(sample.id, noise, worker, { status: 'resolved', note: 'Spoke to the residents; they agreed to keep it down after 10 pm.' });
    await complaints.triage(sample.id, garbage, manager, { priority: 'medium', assigneeUserId: imran!.id });
    await complaints.setStatus(sample.id, garbage, worker, { status: 'resolved', note: 'Extra pickup arranged and the bins were emptied.' });
    await complaints.close(sample.id, garbage, ravi!.id, 5);
    }

    if (await none('notice')) {
    const notices = app.get(NoticesService);
    const [towerA] = (await app.get(PropertyService).listTowers(sample.id)).filter((t) => t.name === 'A');
    await notices.create(sample.id, admin!.id, {
      kind: 'notice', title: 'Annual general meeting', audience: 'all',
      body: 'The AGM is on the last Sunday of the month at 10 am in the clubhouse. The agenda is on the notice board.',
    });
    await notices.create(sample.id, admin!.id, {
      kind: 'water', title: 'No water in Tower A on Saturday', audience: 'tower', targets: [towerA!.id],
      body: 'The overhead tank is being cleaned. Supply stops at 9 am and returns by 2 pm.',
    });
    await notices.create(sample.id, admin!.id, {
      kind: 'power', title: 'Power cut on Sunday morning', audience: 'all',
      body: 'The electricity board will work on the line from 8 to 11 am. The generator will run for the lifts.',
    });
    await notices.create(sample.id, admin!.id, {
      kind: 'circular', title: 'Staff duty roster for next month', audience: 'role', targets: ['staff', 'guard'],
      body: 'The new roster is with the security desk. Please check your shifts.',
    });
    }

    if (await none('booking')) {
    const bookings = app.get(BookingsService);
    const party = await bookings.create(sample.id, ravi!.id, { title: 'Birthday party', date: dayOffset(7), start: '18:00', end: '21:00', guests: 40 });
    await bookings.decide(sample.id, party.id, 'approved', admin!.id);
    await bookings.create(sample.id, farah!.id, { title: 'Housewarming', date: dayOffset(14), start: '11:00', end: '14:00', guests: 25 });
    await bookings.create(sample.id, joseph!.id, { title: 'Book club evening', date: dayOffset(3), start: '19:00', end: '21:00' });
    }

    if (await none('blacklist_entry')) await app.get(BlacklistService).add(sample.id, {
      kind: 'visitor', name: 'Rakesh Verma', phone: '98200 11122', vehicleNumber: 'MH14XY9087',
      reason: 'Argued with the guards and entered without being announced.',
    }, admin!.id);

    // Part of the standard plan has been paid, so the platform dashboard shows money due.
    if (await none('subscription_payment')) {
      await subscriptions.recordPayment(sample.id, { amountPaise: 200000, reference: 'NEFT-5521', note: 'First instalment' }, owner.id);
    }
    console.log('Sample complaints, notices, bookings, blacklist and subscription payment are in place for Sample Heights.');
  }

  // Demo Residency: an active society whose subscription ended 20 days ago, to show the read-only state.
  if (demo && demo.status === 'setup') {
    const [basic] = (await app.get(PlansService).list()).filter((p) => p.name === 'Basic');
    if (basic) {
      await db.run({ platform: true }, async (tx) => {
        await app.get(PlansService).subscribe(tx, demo.id, basic.id, dayOffset(-50), owner.id);
        await tx.updateTable('society').set({ status: 'active' }).where('id', '=', demo.id).execute();
        await subscriptions.refreshStatus(tx, demo.id, owner.id);
      });
      console.log('Demo Residency now has a lapsed subscription (restricted).');
    }
  }

  // A group manager who sees both societies together.
  const groups = await societies.listGroups();
  if (!groups.some((g) => g.name === 'Sample Group')) {
    const group = await societies.createGroup('Sample Group', owner.id);
    await societies.setGroup(sample.id, group.id, owner.id);
    if (demo) await societies.setGroup(demo.id, group.id, owner.id);
    if (!(await db.run({}, (tx) => users.findByEmail(tx, 'manager@group.test')))) {
      const passwordHash = await hashPassword(PASSWORD);
      await db.run({}, (tx) => users.create(tx, { email: 'manager@group.test', name: 'Gita Menon', passwordHash }));
    }
    await societies.addGroupManager(group.id, 'manager@group.test', owner.id);
    console.log('Added Sample Group with manager manager@group.test.');
  }
}
