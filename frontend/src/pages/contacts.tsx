import { Copy, Phone, Siren } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { CONTACT_CATEGORIES, type EmergencyContact } from '../types';
import { ConfirmButton, Empty, ErrorNote, Field, Form, Select, toast, useLoad } from '../ui';
import type { CSSProperties } from 'react';
import { SocietyLayout, useSociety } from './society';

const dial = (phone: string) => `tel:${phone.replace(/[^+\d]/g, '')}`;

/** Each kind of contact has its own colour and emoji, so a card can be recognised before it is read. */
const KIND: Record<EmergencyContact['category'], { emoji: string; color: string; soft: string }> = {
  security: { emoji: '🛡️', color: '#3a72b3', soft: '#e4edf8' },
  ambulance: { emoji: '🚑', color: '#c4493f', soft: '#fbe8e5' },
  fire: { emoji: '🚒', color: '#d2641c', soft: '#fdeadb' },
  police: { emoji: '👮', color: '#2f5fa8', soft: '#e3ebf8' },
  medical: { emoji: '🏥', color: '#0f6e78', soft: '#e1f1f0' },
  maintenance: { emoji: '🔧', color: '#b4690f', soft: '#fdefd8' },
  management: { emoji: '🏢', color: '#7a4a93', soft: '#f0e7f5' },
  utilities: { emoji: '💡', color: '#9a7b0c', soft: '#fbf3d3' },
  other: { emoji: '📞', color: '#5a6674', soft: '#ebeef1' },
};
/** Short enough to sit on one line in a card's corner. */
const SHORT: Record<EmergencyContact['category'], string> = {
  security: 'Security', ambulance: 'Ambulance', fire: 'Fire', police: 'Police', medical: 'Hospital',
  maintenance: 'Maintenance', management: 'Management', utilities: 'Utilities', other: 'Other',
};
/** The three that matter most when something is wrong: shown first, larger. */
const URGENT = new Set<EmergencyContact['category']>(['ambulance', 'fire', 'police']);
const tone = (c: EmergencyContact['category']) => ({ '--c': KIND[c].color, '--c-soft': KIND[c].soft }) as CSSProperties;

/** Copies with the clipboard API; if that is missing, refused or stuck, with the older way. Says what happened either way. */
async function copyNumber(phone: string) {
  const viaApi = async () => {
    await Promise.race([
      navigator.clipboard.writeText(phone),
      new Promise((_, reject) => window.setTimeout(() => reject(new Error('The clipboard did not answer')), 1500)),
    ]);
  };
  const viaSelection = () => {
    const box = document.createElement('textarea');
    box.value = phone;
    box.setAttribute('readonly', '');
    box.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    if (!ok) throw new Error('Copy was refused');
  };
  try {
    try { await viaApi(); } catch { viaSelection(); }
    toast('Number copied');
  } catch {
    toast('Could not copy. Select the number and copy it by hand.', { celebrate: false });
  }
}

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
  const urgent = rows.filter((r) => URGENT.has(r.category));
  // Everything else flows in one grid, in the order of its kind; each card says which kind it is.
  const others = rows.filter((r) => !URGENT.has(r.category));
  // Called as a function so that Select can see the options (see Kinds in gate.tsx).
  const Categories = () => <>{Object.entries(CONTACT_CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</>;

  // A plain function, called in the lists below: as a component it would be rebuilt on every render, closing an open edit form.
  const card = (c: EmergencyContact, big = false) => (
    <article key={c.id} className={`card contact-card${big ? ' big' : ''}`} style={tone(c.category)}>
      {editing === c.id ? (
        <Form button="Save" submit={async (d) => {
          await api(`${base}/emergency-contacts/${c.id}`, 'PATCH', { category: d.category, name: d.name, phone: d.phone, note: d.note });
          setEditing(null); list.reload();
        }}>
          <Field label="Kind"><Select name="category" defaultValue={c.category}>{Categories()}</Select></Field>
          <Field label="Name"><input name="name" required maxLength={80} defaultValue={c.name} /></Field>
          <Field label="Phone number"><input name="phone" type="tel" required maxLength={20} defaultValue={c.phone} /></Field>
          <Field label="Note"><input name="note" maxLength={200} defaultValue={c.note ?? ''} /></Field>
          <button type="button" onClick={() => setEditing(null)}>Cancel</button>
        </Form>
      ) : (
        <>
          <div className="contact-top">
            <span className="contact-icon" aria-hidden="true">{KIND[c.category].emoji}</span>
            {!big && <span className="contact-kind">{SHORT[c.category]}</span>}
          </div>
          <h3>{c.name}</h3>
          {/* The line is always there, even empty, so the numbers on neighbouring cards line up. */}
          <p className="contact-note">{c.note ?? (big && CONTACT_CATEGORIES[c.category].toLowerCase() !== c.name.toLowerCase() ? CONTACT_CATEGORIES[c.category] : '\u00a0')}</p>
          <p className="contact-number">{c.phone}</p>
          <div className="contact-actions">
            <a className="call-btn" href={dial(c.phone)} aria-label={`Call ${c.name} on ${c.phone}`}><Phone size={17} aria-hidden="true" />Call</a>
            <button type="button" className="copy-btn" onClick={() => void copyNumber(c.phone)} aria-label={`Copy the number for ${c.name}`}><Copy size={16} aria-hidden="true" />Copy</button>
          </div>
          {manages && (
            <p className="contact-manage">
              <button type="button" className="link" onClick={() => setEditing(c.id)}>Edit</button>
              <ConfirmButton label="Remove" confirm="Confirm removal" run={async () => { await api(`${base}/emergency-contacts/${c.id}`, 'DELETE'); list.reload(); }} />
            </p>
          )}
        </>
      )}
    </article>
  );

  return (
    <>
      <header>
        <div><h1>Emergency contacts</h1><p className="muted">Important numbers for the society. Tap Call to dial, or Copy to paste the number elsewhere.</p></div>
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
      {urgent.length > 0 && (
        <section className="contact-section" aria-label="Emergency services">
          <h2 className="contact-heading">🚨 Emergency services</h2>
          <div className="card-grid contact-grid urgent">{urgent.map((c) => card(c, true))}</div>
        </section>
      )}
      {others.length > 0 && (
        <section className="contact-section" aria-label="Other important numbers">
          <h2 className="contact-heading">📒 {urgent.length ? 'Other important numbers' : 'Important numbers'}</h2>
          <div className="card-grid contact-grid">{others.map((c) => card(c))}</div>
        </section>
      )}
    </>
  );
}
