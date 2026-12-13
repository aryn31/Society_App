import { useState } from 'react';
import { api } from '../api';
import { RELATION_NAMES, type JoinRequest, type Society } from '../types';
import { ConfirmButton, ErrorNote, Field, formatDate, Form, Person, Table, useLoad } from '../ui';
import { SocietyLayout, useSociety } from './society';

export function SettingsPage() {
  const { isAdmin, base } = useSociety();
  return (
    <SocietyLayout allowed={isAdmin}>
      <Settings key={base} />
    </SocietyLayout>
  );
}

function Settings() {
  const { base } = useSociety();
  const society = useLoad<Society>(base);
  return (
    <>
      <header><h1>Settings</h1></header>
      <ErrorNote error={society.error} />
      {society.data ? <ProfileForm society={society.data} base={base} /> : !society.error && <p className="muted">Loading…</p>}
    </>
  );
}

function ProfileForm({ society, base }: { society: Society; base: string }) {
  const [contacts, setContacts] = useState(() =>
    society.emergency_contacts.map((c, key) => ({ ...c, key })),
  );
  const [saved, setSaved] = useState(false);
  const set = (key: number, field: 'name' | 'phone', value: string) =>
    setContacts(contacts.map((c) => (c.key === key ? { ...c, [field]: value } : c)));
  return (
    <div className="card narrow">
      {saved && <div className="note success">Saved.</div>}
      <Form
        button="Save changes"
        submit={async (d) => {
          setSaved(false);
          await api(base, 'PUT', {
            address: d.address,
            registrationDetails: d.registrationDetails,
            rules: d.rules,
            emergencyContacts: contacts.map(({ name, phone }) => ({ name, phone })),
          });
          setSaved(true);
        }}
      >
        <Field label="Address"><textarea name="address" rows={2} required maxLength={500} defaultValue={society.address} /></Field>
        <Field label="Registration details"><input name="registrationDetails" maxLength={500} defaultValue={society.registration_details ?? ''} /></Field>
        <Field label="Society rules"><textarea name="rules" rows={6} maxLength={20000} defaultValue={society.rules ?? ''} /></Field>
        <h2 className="spaced">Emergency contacts</h2>
        {contacts.map((c) => (
          <div key={c.key} className="filters">
            <input aria-label="Contact name" placeholder="Name" required maxLength={80} value={c.name} onChange={(e) => set(c.key, 'name', e.target.value)} />
            <input aria-label="Contact phone" placeholder="Phone" required value={c.phone} onChange={(e) => set(c.key, 'phone', e.target.value)} />
            <button type="button" onClick={() => setContacts(contacts.filter((x) => x.key !== c.key))}>Remove</button>
          </div>
        ))}
        <p>
          <button type="button" onClick={() => setContacts([...contacts, { name: '', phone: '', key: Date.now() }])}>Add contact</button>
        </p>
      </Form>
    </div>
  );
}

export function RequestsPage() {
  const { reviewsJoins, base } = useSociety();
  return (
    <SocietyLayout allowed={reviewsJoins}>
      <Requests key={base} />
    </SocietyLayout>
  );
}

function Requests() {
  const { base, isAdmin } = useSociety();
  const requests = useLoad<JoinRequest[]>(`${base}/join-requests`);
  const code = useLoad<{ joinCode: string }>(`${base}/join-code`);
  const decide = async (id: string, action: 'approve' | 'reject') => {
    await api(`${base}/join-requests/${id}/${action}`, 'POST');
    requests.reload();
  };
  return (
    <>
      <header><h1>Join requests</h1></header>
      <div className="card narrow">
        <h2>Society join code</h2>
        <p className="join-code">{code.data?.joinCode ?? '…'}</p>
        <p className="muted">Residents enter this at <strong>{window.location.origin}/join</strong>. You still approve each request.</p>
        {isAdmin && (
          <ConfirmButton label="Make a new code" confirm="The old code will stop working" run={async () => { await api(`${base}/join-code`, 'POST'); code.reload(); }} />
        )}
      </div>
      <Table
        list={{ rows: requests.data, more: false, offset: 0, setOffset: () => {}, error: requests.error, reload: requests.reload }}
        empty="No requests are waiting."
        columns={[
          ['Name', (r) => <Person name={r.name} sub={r.email} />],
          ['Flat', (r) => r.flat],
          ['Relation', (r) => <span className="chip">{RELATION_NAMES[r.relation]}</span>],
          ['Asked', (r) => formatDate(r.created_at)],
          ['', (r) => (
            <span className="actions">
              <ConfirmButton label="Approve" confirm="Confirm approval" run={() => decide(r.id, 'approve')} />
              <ConfirmButton label="Reject" confirm="Confirm rejection" run={() => decide(r.id, 'reject')} />
            </span>
          )],
        ]}
      />
    </>
  );
}
