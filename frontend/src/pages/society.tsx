import { Building2, Check, DoorClosed, DoorOpen, Home, IndianRupee, MailPlus, MapPin, MessageSquareWarning, PartyPopper, Receipt, ShieldCheck, UserPlus, Users, Wallet, Wrench } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { api } from '../api';
import countryside from '../assets/countryside.jpg';
import { useSession } from '../session';
import { NOTICE_NAMES, ROLE_NAMES, type AuditEntry, type SocietyDashboard, type Invitation, type Member, type PropertySummary, type Role, type Society, type EmergencyContact } from '../types';
import { Badge, BarChart, ConfirmButton, ErrorNote, Field, Form, formatDate, formatDateTime, formatMoney, monthFull, monthLabel, Person, Select, Skeleton, Stat, Table, useLoad, usePaged } from '../ui';
import { actionName, AuditTabs } from './audit';
import { Layout, type NavGroup, type NavItem } from './layout';

// What is shown follows the roles; the server enforces them.
const CAN_SEE_MEMBERS: Role[] = ['society_admin', 'treasurer', 'committee'];

export function useSociety() {
  const { societyId } = useParams();
  const me = useSession().me;
  const own = me?.societies.find((s) => s.id === societyId);
  // The head of the society's group is an admin in every society of the group.
  const headOf = me?.groups.find((g) => g.societies.some((s) => s.id === societyId));
  const headSociety = headOf?.societies.find((s) => s.id === societyId);
  // Memoised: a fresh object on every render would restart any effect that depends on it.
  const membership = useMemo(() => {
    const found = own ?? headSociety;
    if (!found) return undefined;
    const held = own?.roles ?? [];
    return { ...found, roles: headSociety && !held.includes('society_admin') ? [...held, 'society_admin' as Role] : held };
  }, [own, headSociety]);
  const roles = membership?.roles ?? [];
  return {
    membership,
    roles,
    headOf,
    seesAllComplaints: roles.some((r) => r === 'society_admin' || r === 'committee'),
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
    managesComplaints: roles.some((r) => r === 'society_admin' || r === 'committee'),
    managesBookings: roles.some((r) => r === 'society_admin' || r === 'committee'),
    seesGate: roles.some((r) => r === 'society_admin' || r === 'committee' || r === 'guard'),
    worksGate: roles.some((r) => r === 'society_admin' || r === 'guard'),
    managesEvents: roles.some((r) => r === 'society_admin' || r === 'committee'),
    seesParking: roles.some((r) => r === 'society_admin' || r === 'committee' || r === 'guard'),
    seesUpkeep: roles.some((r) => r === 'society_admin' || r === 'committee' || r === 'treasurer' || r === 'staff'),
    managesUpkeep: roles.some((r) => r === 'society_admin' || r === 'committee'),
    worksJobs: roles.some((r) => r === 'society_admin' || r === 'committee' || r === 'staff'),
    seesStaff: roles.some((r) => r === 'society_admin' || r === 'committee' || r === 'treasurer'),
    managesStaff: roles.some((r) => r === 'society_admin' || r === 'committee'),
    seesAccounts: roles.some((r) => r === 'society_admin' || r === 'committee' || r === 'treasurer'),
    managesAccounts: roles.some((r) => r === 'society_admin' || r === 'treasurer'),
  };
}

function StatusBanner({ status }: { status: string }) {
  if (status === 'grace') return <div className="note warning">The subscription has ended. Everything works for now, but it must be renewed soon.</div>;
  if (status === 'restricted') {
    return <div className="note error">The subscription was not renewed. Records are read-only; residents can still pay their bills.</div>;
  }
  return null;
}

export function SocietyLayout({ allowed = true, children }: { allowed?: boolean; children: ReactNode }) {
  const { membership, base, path, isAdmin, seesMembers, seesBilling, reviewsJoins, mayHaveFlat, seesLookup, seesBlacklist, seesUpkeep, seesStaff, seesAccounts, seesGate, worksGate, seesParking, managesEvents, headOf } = useSociety();
  const unread = useLoad<{ unread: number }>(membership && allowed ? `${base}/notifications/unread-count` : '');
  if (!membership || !allowed) return <Navigate to="/home" replace />;
  // Always in view: the home page, the guard's own screen, and the inbox.
  const links: [string, string][] = [[path, 'Overview']];
  if (worksGate) links.push([`${path}/guard`, 'Guard desk']);
  links.push([`${path}/notifications`, 'Notifications']);

  const community: NavItem[] = [
    [`${path}/notices`, 'Notices'], [`${path}/complaints`, 'Complaints'], [`${path}/events`, 'Events'],
    [`${path}/polls`, 'Polls'], [`${path}/documents`, 'Documents'],
    // Guards and staff do not book facilities; the rest of the society does.
    ...(mayHaveFlat ? [[`${path}/clubhouse`, 'Bookings'] as NavItem] : []),
  ];
  const myHome: NavItem[] = mayHaveFlat ? [[`${path}/my-flat`, 'My flat'], [`${path}/my-visitors`, 'My visitors']] : [];
  const neighbours: NavItem[] = [[`${path}/listings`, 'Neighbours', [`${path}/lost-found`]]];
  const people: NavItem[] = [
    ...(seesMembers ? [[`${path}/property`, 'Property', [`${path}/towers`]] as NavItem, [`${path}/members`, 'Members'] as NavItem] : []),
    ...(reviewsJoins ? [[`${path}/requests`, 'Join requests'] as NavItem] : []),
    ...(seesLookup ? [[`${path}/directory`, 'Directory'] as NavItem] : []),
    ...(mayHaveFlat || seesLookup ? [[`${path}/vehicles`, 'Vehicles'] as NavItem] : []),
  ];
  const money: NavItem[] = [
    ...(seesBilling ? [[`${path}/billing`, 'Billing', [`${path}/billing/setup`]] as NavItem] : []),
    ...(seesAccounts ? [[`${path}/accounts`, 'Accounts'] as NavItem] : []),
  ];
  const operations: NavItem[] = [
    ...(seesUpkeep ? [[`${path}/maintenance`, 'Maintenance'] as NavItem] : []),
    ...(seesStaff ? [[`${path}/staff`, 'Staff & Vendors'] as NavItem] : []),
  ];
  const safety: NavItem[] = [
    ...(seesGate ? [[`${path}/gate`, 'Gate'] as NavItem] : []),
    ...(seesParking ? [[`${path}/parking`, 'Parking'] as NavItem] : []),
    ...(seesBlacklist ? [[`${path}/blacklist`, 'Blacklist'] as NavItem] : []),
    [`${path}/emergency-contacts`, 'Emergency contacts'],
  ];
  const admin: NavItem[] = isAdmin ? [[`${path}/support`, 'Support'], [`${path}/settings`, 'Settings'], [`${path}/audit-log`, 'Audit logs']] : [];
  // Someone who runs things sees the running of the society first, a guard sees the gate, and a resident their own
  // home. The first group starts open; the rest wait to be opened.
  const groups: NavGroup[] = (seesMembers || isAdmin
    ? [['People & property', people], ['Money', money], ['Operations', operations], ['Safety & gate', safety], ['Community', community], ['Neighbours', neighbours], ['My home', myHome], ['Admin', admin]]
    : worksGate
      ? [['Safety & gate', safety], ['Community', community], ['Neighbours', neighbours], ['People & property', people]]
      : [['My home', myHome], ['Community', community], ['Neighbours', neighbours], ['People & property', people], ['Safety & gate', safety], ['Money', money], ['Operations', operations]]
  ).map(([title, items]) => ({ title: title as string, items: items as NavItem[] })).filter((g) => g.items.length > 0)
    .map((g, i) => ({ ...g, open: i === 0 }));
  return (
    <Layout
      area="society"
      subtitle={membership.name}
      links={links}
      groups={groups}
      badges={{ Notifications: unread.data?.unread ?? 0 }}
    >
      {headOf && <div className="note">You are the head of <Link to={`/group/${headOf.id}`}>{headOf.name}</Link> and have the admin's access to this society.</div>}
      <StatusBanner status={membership.status} />
      {membership.status === 'suspended' ? (
        <div className="card narrow">
          <h1>Suspended</h1>
          <p>This society is suspended because its subscription was not renewed. Please contact the platform owner.</p>
        </div>
      ) : children}
    </Layout>
  );
}

const dayPart = () => {
  const hour = new Date().getHours();
  return { hello: hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening' };
};

export function SocietyOverviewPage() {
  const { base, path, roles, membership, isAdmin, seesMembers, headOf } = useSociety();
  const { me } = useSession();
  const dash = useLoad<SocietyDashboard>(seesMembers ? `${base}/dashboard` : '');
  const [society, setSociety] = useState<Society | null>(null);
  const [error, setError] = useState<unknown>(null);
  const contacts = useLoad<EmergencyContact[]>(membership ? `${base}/emergency-contacts` : '');
  useEffect(() => {
    if (!membership) return;
    let current = true;
    setSociety(null);
    setError(null);
    api<Society>(base).then((s) => current && setSociety(s), (e) => current && setError(e));
    return () => { current = false; };
  }, [base, membership]);

  // Someone who is only a guard has nothing to do on the overview: send them to the desk.
  if (roles.length > 0 && roles.every((r) => r === 'guard')) return <Navigate to={`${path}/guard`} replace />;

  return (
    <SocietyLayout>
      <div className="greeting">
        <h1>{dayPart().hello}{me ? `, ${me.name.split(' ')[0]}` : ''} <span className="wave" aria-hidden="true">👋</span></h1>
        <p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      </div>
      {seesMembers && dash.data && <Attention d={dash.data} path={path} />}
      <div className="hero" style={{ backgroundImage: `url(${countryside})` }}>
        <div>
          {society && <Badge value={society.status} />}
          <h1>{membership?.name}</h1>
          {society && <p><MapPin size={16} aria-hidden="true" />{society.address}</p>}
        </div>
      </div>
      <ErrorNote error={error} />
      {!society && !error && <p className="muted">Loading…</p>}
      {seesMembers && <Dashboard key={`d${base}`} d={dash.data} error={dash.error} path={path} />}
      {seesMembers && <Numbers key={base} base={base} isAdmin={isAdmin} />}
      {society && (
        <div className="columns">
          <section className="card">
            <h2>Society details</h2>
            <dl>
              <dt>Address</dt><dd>{society.address}</dd>
              <dt>Registration</dt><dd>{society.registration_details ?? '—'}</dd>
              <dt>Added</dt><dd>{formatDate(society.created_at)}</dd>
              <dt>Your role</dt><dd>{[...(headOf ? [`Head of ${headOf.name}`] : []), ...roles.filter((r) => !(headOf && r === 'society_admin')).map((r) => ROLE_NAMES[r])].join(', ')}</dd>
            </dl>
          </section>
          {(society.rules || (contacts.data?.length ?? 0) > 0) && (
            <section className="card">
              <h2>Rules and emergency contacts</h2>
              {society.rules && <p className="rules">{society.rules}</p>}
              <ul className="activity">
                {contacts.data?.slice(0, 6).map((c) => (
                  <li key={c.id}><strong>{c.name}</strong><a href={`tel:${c.phone.replace(/[^+\d]/g, '')}`}>{c.phone}</a></li>
                ))}
              </ul>
              {(contacts.data?.length ?? 0) > 6 && <Link to={`${path}/emergency-contacts`}>All emergency contacts</Link>}
            </section>
          )}
          {isAdmin && <Activity key={base} base={base} />}
        </div>
      )}
    </SocietyLayout>
  );
}

/** What is waiting for someone to act, as coloured chips that lead to the right page. All clear when nothing is. */
function Attention({ d, path }: { d: SocietyDashboard; path: string }) {
  const chips: { n: number; text: string; to: string; tone: string; icon: ReactNode }[] = [
    { n: d.complaints.open + d.complaints.in_progress, text: 'open complaints', to: `${path}/complaints`, tone: 'rose', icon: <MessageSquareWarning size={16} /> },
    { n: d.pendingJoinRequests, text: 'people waiting to join', to: `${path}/requests`, tone: 'teal', icon: <UserPlus size={16} /> },
    { n: d.attention.bookingsPending, text: 'bookings to approve', to: `${path}/clubhouse`, tone: 'saffron', icon: <PartyPopper size={16} /> },
    { n: d.attention.billsOverdue, text: 'overdue bills', to: `${path}/billing`, tone: 'green', icon: <Receipt size={16} /> },
    { n: d.attention.jobsOverdue, text: 'overdue maintenance jobs', to: `${path}/maintenance`, tone: 'blue', icon: <Wrench size={16} /> },
  ].filter((c) => c.n > 0);
  return (
    <section className="attention" aria-label="Needs your attention">
      {chips.length === 0 ? (
        <span className="attn clear"><Check size={16} aria-hidden="true" />All clear. Nothing is waiting for you.</span>
      ) : (
        <>
          <h2>Needs your attention</h2>
          {chips.map((c) => (
            <Link key={c.to} to={c.to} className={`attn ${c.tone}`}>{c.icon}<strong>{c.n}</strong> {c.text}</Link>
          ))}
        </>
      )}
    </section>
  );
}

function Dashboard({ d, error, path }: { d?: SocietyDashboard; error: unknown; path: string }) {
  if (error) return <ErrorNote error={error} />;
  if (!d) return <div className="stats"><Skeleton rows={1} height="4.2rem" /><Skeleton rows={1} height="4.2rem" /></div>;
  const collectedPct = d.month.billedPaise ? Math.round((d.month.collectedPaise / d.month.billedPaise) * 100) : 0;
  return (
    <>
      <div className="stats">
        <Stat icon={<Building2 size={20} />} label="Flats" value={d.flats.flats} />
        <Stat icon={<DoorClosed size={20} />} label="Occupied" value={d.flats.occupied} />
        <Stat icon={<DoorOpen size={20} />} label="Vacant" value={d.flats.vacant} />
        <Stat icon={<Home size={20} />} label="Rented out" value={d.flats.rented} />
      </div>
      <div className="stats">
        <Stat icon={<IndianRupee size={20} />} label={`Collected in ${monthLabel(d.month.period)}`} value={`${formatMoney(d.month.collectedPaise)}${d.month.billedPaise ? ` (${collectedPct}%)` : ''}`} />
        <Stat icon={<Wallet size={20} />} label="Pending this month" value={formatMoney(d.month.pendingPaise)} />
        <Stat icon={<MessageSquareWarning size={20} />} label="Open complaints" value={d.complaints.open + d.complaints.in_progress} />
        <Stat icon={<MailPlus size={20} />} label="Join requests waiting" value={d.pendingJoinRequests} />
      </div>
      <div className="columns">
        <section className="card">
          <h2>Collection, last six months</h2>
          <BarChart labels={['Billed', 'Collected']} data={d.trend.map((t) => ({ label: monthLabel(t.period), full: monthFull(t.period), a: t.billedPaise, b: t.collectedPaise }))} />
        </section>
        <section className="card">
          <h2>Coming up</h2>
          {d.upcomingBookings.length === 0 && <p className="muted">No clubhouse bookings coming up.</p>}
          <ul className="activity">
            {d.upcomingBookings.map((b) => (
              <li key={b.id}><span><strong>{b.title}</strong><small>Clubhouse</small></span><time>{formatDate(b.event_date)}, {b.start_time}</time></li>
            ))}
          </ul>
          {d.subscription && <p className="muted">Plan: {d.subscription.plan}, renews {formatDate(d.subscription.ends_on)}</p>}
        </section>
        <section className="card">
          <h2>Latest notices</h2>
          {d.recentNotices.length === 0 && <p className="muted">No notices yet.</p>}
          <ul className="activity">
            {d.recentNotices.map((n) => (
              <li key={n.id}><span><strong>{n.title}</strong><small>{NOTICE_NAMES[n.kind]}</small></span><time>{formatDate(n.created_at)}</time></li>
            ))}
          </ul>
          <Link to={`${path}/notices`}>All notices</Link>
        </section>
      </div>
    </>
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
        <Select aria-label="Role" value={role} onChange={(e) => { setRole(e.target.value); members.setOffset(0); }}>
          <option value="">All roles</option>
          <option value="guard">Guard / Security staff</option>
          {Object.entries(ROLE_NAMES).filter(([r]) => r !== 'guard').map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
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
            <Select name="role" defaultValue="resident">
              {Object.entries(ROLE_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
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
