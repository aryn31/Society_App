import { Building2, CircleCheck, Clock, IndianRupee, Plus, Settings2, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api';
import type { PlatformDashboard, Society, SocietyGroup } from '../types';
import { Badge, BarChart, ConfirmButton, ErrorNote, Field, Form, formatDate, formatMoney, monthFull, monthLabel, Person, Select, Stat, Table, useLoad, usePaged } from '../ui';
import { AuditTable } from './audit';
import { PlanSelect } from './plans';
import { Layout } from './layout';

export function PlatformLayout({ children }: { children: React.ReactNode }) {
  return (
    <Layout
      area="platform"
      subtitle="Super Admin"
      links={[['/platform/dashboard', 'Dashboard'], ['/platform/societies', 'Societies'], ['/platform/groups', 'Groups'], ['/platform/groups/new', 'Create group'], ['/platform/plans', 'Plans'], ['/platform/support', 'Support'], ['/platform/audit-log', 'Audit log']]}
    >
      {children}
    </Layout>
  );
}

function Summary({ version }: { version: number }) {
  const [rows, setRows] = useState<Society[] | null>(null);
  useEffect(() => {
    let current = true;
    api<Society[]>('/platform/societies?limit=200').then((r) => current && setRows(r), () => {});
    return () => { current = false; };
  }, [version]);
  if (!rows) return null;
  const more = rows.length === 200 ? '+' : '';
  const count = (status: string) => rows.filter((s) => s.status === status).length + more;
  return (
    <div className="stats">
      <Stat icon={<Building2 size={20} />} label="Total societies" value={rows.length + more} />
      <Stat icon={<CircleCheck size={20} />} label="Active" value={count('active')} />
      <Stat icon={<Settings2 size={20} />} label="Setting up" value={count('setup')} />
    </div>
  );
}

export function SocietiesPage() {
  const list = usePaged<Society>('/platform/societies');
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(0);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <PlatformLayout>
      <header>
        <h1>Societies</h1>
        <button className="primary" onClick={() => { setAdding(!adding); setNotice(null); }}>
          {!adding && <Plus size={16} aria-hidden="true" />}
          {adding ? 'Cancel' : 'Add society'}
        </button>
      </header>
      <Summary version={added} />
      {notice && <div className={`note ${notice.ok ? 'success' : 'warning'}`}>{notice.text}</div>}
      {adding && (
        <div className="card narrow">
          <Form
            button="Add and invite admin"
            submit={async (d) => {
              const { emailSent } = await api<{ emailSent: boolean }>('/platform/societies', 'POST', {
                ...d,
                registrationDetails: d.registrationDetails || undefined,
                planId: d.planId || undefined,
              });
              setNotice(emailSent
                ? { ok: true, text: `${d.name} added. An invitation was sent to ${d.adminEmail}.` }
                : { ok: false, text: `${d.name} added, but the invitation email could not be sent.` });
              setAdding(false);
              list.reload();
              setAdded((n) => n + 1);
            }}
          >
            <Field label="Society name"><input name="name" required maxLength={160} /></Field>
            <Field label="Address"><textarea name="address" required maxLength={500} rows={2} /></Field>
            <Field label="Registration details (optional)"><input name="registrationDetails" maxLength={500} /></Field>
            <Field label="Main admin's name"><input name="adminName" required maxLength={120} /></Field>
            <Field label="Main admin's email"><input name="adminEmail" type="email" required /></Field>
            <PlanSelect optional />
          </Form>
        </div>
      )}
      <Table
        list={list}
        empty="No societies yet."
        columns={[
          ['Society', (s) => <Link to={`/platform/societies/${s.id}`}><Person name={s.name} sub={s.address} /></Link>],
          ['Added', (s) => formatDate(s.created_at)],
          ['Status', (s) => <Badge value={s.status} />],
        ]}
      />
    </PlatformLayout>
  );
}

export function PlatformAuditPage() {
  return (
    <PlatformLayout>
      <header><h1>Audit log</h1></header>
      <AuditTable path="/platform/audit-log" />
    </PlatformLayout>
  );
}

/** Societies run by one management company, kept together under a group. */
export function GroupsPage() {
  const groups = useLoad<SocietyGroup[]>('/platform/groups');
  const societies = useLoad<(Society & { group_id: string | null })[]>('/platform/societies?limit=200');
  const reload = () => { groups.reload(); societies.reload(); };
  const ungrouped = societies.data?.filter((s) => !s.group_id) ?? [];
  return (
    <PlatformLayout>
      <header><h1>Groups of societies</h1></header>
      <p className="muted">Put the societies of one management company under a single group.</p>
      <ErrorNote error={groups.error ?? societies.error} />
      <p><Link to="/platform/groups/new">Create a new group</Link></p>
      {groups.data?.length === 0 && <p className="muted">No groups yet.</p>}
      {groups.data?.map((g) => (
        <section key={g.id} className="card spaced-card">
          <div className="toolbar">
            <h2>{g.name} <span className="chip">{g.societies.length} {g.societies.length === 1 ? 'society' : 'societies'}</span></h2>
            {g.societies.length === 0 && (
              <ConfirmButton label="Delete group" confirm="Confirm delete" run={async () => {
                await api(`/platform/groups/${g.id}`, 'DELETE');
                reload();
              }} />
            )}
          </div>
          <ul className="activity">
            {g.societies.map((s) => (
              <li key={s.id}>
                <Link to={`/platform/societies/${s.id}`}>{s.name}</Link>
                <span className="actions">
                  <Badge value={s.status} />
                  <ConfirmButton label="Remove" confirm="Confirm remove" run={async () => {
                    await api(`/platform/societies/${s.id}/group`, 'PUT', { groupId: null });
                    reload();
                  }} />
                </span>
              </li>
            ))}
          </ul>
          <h3 className="spaced">Group managers</h3>
          <ul className="activity">
            {g.managers.length === 0 && <li className="muted">Nobody can sign in to manage this group yet.</li>}
            {g.managers.map((m) => (
              <li key={m.id}>
                <Person name={m.name} sub={m.email} />
                <ConfirmButton label="Remove" confirm="Confirm remove" run={async () => {
                  await api(`/platform/groups/${g.id}/managers/${m.id}`, 'DELETE');
                  reload();
                }} />
              </li>
            ))}
          </ul>
          <Form button="Add manager" submit={async (d, form) => {
            await api(`/platform/groups/${g.id}/managers`, 'POST', { email: d.email });
            form.reset();
            reload();
          }}>
            <Field label="Email of an existing account"><input name="email" type="email" required /></Field>
          </Form>
          {ungrouped.length > 0 && (
            <form className="filters" onSubmit={async (e) => {
              e.preventDefault();
              const societyId = new FormData(e.currentTarget).get('societyId');
              if (societyId) {
                await api(`/platform/societies/${societyId}/group`, 'PUT', { groupId: g.id });
                reload();
              }
            }}>
              <Select name="societyId" aria-label={`Add a society to ${g.name}`} defaultValue="">
                <option value="" disabled>Add a society…</option>
                {ungrouped.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
              <button>Add</button>
            </form>
          )}
        </section>
      ))}
    </PlatformLayout>
  );
}

export function DashboardPage() {
  const d = useLoad<PlatformDashboard>('/platform/dashboard');
  const x = d.data;
  return (
    <PlatformLayout>
      <header><h1>Dashboard</h1></header>
      <ErrorNote error={d.error} />
      {x && (
        <>
          <div className="stats">
            <Stat icon={<Building2 size={20} />} label="Societies" value={x.societies.total} />
            <Stat icon={<CircleCheck size={20} />} label="Active" value={x.societies.byStatus.active ?? 0} />
            <Stat icon={<Users size={20} />} label="Registered residents" value={x.registeredResidents} />
            <Stat icon={<IndianRupee size={20} />} label={`Pending payments (${x.pendingPayments.count})`} value={formatMoney(x.pendingPayments.paise)} />
          </div>
          <div className="stats">
            {(['grace', 'restricted', 'suspended'] as const).map((st) => (
              <Stat key={st} icon={<Clock size={20} />} label={`In ${st}`} value={x.societies.byStatus[st] ?? 0} />
            ))}
            <Stat icon={<Settings2 size={20} />} label="Setting up" value={x.societies.byStatus.setup ?? 0} />
          </div>
          <div className="columns">
            <section className="card">
              <h2>Revenue, last six months</h2>
              <BarChart labels={['Subscriptions received']} data={x.revenueTrend.map((r) => ({ label: monthLabel(r.month), full: monthFull(r.month), a: r.paise }))} />
            </section>
            <section className="card">
              <h2>Renewals due in 30 days</h2>
              {x.renewalsDue.length === 0 && <p className="muted">None.</p>}
              <ul className="activity">
                {x.renewalsDue.map((r) => (
                  <li key={r.id}>
                    <Link to={`/platform/societies/${r.id}`}>{r.name}</Link>
                    <span>{r.days_left < 0 ? `${-r.days_left} days overdue` : `in ${r.days_left} days`} · {formatDate(r.ends_on)}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="card">
              <h2>Recently added</h2>
              <ul className="activity">
                {x.recentSocieties.map((r) => (
                  <li key={r.id}><Link to={`/platform/societies/${r.id}`}>{r.name}</Link><Badge value={r.status} /></li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </PlatformLayout>
  );
}

/** Make a new group, and optionally give it its first manager and societies straight away. */
export function CreateGroupPage() {
  const navigate = useNavigate();
  const societies = useLoad<(Society & { group_id: string | null })[]>('/platform/societies?limit=200');
  const ungrouped = societies.data?.filter((s) => !s.group_id) ?? [];
  return (
    <PlatformLayout>
      <header><h1>Create a group</h1></header>
      <p className="muted">A group puts the societies of one management company together, under managers who can look after all of them.</p>
      <ErrorNote error={societies.error} />
      <div className="card narrow">
        <Form button="Create group" submit={async (d, form) => {
          const created = await api<{ id: string }>('/platform/groups', 'POST', { name: d.name });
          if (d.email) await api(`/platform/groups/${created.id}/managers`, 'POST', { email: d.email });
          const picked = [...form.querySelectorAll<HTMLInputElement>('input[data-society]:checked')].map((el) => el.value);
          for (const societyId of picked) await api(`/platform/societies/${societyId}/group`, 'PUT', { groupId: created.id });
          navigate('/platform/groups');
        }}>
          <Field label="Group name"><input name="name" required maxLength={80} /></Field>
          <Field label="First manager's email (optional, an existing account)"><input name="email" type="email" /></Field>
          {ungrouped.length > 0 && (
            <fieldset>
              <legend className="muted">Societies to add (optional)</legend>
              <div className="checks">{ungrouped.map((s) => <label key={s.id}><input data-society type="checkbox" value={s.id} />{s.name}</label>)}</div>
            </fieldset>
          )}
        </Form>
      </div>
    </PlatformLayout>
  );
}
