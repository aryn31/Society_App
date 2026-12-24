import { useState } from 'react';
import { api } from '../api';
import { DOC_CATEGORIES, LISTING_KINDS, type Listing, type SocietyDocument } from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, Form, formatDate, formatMoney, Select, usePaged } from '../ui';
import { SocietyLayout, useSociety } from './society';

export function DocumentsPage() {
  return <SocietyLayout><Documents /></SocietyLayout>;
}

function Documents() {
  const { base, managesEvents: manages } = useSociety();
  const [category, setCategory] = useState('');
  const list = usePaged<SocietyDocument>(`${base}/documents${category ? `?category=${category}` : ''}`);
  const [adding, setAdding] = useState(false);
  return (
    <>
      <header>
        <div><h1>Documents</h1><p className="muted">Rules, meeting minutes, forms and other papers. Each one opens in its own place online.</p></div>
        {manages && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add a document'}</button>}
      </header>
      <ErrorNote error={list.error} />
      {adding && (
        <div className="card narrow">
          <Form button="Add document" submit={async (d) => {
            await api(`${base}/documents`, 'POST', { title: d.title, category: d.category, url: d.url, description: d.description || undefined, committeeOnly: d.committeeOnly === 'on' });
            setAdding(false); list.reload();
          }}>
            <Field label="Title"><input name="title" required maxLength={160} /></Field>
            <Field label="Kind"><Select name="category">{Object.entries(DOC_CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <Field label="Link (starts with https://)"><input name="url" type="url" required pattern="https://.*" placeholder="https://drive.google.com/…" /></Field>
            <Field label="Note (optional)"><input name="description" maxLength={500} /></Field>
            <label><input name="committeeOnly" type="checkbox" /> Only the admin and committee can see this</label>
          </Form>
        </div>
      )}
      <div className="filters">
        <Select aria-label="Kind" value={category} onChange={(e) => { setCategory(e.target.value); list.setOffset(0); }}>
          <option value="">All documents</option>
          {Object.entries(DOC_CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
      </div>
      {(list.rows ?? []).length === 0 && <div className="card"><p className="muted">No documents.</p></div>}
      {(list.rows ?? []).map((d) => (
        <div className="card" key={d.id}>
          <h2><a href={d.url} target="_blank" rel="noopener noreferrer">{d.title}</a> <span className="chip">{DOC_CATEGORIES[d.category]}</span> {d.committee_only && <Badge value="committee only" />} {d.archived_at && <Badge value="archived" />}</h2>
          {d.description && <p>{d.description}</p>}
          <p className="muted">Added {formatDate(d.created_at)}</p>
          {manages && !d.archived_at && <ConfirmButton label="Archive" confirm="Confirm archive" run={async () => { await api(`${base}/documents/${d.id}/archive`, 'POST'); list.reload(); }} />}
        </div>
      ))}
      {list.more && <button onClick={() => list.setOffset(list.offset + 50)}>Show more</button>}
    </>
  );
}

export function ListingsPage() {
  return <SocietyLayout><Listings /></SocietyLayout>;
}

function Listings() {
  const { base, managesEvents: moderates, mayHaveFlat } = useSociety();
  const [kind, setKind] = useState('');
  const [mine, setMine] = useState(false);
  const list = usePaged<Listing>(`${base}/listings?${new URLSearchParams({ ...(kind && { kind }), ...(mine && { mine: 'true' }) })}`);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); setError(null); list.reload(); } catch (e) { setError(e); } };
  return (
    <>
      <header>
        <div><h1>Marketplace</h1><p className="muted">Things neighbours sell, rent, give away or ask for. Posts expire after 30 days.</p></div>
        {mayHaveFlat && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Post something'}</button>}
      </header>
      <ErrorNote error={error ?? list.error} />
      {adding && (
        <div className="card narrow">
          <Form button="Post" submit={async (d) => {
            await api(`${base}/listings`, 'POST', {
              kind: d.kind, title: d.title, description: d.description || undefined,
              pricePaise: d.price ? Math.round(Number(d.price) * 100) : undefined, contactPhone: d.phone || undefined,
            });
            setAdding(false); list.reload();
          }}>
            <Field label="Kind"><Select name="kind">{Object.entries(LISTING_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <Field label="Title"><input name="title" required maxLength={120} /></Field>
            <Field label="Price in rupees (optional)"><input name="price" type="number" min={0} step="0.01" /></Field>
            <Field label="Phone to contact (optional)"><input name="phone" maxLength={30} /></Field>
            <Field label="Details (optional)"><textarea name="description" rows={3} maxLength={1000} /></Field>
          </Form>
        </div>
      )}
      <div className="filters">
        <Select aria-label="Kind" value={kind} onChange={(e) => { setKind(e.target.value); list.setOffset(0); }}>
          <option value="">Everything</option>
          {Object.entries(LISTING_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <label><input type="checkbox" checked={mine} onChange={(e) => { setMine(e.target.checked); list.setOffset(0); }} /> My posts</label>
      </div>
      {(list.rows ?? []).length === 0 && <div className="card"><p className="muted">Nothing here.</p></div>}
      {(list.rows ?? []).map((l) => (
        <div className="card" key={l.id}>
          <h2>{l.title} <span className="chip">{LISTING_KINDS[l.kind]}</span> {l.status !== 'active' && <Badge value={l.status} />}</h2>
          <p>{l.price_paise != null ? formatMoney(l.price_paise) : l.kind === 'free' ? 'Free' : 'Ask for the price'}</p>
          {l.description && <p>{l.description}</p>}
          <p className="muted">{l.posted_by_name}, {l.tower} {l.flat_number}{l.contact_phone ? ` · ${l.contact_phone}` : ''} · posted {formatDate(l.created_at)}</p>
          {l.is_mine && l.status === 'active' && <button onClick={() => void act(() => api(`${base}/listings/${l.id}/close`, 'POST'))}>Mark done</button>}
          {moderates && l.status === 'active' && !l.is_mine && (
            <button onClick={() => {
              const reason = window.prompt('Why is this being removed? The person who posted it will be told.');
              if (reason?.trim()) void act(() => api(`${base}/listings/${l.id}/remove`, 'POST', { reason: reason.trim() }));
            }}>Remove</button>
          )}
        </div>
      ))}
      {list.more && <button onClick={() => list.setOffset(list.offset + 50)}>Show more</button>}
    </>
  );
}
