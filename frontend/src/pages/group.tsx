import { Building2, DoorClosed, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { api } from '../api';
import { useSession } from '../session';
import type { GroupAdmins, GroupOverview } from '../types';
import { Badge, ConfirmButton, Empty, ErrorNote, Field, Form, formatDate, Select, Stat, Table, useLoad } from '../ui';
import { AuditTable } from './audit';
import { Layout } from './layout';

type Tab = 'societies' | 'admins' | 'activity';

/**
 * For the head of a group of societies. They hold the admin's role in every society of the group,
 * and here they add societies, look after the admins and see what is happening across the group.
 */
export function GroupPage() {
  const { groupId } = useParams();
  const { me, reload: reloadMe } = useSession();
  const membership = me?.groups.find((g) => g.id === groupId);
  const overview = useLoad<GroupOverview>(`/me/groups/${groupId}`);
  const [tab, setTab] = useState<Tab>('societies');
  if (!membership) return <Navigate to="/home" replace />;
  const societies = overview.data?.societies ?? [];
  const sum = (key: 'flats' | 'occupied' | 'residents') => societies.reduce((n, s) => n + s[key], 0);
  const tabs: [Tab, string][] = [['societies', 'Societies'], ['admins', 'Society admins'], ['activity', 'Group activity']];
  return (
    <Layout area="society" subtitle={`Group: ${membership.name}`} links={[[`/group/${groupId}`, 'Overview']]}>
      <header><div><h1>{membership.name}</h1><p className="muted">You are the head of this group, with the admin's access to each of its societies.</p></div></header>
      <ErrorNote error={overview.error} />
      {overview.data && (
        <div className="stats">
          <Stat icon={<Building2 size={20} />} label="Societies" value={societies.length} />
          <Stat icon={<DoorClosed size={20} />} label="Flats" value={sum('flats')} />
          <Stat icon={<Users size={20} />} label="People" value={sum('residents')} />
        </div>
      )}
      <div className="tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'societies' && <Societies groupId={groupId!} societies={societies} reload={() => { overview.reload(); void reloadMe(); }} />}
      {tab === 'admins' && <Admins groupId={groupId!} />}
      {tab === 'activity' && <AuditTable path={`/me/groups/${groupId}/audit-log`} />}
    </Layout>
  );
}

function Societies({ groupId, societies, reload }: { groupId: string; societies: GroupOverview['societies']; reload: () => void }) {
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState('');
  return (
    <>
      <p>
        <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add a society'}</button>
      </p>
      {note && <div className="note success">{note}</div>}
      {adding && (
        <div className="card narrow">
          <Form button="Create society" submit={async (d) => {
            const r = await api<{ emailSent: boolean }>(`/me/groups/${groupId}/societies`, 'POST', {
              name: d.name, address: d.address, registrationDetails: d.registrationDetails || undefined, adminEmail: d.adminEmail, adminName: d.adminName,
            });
            setNote(r.emailSent ? `Society created. An invitation was emailed to ${d.adminEmail}.` : `Society created, but the invitation email could not be sent to ${d.adminEmail}. Invite them again under Society admins.`);
            setAdding(false); reload();
          }}>
            <Field label="Society name"><input name="name" required maxLength={160} /></Field>
            <Field label="Address"><textarea name="address" rows={2} required maxLength={500} /></Field>
            <Field label="Registration details (optional)"><input name="registrationDetails" maxLength={500} /></Field>
            <h2 className="spaced">Its first admin</h2>
            <Field label="Admin's name"><input name="adminName" required maxLength={120} /></Field>
            <Field label="Admin's email"><input name="adminEmail" type="email" required /></Field>
            <p className="muted">Plans and subscriptions are set by the platform team. You can set the society up straight away.</p>
          </Form>
        </div>
      )}
      <Table
        list={{ rows: societies, more: false, offset: 0, setOffset: () => {}, error: null, reload }}
        empty="No societies are in this group yet."
        columns={[
          ['Society', (s) => <span><strong><Link to={`/society/${s.id}`}>{s.name}</Link></strong><small>{s.address}</small></span>],
          ['Status', (s) => <Badge value={s.status} />],
          ['Towers', (s) => s.towers],
          ['Flats', (s) => s.flats],
          ['Occupied', (s) => s.occupied],
          ['People', (s) => s.residents],
        ]}
      />
    </>
  );
}

function Admins({ groupId }: { groupId: string }) {
  const list = useLoad<GroupAdmins[]>(`/me/groups/${groupId}/admins`);
  const [inviting, setInviting] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  return (
    <>
      <ErrorNote error={error ?? list.error} />
      {list.data?.length === 0 && <div className="card"><Empty icon={Building2} emoji="🏘️" title="No societies in this group yet" hint="Add a society on the Societies tab, and its admins will appear here." /></div>}
      {list.data?.map((s) => (
        <section className="card" key={s.societyId}>
          <h2><Link to={`/society/${s.societyId}/members`}>{s.society}</Link></h2>
          <ul className="activity">
            {s.admins.map((a) => (
              <li key={a.id}>
                <span><strong>{a.name}</strong><small>{a.email} · admin since {formatDate(a.since)}</small></span>
                <span>
                  <ConfirmButton label="Remove" confirm="Confirm removal" run={async () => {
                    try { await api(`/me/groups/${groupId}/societies/${s.societyId}/admins/${a.id}`, 'DELETE'); setError(null); } catch (e) { setError(e); }
                    list.reload();
                  }} />
                </span>
              </li>
            ))}
            {s.pending.map((p) => (
              <li key={p.id}><span><strong>{p.name}</strong><small>{p.email} · invited, waiting to accept</small></span><Badge value="pending" /></li>
            ))}
            {s.admins.length === 0 && s.pending.length === 0 && <li className="muted">No admin yet.</li>}
          </ul>
          {inviting === s.societyId ? (
            <Form button="Send invitation" submit={async (d) => {
              await api(`/me/groups/${groupId}/societies/${s.societyId}/admins`, 'POST', { name: d.name, email: d.email });
              setInviting(null); list.reload();
            }}>
              <Field label="Name"><input name="name" required maxLength={120} /></Field>
              <Field label="Email"><input name="email" type="email" required /></Field>
            </Form>
          ) : (
            <button onClick={() => setInviting(s.societyId)}>Invite an admin</button>
          )}
        </section>
      ))}
    </>
  );
}
