import { Building2, CircleCheck, Plus, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import type { Society, SocietyGroup } from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, formatDate, Form, Person, Stat, Table, useLoad, usePaged } from '../ui';
import { AuditTable } from './audit';
import { PlanSelect } from './plans';
import { Layout } from './layout';

export function PlatformLayout({ children }: { children: React.ReactNode }) {
  return (
    <Layout
      area="platform"
      subtitle="Super Admin"
      links={[['/platform/societies', 'Societies'], ['/platform/groups', 'Groups'], ['/platform/plans', 'Plans'], ['/platform/audit-log', 'Audit log']]}
      later={['Dashboard', 'Revenue', 'Support']}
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
      <div className="card narrow">
        <h2>New group</h2>
        <Form button="Add group" submit={async (d, form) => {
          await api('/platform/groups', 'POST', { name: d.name });
          form.reset();
          reload();
        }}>
          <Field label="Group name"><input name="name" required maxLength={80} /></Field>
        </Form>
      </div>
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
          {ungrouped.length > 0 && (
            <form className="filters" onSubmit={async (e) => {
              e.preventDefault();
              const societyId = new FormData(e.currentTarget).get('societyId');
              if (societyId) {
                await api(`/platform/societies/${societyId}/group`, 'PUT', { groupId: g.id });
                reload();
              }
            }}>
              <select name="societyId" aria-label={`Add a society to ${g.name}`} defaultValue="">
                <option value="" disabled>Add a society…</option>
                {ungrouped.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button>Add</button>
            </form>
          )}
        </section>
      ))}
    </PlatformLayout>
  );
}
