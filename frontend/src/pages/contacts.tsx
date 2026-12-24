import { Phone, Siren } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { CONTACT_CATEGORIES, type EmergencyContact } from '../types';
import { ConfirmButton, Empty, ErrorNote, Field, Form, Select, useLoad } from '../ui';
import { SocietyLayout, useSociety } from './society';

const dial = (phone: string) => `tel:${phone.replace(/[^+\d]/g, '')}`;

export function ContactsPage() {
  return <SocietyLayout><Contacts /></SocietyLayout>;
}

function Contacts() {
  const { base, managesEvents: manages } = useSociety();
  const list = useLoad<EmergencyContact[]>(`${base}/emergency-contacts`);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const rows = list.data ?? [];
  const groups = Object.entries(CONTACT_CATEGORIES).map(([key, label]) => ({ key, label, rows: rows.filter((r) => r.category === key) })).filter((g) => g.rows.length);
  // Called as a function so that Select can see the options (see Kinds in gate.tsx).
  const Categories = () => <>{Object.entries(CONTACT_CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</>;

  return (
    <>
      <header>
        <div><h1>Emergency contacts</h1><p className="muted">Important numbers for the society. Tap a number to call it.</p></div>
        {manages && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add a contact'}</button>}
      </header>
      <ErrorNote error={error ?? list.error} />
      {adding && (
        <div className="card narrow">
          <Form button="Add contact" submit={async (d, form) => {
            await api(`${base}/emergency-contacts`, 'POST', { category: d.category, name: d.name, phone: d.phone, note: d.note || undefined });
            form.reset(); list.reload();
          }}>
            <Field label="Kind"><Select name="category">{Categories()}</Select></Field>
            <Field label="Name"><input name="name" required maxLength={80} placeholder="Main gate security" /></Field>
            <Field label="Phone number"><input name="phone" type="tel" required maxLength={20} placeholder="+91 98765 43210" /></Field>
            <Field label="Note (optional)"><input name="note" maxLength={200} placeholder="Open 24 hours" /></Field>
          </Form>
        </div>
      )}
      {list.data && rows.length === 0 && (
        <div className="card">
          <Empty icon={Siren} emoji="🚨" title="No emergency numbers yet" hint="Add security, ambulance, fire brigade, police and your maintenance contacts so everyone can find them quickly.">
          {manages && (
            <button onClick={async () => { try { await api(`${base}/emergency-contacts/standard`, 'POST'); setError(null); list.reload(); } catch (e) { setError(e); } }}>
              Add police, fire, ambulance and 112
            </button>
          )}
          </Empty>
        </div>
      )}
      {groups.map((g) => (
        <section className="card" key={g.key}>
          <h2>{g.label}</h2>
          <ul className="activity">
            {g.rows.map((c) => (
              <li key={c.id}>
                {editing === c.id ? (
                  <Form button="Save" submit={async (d) => {
                    await api(`${base}/emergency-contacts/${c.id}`, 'PATCH', { category: d.category, name: d.name, phone: d.phone, note: d.note });
                    setEditing(null); list.reload();
                  }}>
                    <Field label="Kind"><Select name="category" defaultValue={c.category}>{Categories()}</Select></Field>
                    <Field label="Name"><input name="name" required maxLength={80} defaultValue={c.name} /></Field>
                    <Field label="Phone number"><input name="phone" type="tel" required maxLength={20} defaultValue={c.phone} /></Field>
                    <Field label="Note"><input name="note" maxLength={200} defaultValue={c.note ?? ''} /></Field>
                  </Form>
                ) : (
                  <>
                    <span><strong>{c.name}</strong>{c.note && <small>{c.note}</small>}</span>
                    <span className="actions">
                      <a href={dial(c.phone)} aria-label={`Call ${c.name}`}><Phone size={14} aria-hidden="true" /> {c.phone}</a>
                      {manages && <button onClick={() => setEditing(c.id)}>Edit</button>}
                      {manages && <ConfirmButton label="Remove" confirm="Confirm removal" run={async () => { await api(`${base}/emergency-contacts/${c.id}`, 'DELETE'); list.reload(); }} />}
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
