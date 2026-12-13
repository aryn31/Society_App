import type { AuditEntry } from '../types';
import { formatDateTime, Table, usePaged } from '../ui';

const ACTIONS: Record<string, string> = {
  'society.created': 'Society added',
  'invitation.created': 'Invitation sent',
  'invitation.accepted': 'Invitation accepted',
  'invitation.revoked': 'Invitation withdrawn',
  'membership.ended': 'Member removed',
  'user.password_reset': 'Password reset',
};

export const actionName = (action: string) => ACTIONS[action] ?? action;

const describe = (detail: AuditEntry['detail']) =>
  [detail.name, detail.email, typeof detail.role === 'string' && detail.role.replace('_', ' ')]
    .filter(Boolean)
    .join(' · ');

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
