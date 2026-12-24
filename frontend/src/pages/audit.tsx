import { useState } from 'react';
import type { AuditEntry } from '../types';
import { formatDateTime, Select, Table, useLoad, usePaged } from '../ui';

const ACTIONS: Record<string, string> = {
  'society.created': 'Society added',
  'invitation.created': 'Invitation sent',
  'invitation.accepted': 'Invitation accepted',
  'invitation.revoked': 'Invitation withdrawn',
  'membership.ended': 'Member removed',
  'user.password_reset': 'Password reset',
  'society.updated': 'Society details changed',
  'society.activated': 'Society marked active',
  'society.join_code_changed': 'New join code',
  'subscription.started': 'Plan started',
  'plan.created': 'Plan added',
  'plan.updated': 'Plan changed',
  'tower.created': 'Tower added',
  'tower.deleted': 'Tower deleted',
  'flat.created': 'Flat added',
  'flat.updated': 'Flat changed',
  'flat.deleted': 'Flat deleted',
  'property.imported': 'Flats imported',
  'occupancy.added': 'Resident added',
  'occupancy.ended': 'Resident moved out',
  'vehicle.added': 'Vehicle added',
  'vehicle.removed': 'Vehicle removed',
  'parking.added': 'Parking slot added',
  'parking.removed': 'Parking slot removed',
  'join.approved': 'Join request approved',
  'join.rejected': 'Join request rejected',
  'booking.requested': 'Clubhouse requested',
  'booking.approved': 'Clubhouse booking approved',
  'booking.rejected': 'Clubhouse booking rejected',
  'booking.cancelled': 'Clubhouse booking cancelled',
  'blacklist.added': 'Added to blacklist',
  'blacklist.lifted': 'Removed from blacklist',
  'group.created': 'Group added',
  'group.deleted': 'Group deleted',
  'group.manager_added': 'Group manager added',
  'group.manager_removed': 'Group manager removed',
  'society.group_changed': 'Society group changed',
};

const sentence = (text: string) => {
  const spaced = text.replace(/[._]/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

/** Known actions have a written name; the rest are made readable, such as "Event created". */
export const actionName = (action: string) => ACTIONS[action] ?? sentence(action);

const describe = (detail: AuditEntry['detail']) =>
  [detail.name, detail.email, typeof detail.role === 'string' && detail.role.replace('_', ' '),
    typeof detail.flats === 'number' && `${detail.flats} flats`, typeof detail.date === 'string' && detail.date]
    .filter(Boolean)
    .join(' · ');

/** Two logs: what administrators did, and what everyone else did. */
export function AuditTabs({ path }: { path: string }) {
  const [kind, setKind] = useState<'admin' | 'other'>('admin');
  const tabs = [['admin', 'Admin log'], ['other', 'Other activity log']] as const;
  return (
    <>
      <div className="tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={kind === id} className={kind === id ? 'on' : ''} onClick={() => setKind(id)}>{label}</button>
        ))}
      </div>
      <p className="muted">
        {kind === 'admin'
          ? 'Everything done by society administrators.'
          : 'What residents, guards, staff, committee members and the treasurer did.'}
      </p>
      <AuditTable key={kind} path={path} kind={kind} />
    </>
  );
}

interface FilterOptions {
  actions: string[]; entityTypes: string[]; actors: { id: string; name: string }[]; societies: { id: string; name: string }[];
}
const EMPTY = { action: '', entityType: '', actorId: '', societyId: '', from: '', to: '', search: '' };

/** The log with a filter bar. `path` is the audit-log endpoint; its `/filters` sibling lists what can be chosen. */
export function AuditTable({ path, kind }: { path: string; kind?: 'admin' | 'other' }) {
  const [f, setF] = useState(EMPTY);
  const [typed, setTyped] = useState('');
  const options = useLoad<FilterOptions>(`${path}/filters${kind ? `?kind=${kind}` : ''}`);
  const query = new URLSearchParams({ ...(kind && { kind }), ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }).toString();
  const list = usePaged<AuditEntry>(`${path}${query ? `?${query}` : ''}`);
  const set = (patch: Partial<typeof EMPTY>) => { setF({ ...f, ...patch }); list.setOffset(0); };
  const active = Object.values(f).some(Boolean);
  const o = options.data;
  return (
    <>
      <div className="filters" role="search" aria-label="Filter the log">
        <input type="search" aria-label="Search the details" placeholder="Search" style={{ maxWidth: '11rem' }} value={typed}
          onChange={(e) => setTyped(e.target.value)} onBlur={() => typed !== f.search && set({ search: typed })}
          onKeyDown={(e) => e.key === 'Enter' && set({ search: typed })} />
        {!!o?.societies.length && (
          <Select aria-label="Society" value={f.societyId} onChange={(e) => set({ societyId: e.target.value })}>
            <option value="">All societies</option>
            {o.societies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        )}
        <Select aria-label="Action" value={f.action} onChange={(e) => set({ action: e.target.value })}>
          <option value="">All actions</option>
          {o?.actions.map((a) => ({ a, label: actionName(a) })).sort((x, y) => x.label.localeCompare(y.label)).map(({ a, label }) => <option key={a} value={a}>{label}</option>)}
        </Select>
        <Select aria-label="Kind of record" value={f.entityType} onChange={(e) => set({ entityType: e.target.value })}>
          <option value="">All records</option>
          {o?.entityTypes.map((t) => ({ t, label: sentence(t) })).sort((x, y) => x.label.localeCompare(y.label)).map(({ t, label }) => <option key={t} value={t}>{label}</option>)}
        </Select>
        <Select aria-label="Person" value={f.actorId} onChange={(e) => set({ actorId: e.target.value })}>
          <option value="">Everyone</option>
          {o?.actors.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <label>From <input type="date" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} /></label>
        <label>To <input type="date" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} /></label>
        {active && <button type="button" onClick={() => { setF(EMPTY); setTyped(''); list.setOffset(0); }}>Clear filters</button>}
      </div>
      <Table
        list={list}
        empty={active ? 'Nothing matches these filters.' : 'Nothing recorded yet.'}
        columns={[
          ['When', (e) => formatDateTime(e.created_at)],
          ...(list.rows?.some((e) => e.society_name) ? [['Society', (e: AuditEntry) => e.society_name ?? '—'] as [string, (e: AuditEntry) => React.ReactNode]] : []),
          ['Who', (e) => e.actor_name ?? '—'],
          ['Action', (e) => <span className="chip">{actionName(e.action)}</span>],
          ['Details', (e) => describe(e.detail)],
        ]}
      />
    </>
  );
}
