import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useParams } from 'react-router';
import { api } from '../api';
import { useSession } from '../session';
import { ROLE_NAMES, type Invitation, type Member, type Role, type Society } from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, formatDate, Form, Table, usePaged } from '../ui';
import { AuditTable } from './audit';
import { Layout } from './layout';

// What is shown follows the roles; the server enforces them.
const CAN_SEE_MEMBERS: Role[] = ['society_admin', 'treasurer', 'committee'];

function useSociety() {
  const { societyId } = useParams();
  const membership = useSession().me?.societies.find((s) => s.id === societyId);
  const roles = membership?.roles ?? [];
  return {
    membership,
    roles,
    base: `/societies/${societyId}`,
    isAdmin: roles.includes('society_admin'),
    seesMembers: roles.some((r) => CAN_SEE_MEMBERS.includes(r)),
  };
}

function SocietyLayout({ allowed = true, children }: { allowed?: boolean; children: ReactNode }) {
  const { membership, base, isAdmin, seesMembers } = useSociety();
  if (!membership || !allowed) return <Navigate to="/" replace />;
  const links: [string, string][] = [[`/society${base.slice('/societies'.length)}`, 'Overview']];
  if (seesMembers) links.push([`${links[0]![0]}/members`, 'Members']);
  if (isAdmin) links.push([`${links[0]![0]}/audit-log`, 'Audit log']);
  return (
    <Layout
      area="society"
      subtitle={membership.name}
      links={links}
      later={['Property', 'Billing', 'Complaints', 'Maintenance', 'Staff & Vendors', 'Community']}
    >
      {children}
    </Layout>
  );
}

export function SocietyOverviewPage() {
  const { base, roles, membership } = useSociety();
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
      <header><h1>{membership?.name}</h1></header>
      <ErrorNote error={error} />
      {!society && !error && <p className="muted">Loading…</p>}
      {society && (
        <div className="card narrow">
          <dl>
            <dt>Status</dt><dd><Badge value={society.status} /></dd>
            <dt>Address</dt><dd>{society.address}</dd>
            <dt>Registration</dt><dd>{society.registration_details ?? '—'}</dd>
            <dt>Added</dt><dd>{formatDate(society.created_at)}</dd>
            <dt>Your role</dt><dd>{roles.map((r) => ROLE_NAMES[r]).join(', ')}</dd>
          </dl>
        </div>
      )}
    </SocietyLayout>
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
  const members = usePaged<Member>(`${base}/members`);
  const columns: Parameters<typeof Table<Member>>[0]['columns'] = [
    ['Name', (m) => m.name],
    ['Email', (m) => m.email],
    ['Role', (m) => ROLE_NAMES[m.role]],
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
      <Table list={members} empty="No members yet." columns={columns} />
    </>
  );
}

function Invitations({ base }: { base: string }) {
  const pending = usePaged<Invitation>(`${base}/invitations`);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <>
      <h2>Invite someone</h2>
      <div className="card narrow">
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
          ['Name', (i) => i.name],
          ['Email', (i) => i.email],
          ['Role', (i) => ROLE_NAMES[i.role]],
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
      <header><h1>Audit log</h1></header>
      <AuditTable path={`${base}/audit-log`} />
    </SocietyLayout>
  );
}
