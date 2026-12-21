import { Building2, DoorClosed, DoorOpen, Home, MailPlus, MapPin, ShieldCheck, Users } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useParams } from 'react-router';
import { api } from '../api';
import countryside from '../assets/countryside.jpg';
import { useSession } from '../session';
import { ROLE_NAMES, type AuditEntry, type Invitation, type Member, type PropertySummary, type Role, type Society } from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, formatDate, formatDateTime, Form, Person, Stat, Table, useLoad, usePaged } from '../ui';
import { actionName, AuditTabs } from './audit';
import { Layout } from './layout';

// What is shown follows the roles; the server enforces them.
const CAN_SEE_MEMBERS: Role[] = ['society_admin', 'treasurer', 'committee'];

export function useSociety() {
  const { societyId } = useParams();
  const membership = useSession().me?.societies.find((s) => s.id === societyId);
  const roles = membership?.roles ?? [];
  return {
    membership,
    roles,
    base: `/societies/${societyId}`,
    path: `/society/${societyId}`,
    isAdmin: roles.includes('society_admin'),
    seesMembers: roles.some((r) => CAN_SEE_MEMBERS.includes(r)),
    reviewsJoins: roles.some((r) => r === 'society_admin' || r === 'committee'),
    seesBilling: roles.some((r) => r === 'society_admin' || r === 'treasurer' || r === 'committee'),
    managesBilling: roles.some((r) => r === 'society_admin' || r === 'treasurer'),
    mayHaveFlat: roles.some((r) => r !== 'guard' && r !== 'staff'),
    seesLookup: roles.some((r) => r === 'society_admin' || r === 'treasurer' || r === 'committee' || r === 'guard'),
    seesBlacklist: roles.some((r) => r === 'society_admin' || r === 'committee' || r === 'guard'),
    managesBlacklist: roles.some((r) => r === 'society_admin' || r === 'committee'),
    managesBookings: roles.some((r) => r === 'society_admin' || r === 'committee'),
  };
}

export function SocietyLayout({ allowed = true, children }: { allowed?: boolean; children: ReactNode }) {
  const { membership, path, isAdmin, seesMembers, seesBilling, reviewsJoins, mayHaveFlat, seesLookup, seesBlacklist } = useSociety();
  if (!membership || !allowed) return <Navigate to="/home" replace />;
  const links: [string, string][] = [[path, 'Overview']];
  if (mayHaveFlat) links.push([`${path}/my-flat`, 'My flat']);
  if (mayHaveFlat || seesLookup) links.push([`${path}/vehicles`, 'Vehicles']);
  if (seesMembers) links.push([`${path}/property`, 'Property'], [`${path}/towers`, 'Towers'], [`${path}/members`, 'Members']);
  if (seesLookup) links.push([`${path}/directory`, 'Directory']);
  if (seesBilling) links.push([`${path}/billing`, 'Billing'], [`${path}/billing/setup`, 'Charges & settings']);
  links.push([`${path}/clubhouse`, 'Clubhouse']);
  if (seesBlacklist) links.push([`${path}/blacklist`, 'Blacklist']);
  if (reviewsJoins) links.push([`${path}/requests`, 'Join requests']);
  if (isAdmin) links.push([`${path}/settings`, 'Settings'], [`${path}/audit-log`, 'Audit logs']);
  return (
    <Layout
      area="society"
      subtitle={membership.name}
      links={links}
      later={['Complaints', 'Maintenance', 'Staff & Vendors', 'Community']}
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
      {seesMembers && <FlatNumbers key={`f${base}`} base={base} />}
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
          {(society.rules || society.emergency_contacts.length > 0) && (
            <section className="card">
              <h2>Rules and emergency contacts</h2>
              {society.rules && <p className="rules">{society.rules}</p>}
              <ul className="activity">
                {society.emergency_contacts.map((c, i) => (
                  <li key={i}><strong>{c.name}</strong><a href={`tel:${c.phone}`}>{c.phone}</a></li>
                ))}
              </ul>
            </section>
          )}
          {isAdmin && <Activity key={base} base={base} />}
        </div>
      )}
    </SocietyLayout>
  );
}

function FlatNumbers({ base }: { base: string }) {
  const { data } = useLoad<PropertySummary>(`${base}/property-summary`);
  if (!data) return null;
  return (
    <div className="stats">
      <Stat icon={<Building2 size={20} />} label="Flats" value={data.flats} />
      <Stat icon={<DoorClosed size={20} />} label="Occupied" value={data.occupied} />
      <Stat icon={<DoorOpen size={20} />} label="Vacant" value={data.vacant} />
    </div>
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
      <Stat icon={<Home size={20} />} label="Resident accounts" value={people('resident')} />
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
  const [role, setRole] = useState('');
  const [search, setSearch] = useState('');
  const query = new URLSearchParams({ ...(role && { role }), ...(search && { search }) }).toString();
  const members = usePaged<Member>(`${base}/members${query ? `?${query}` : ''}`);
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
      <div className="filters">
        <input aria-label="Search members" placeholder="Search by name or email" value={search}
          onChange={(e) => { setSearch(e.target.value); members.setOffset(0); }} />
        <select aria-label="Role" value={role} onChange={(e) => { setRole(e.target.value); members.setOffset(0); }}>
          <option value="">All roles</option>
          <option value="guard">Guard / Security staff</option>
          {Object.entries(ROLE_NAMES).filter(([r]) => r !== 'guard').map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <Table list={members} empty={role || search ? 'No members match.' : 'No members yet.'} columns={columns} />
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
      <header><h1>Audit logs</h1></header>
      <AuditTabs path={`${base}/audit-log`} />
    </SocietyLayout>
  );
}
