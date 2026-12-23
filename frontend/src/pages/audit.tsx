import { useState } from 'react';
import type { AuditEntry } from '../types';
import { formatDateTime, Table, usePaged } from '../ui';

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

export const actionName = (action: string) => ACTIONS[action] ?? action;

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
      <AuditTable key={kind} path={`${path}?kind=${kind}`} />
    </>
  );
}

export function AuditTable({ path }: { path: string }) {
  const list = usePaged<AuditEntry>(path);
  return (
    <Table
      list={list}
      empty="Nothing recorded yet."
      columns={[
        ['When', (e) => formatDateTime(e.created_at)],
        ['Who', (e) => e.actor_name ?? '—'],
        ['Action', (e) => <span className="chip">{actionName(e.action)}</span>],
        ['Details', (e) => describe(e.detail)],
      ]}
    />
  );
}
