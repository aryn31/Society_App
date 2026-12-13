import { useState } from 'react';
import { api } from '../api';
import type { Society } from '../types';
import { Badge, Field, formatDate, Form, Table, usePaged } from '../ui';
import { AuditTable } from './audit';
import { Layout } from './layout';

function PlatformLayout({ children }: { children: React.ReactNode }) {
  return (
    <Layout
      area="platform"
      subtitle="Super Admin"
      links={[['/platform/societies', 'Societies'], ['/platform/audit-log', 'Audit log']]}
      later={['Dashboard', 'Plans', 'Subscriptions', 'Revenue', 'Support']}
    >
      {children}
    </Layout>
  );
}

export function SocietiesPage() {
  const list = usePaged<Society>('/platform/societies');
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <PlatformLayout>
      <header>
        <h1>Societies</h1>
        <button className="primary" onClick={() => { setAdding(!adding); setNotice(null); }}>
          {adding ? 'Cancel' : 'Add society'}
        </button>
      </header>
      {notice && <div className={`note ${notice.ok ? 'success' : 'warning'}`}>{notice.text}</div>}
      {adding && (
        <div className="card narrow">
          <Form
            button="Add and invite admin"
            submit={async (d) => {
              const { emailSent } = await api<{ emailSent: boolean }>('/platform/societies', 'POST', {
                ...d,
                registrationDetails: d.registrationDetails || undefined,
              });
              setNotice(emailSent
                ? { ok: true, text: `${d.name} added. An invitation was sent to ${d.adminEmail}.` }
                : { ok: false, text: `${d.name} added, but the invitation email could not be sent.` });
              setAdding(false);
              list.reload();
            }}
          >
            <Field label="Society name"><input name="name" required maxLength={160} /></Field>
            <Field label="Address"><textarea name="address" required maxLength={500} rows={2} /></Field>
            <Field label="Registration details (optional)"><input name="registrationDetails" maxLength={500} /></Field>
            <Field label="Main admin's name"><input name="adminName" required maxLength={120} /></Field>
            <Field label="Main admin's email"><input name="adminEmail" type="email" required /></Field>
          </Form>
        </div>
      )}
      <Table
        list={list}
        empty="No societies yet."
        columns={[
          ['Society', (s) => s.name],
          ['Address', (s) => s.address],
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
