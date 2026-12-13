import { Home, MailPlus, MapPin, ShieldCheck, Users } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useParams } from 'react-router';
import { api } from '../api';
import countryside from '../assets/countryside.jpg';
import { useSession } from '../session';
import { ROLE_NAMES, type AuditEntry, type Invitation, type Member, type Role, type Society } from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, formatDate, formatDateTime, Form, Person, Stat, Table, usePaged } from '../ui';
import { actionName, AuditTable } from './audit';
import { Layout } from './layout';

// What is shown follows the roles; the server enforces them.
const CAN_SEE_MEMBERS: Role[] = ['society_admin', 'treasurer', 'committee'];

function useSociety() {
  const { societyId } = useParams();
  const membership = useSession().me?.societies.find((s) => s.id === societyId);
  const roles = membership?.roles ?? [];
  return {
    membership,
    roles,
    base: `/societies/${societyId}`,
    isAdmin: roles.includes('society_admin'),
    seesMembers: roles.some((r) => CAN_SEE_MEMBERS.includes(r)),
  };
}

function SocietyLayout({ allowed = true, children }: { allowed?: boolean; children: ReactNode }) {
  const { membership, base, isAdmin, seesMembers } = useSociety();
  if (!membership || !allowed) return <Navigate to="/home" replace />;
  const links: [string, string][] = [[`/society${base.slice('/societies'.length)}`, 'Overview']];
  if (seesMembers) links.push([`${links[0]![0]}/members`, 'Members']);
  if (isAdmin) links.push([`${links[0]![0]}/audit-log`, 'Audit log']);
  return (
    <Layout
      area="society"
      subtitle={membership.name}
      links={links}
      later={['Property', 'Billing', 'Complaints', 'Maintenance', 'Staff & Vendors', 'Community']}
    >
      {children}
    </Layout>
  );
}

export function SocietyOverviewPage() {
  const { base, roles, membership, isAdmin, seesMembers } = useSociety();
  const [society, setSociety] = useState<Society | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!membership) return;
    let current = true;
    setSociety(null);
    setError(null);
    api<Society>(base).then((s) => current && setSociety(s), (e) => current && setError(e));
    return () => { current = false; };
  }, [base, membership]);

  return (
    <SocietyLayout>
      <div className="hero" style={{ backgroundImage: `url(${countryside})` }}>
        <div>
          {society && <Badge value={society.status} />}
          <h1>{membership?.name}</h1>
          {society && <p><MapPin size={16} aria-hidden="true" />{society.address}</p>}
        </div>
      </div>
      <ErrorNote error={error} />
      {!society && !error && <p className="muted">Loading…</p>}
      {seesMembers && <Numbers key={base} base={base} isAdmin={isAdmin} />}
      {society && (
        <div className="columns">
          <section className="card">
            <h2>Society details</h2>
            <dl>
              <dt>Address</dt><dd>{society.address}</dd>
              <dt>Registration</dt><dd>{society.registration_details ?? '—'}</dd>
              <dt>Added</dt><dd>{formatDate(society.created_at)}</dd>
              <dt>Your role</dt><dd>{roles.map((r) => ROLE_NAMES[r]).join(', ')}</dd>
            </dl>
          </section>
          {isAdmin && <Activity key={base} base={base} />}
        </div>
      )}
    </SocietyLayout>
  );
}

const LIMIT = 200;

/** Counts come from one full page; a "+" shows there are more rows than that. */
function Numbers({ base, isAdmin }: { base: string; isAdmin: boolean }) {
  const [data, setData] = useState<{ members: Member[]; pending: number | null } | null>(null);
  useEffect(() => {
    let current = true;
    Promise.all([
      api<Member[]>(`${base}/members?limit=${LIMIT}`),
      isAdmin ? api<Invitation[]>(`${base}/invitations?limit=${LIMIT}`) : null,
    ]).then(
      ([members, pending]) => current && setData({ members, pending: pending?.length ?? null }),
      () => {},
    );
    return () => { current = false; };
  }, [base, isAdmin]);
  if (!data) return null;
  const more = data.members.length === LIMIT ? '+' : '';
  const people = (role?: Role) =>
    new Set(data.members.filter((m) => !role || m.role === role).map((m) => m.email)).size + more;
  return (
    <div className="stats">
      <Stat icon={<Users size={20} />} label="People" value={people()} />
      <Stat icon={<Home size={20} />} label="Residents" value={people('resident')} />
      <Stat icon={<ShieldCheck size={20} />} label="Security guards" value={people('guard')} />
      {data.pending !== null && (
        <Stat icon={<MailPlus size={20} />} label="Open invitations" value={data.pending} />
      )}
    </div>
  );
}

function Activity({ base }: { base: string }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  useEffect(() => {
    let current = true;
    api<AuditEntry[]>(`${base}/audit-log?limit=5`).then((e) => current && setEntries(e), () => {});
    return () => { current = false; };
  }, [base]);
  return (
    <section className="card">
      <h2>Recent activity</h2>
      {!entries && <p className="muted">Loading…</p>}
      <ul className="activity">
        {entries?.map((e) => (
          <li key={e.id}>
            <span><strong>{actionName(e.action)}</strong><small>{e.actor_name ?? '—'}</small></span>
            <time>{formatDateTime(e.created_at)}</time>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MembersPage() {
  const { seesMembers } = useSociety();
  return (
    <SocietyLayout allowed={seesMembers}>
      <Members />
    </SocietyLayout>
  );
}

function Members() {
  const { base, isAdmin } = useSociety();
  const members = usePaged<Member>(`${base}/members`);
  const columns: Parameters<typeof Table<Member>>[0]['columns'] = [
    ['Name', (m) => <Person name={m.name} sub={m.email} />],
    ['Role', (m) => <span className="chip">{ROLE_NAMES[m.role]}</span>],
    ['Since', (m) => formatDate(m.since)],
  ];
  if (isAdmin) {
    columns.push(['', (m) => (
      <ConfirmButton
        label="Remove"
        confirm="Confirm removal"
        run={async () => {
          await api(`${base}/members/${m.id}`, 'DELETE');
          members.reload();
        }}
      />
    )]);
  }
  return (
    <>
      <header><h1>Members</h1></header>
      {isAdmin ? <Invitations base={base} /> : null}
      <h2>Current members</h2>
      <Table list={members} empty="No members yet." columns={columns} />
    </>
  );
}

function Invitations({ base }: { base: string }) {
  const pending = usePaged<Invitation>(`${base}/invitations`);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <>
      <h2>Invite someone</h2>
      <div className="card invite">
        {notice && <div className={`note ${notice.ok ? 'success' : 'warning'}`}>{notice.text}</div>}
        <Form
          button="Send invitation"
          submit={async (d, form) => {
            setNotice(null);
            const { emailSent } = await api<{ emailSent: boolean }>(`${base}/invitations`, 'POST', d);
            setNotice(emailSent
              ? { ok: true, text: `Invitation sent to ${d.email}.` }
              : { ok: false, text: 'The invitation was saved, but the email could not be sent. Try again.' });
            form.reset();
            pending.reload();
          }}
        >
          <Field label="Name"><input name="name" required maxLength={120} /></Field>
          <Field label="Email"><input name="email" type="email" required /></Field>
          <Field label="Role">
            <select name="role" defaultValue="resident">
              {Object.entries(ROLE_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
        </Form>
      </div>
      <h2>Waiting to be accepted</h2>
      <Table
        list={pending}
        empty="No pending invitations."
        columns={[
          ['Name', (i) => <Person name={i.name} sub={i.email} />],
          ['Role', (i) => <span className="chip">{ROLE_NAMES[i.role]}</span>],
          ['Expires', (i) => formatDate(i.expires_at)],
          ['', (i) => (
            <ConfirmButton
              label="Withdraw"
              confirm="Confirm withdrawal"
              run={async () => {
                await api(`${base}/invitations/${i.id}`, 'DELETE');
                pending.reload();
              }}
            />
          )],
        ]}
      />
    </>
  );
}

export function SocietyAuditPage() {
  const { base, isAdmin } = useSociety();
  return (
    <SocietyLayout allowed={isAdmin}>
      <header><h1>Audit log</h1></header>
      <AuditTable path={`${base}/audit-log`} />
    </SocietyLayout>
  );
}
