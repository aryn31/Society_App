import { Building2, CircleCheck, Plus, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import type { Society } from '../types';
import { Badge, Field, formatDate, Form, Person, Stat, Table, usePaged } from '../ui';
import { AuditTable } from './audit';
import { PlanSelect } from './plans';
import { Layout } from './layout';

export function PlatformLayout({ children }: { children: React.ReactNode }) {
  return (
    <Layout
      area="platform"
      subtitle="Super Admin"
      links={[['/platform/societies', 'Societies'], ['/platform/plans', 'Plans'], ['/platform/audit-log', 'Audit log']]}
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
