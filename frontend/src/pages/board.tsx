import { useState } from 'react';
import { api } from '../api';
import { DOC_CATEGORIES, LISTING_KINDS, type Listing, type LostFoundItem, type SocietyDocument } from '../types';
import { CircleHelp, FileText, Gift, KeyRound, PackageCheck, PackageSearch, Search, Store, Tag, Wrench, type LucideIcon } from 'lucide-react';
import { avatarColors, Badge, ConfirmButton, Empty, ErrorNote, Field, Form, formatDate, formatMoney, initials, Select, usePaged } from '../ui';
import { NeighbourTabs } from './sections';
import { SocietyLayout, useSociety } from './society';

const LISTING_ICONS: Record<keyof typeof LISTING_KINDS, LucideIcon> = { sale: Tag, rent: KeyRound, wanted: Search, service: Wrench, free: Gift };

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
            <label className="check"><input name="committeeOnly" type="checkbox" /> Only the admin and committee can see this</label>
          </Form>
        </div>
      )}
      <div className="filters">
        <Select aria-label="Kind" value={category} onChange={(e) => { setCategory(e.target.value); list.setOffset(0); }}>
          <option value="">All documents</option>
          {Object.entries(DOC_CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
      </div>
      {list.rows && list.rows.length === 0 && (
        <div className="card">
          <Empty icon={FileText} emoji="📄" title="No documents yet" hint={manages ? 'Share the rules, meeting minutes and forms. Add a link and everyone can find it here.' : 'Rules, minutes and forms will be listed here.'}>
            {manages && <button className="primary" onClick={() => setAdding(true)}>Add a document</button>}
          </Empty>
        </div>
      )}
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
  return <SocietyLayout><NeighbourTabs /><Listings /></SocietyLayout>;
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
        <label className="check"><input type="checkbox" checked={mine} onChange={(e) => { setMine(e.target.checked); list.setOffset(0); }} /> My posts</label>
      </div>
      {list.rows && list.rows.length === 0 && <div className="card"><Empty icon={Store} emoji="🛍️" title="Nothing posted yet" hint="Selling a cycle, renting a room, giving something away? Post it for your neighbours." /></div>}
      <div className="card-grid">
        {(list.rows ?? []).map((l) => {
          const Glyph = LISTING_ICONS[l.kind];
          return (
            <div className={`card tile${l.status !== 'active' ? ' dim' : ''}`} key={l.id}>
              <div className={`thumb ${l.kind}`} aria-hidden="true"><Glyph size={30} /></div>
              <div className="tile-body">
                <p className="tile-top"><span className={`tag ${l.kind}`}>{LISTING_KINDS[l.kind]}</span>{l.status !== 'active' && <Badge value={l.status} />}</p>
                <h2>{l.title}</h2>
                <p className="price">{l.price_paise != null ? formatMoney(l.price_paise) : l.kind === 'free' ? 'Free' : 'Ask for the price'}</p>
                {l.description && <p className="muted clamp">{l.description}</p>}
                <p className="tile-who"><span className="avatar" style={avatarColors(l.posted_by_name)} aria-hidden="true">{initials(l.posted_by_name)}</span><span>{l.posted_by_name}<small>{l.tower} {l.flat_number}{l.contact_phone ? ` · ${l.contact_phone}` : ''} · {formatDate(l.created_at)}</small></span></p>
                <p className="actions">
                  {l.is_mine && l.status === 'active' && <button onClick={() => void act(() => api(`${base}/listings/${l.id}/close`, 'POST'))}>Mark done</button>}
                  {moderates && l.status === 'active' && !l.is_mine && (
                    <button onClick={() => {
                      const reason = window.prompt('Why is this being removed? The person who posted it will be told.');
                      if (reason?.trim()) void act(() => api(`${base}/listings/${l.id}/remove`, 'POST', { reason: reason.trim() }));
                    }}>Remove</button>
                  )}
                </p>
              </div>
            </div>
          );
        })}
      </div>
      {list.more && <button onClick={() => list.setOffset(list.offset + 50)}>Show more</button>}
    </>
  );
}

export function LostFoundPage() {
  return <SocietyLayout><NeighbourTabs /><LostFound /></SocietyLayout>;
}

function LostFound() {
  const { base, managesEvents: moderates } = useSociety();
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('open');
  const list = usePaged<LostFoundItem>(`${base}/lost-found?${new URLSearchParams({ status, ...(kind && { kind }) })}`);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); setError(null); list.reload(); } catch (e) { setError(e); } };
  return (
    <>
      <header>
        <div><h1>Lost and found</h1><p className="muted">Lost something, or found something that is not yours? Post it here. Found items can be handed to the guard.</p></div>
        <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Report an item'}</button>
      </header>
      <ErrorNote error={error ?? list.error} />
      {adding && (
        <div className="card narrow">
          <Form button="Post" submit={async (d) => {
            await api(`${base}/lost-found`, 'POST', {
              kind: d.kind, title: d.title, date: d.date, place: d.place || undefined,
              description: d.description || undefined, contactPhone: d.phone || undefined,
            });
            setAdding(false); setStatus('open'); list.reload();
          }}>
            <Field label="I"><Select name="kind"><option value="lost">lost something</option><option value="found">found something</option></Select></Field>
            <Field label="What is it?"><input name="title" required maxLength={120} placeholder="Blue umbrella" /></Field>
            <Field label="When"><input name="date" type="date" required max={new Date().toLocaleDateString('en-CA')} defaultValue={new Date().toLocaleDateString('en-CA')} /></Field>
            <Field label="Where (optional)"><input name="place" maxLength={160} /></Field>
            <Field label="Phone to contact (optional)"><input name="phone" maxLength={30} /></Field>
            <Field label="Details (optional)"><textarea name="description" rows={3} maxLength={1000} /></Field>
          </Form>
        </div>
      )}
      <div className="filters">
        <Select aria-label="Kind" value={kind} onChange={(e) => { setKind(e.target.value); list.setOffset(0); }}>
          <option value="">Lost and found</option>
          <option value="lost">Lost</option>
          <option value="found">Found</option>
        </Select>
        <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); list.setOffset(0); }}>
          <option value="open">Still open</option>
          <option value="resolved">Returned or found</option>
        </Select>
      </div>
      {list.rows && list.rows.length === 0 && <div className="card"><Empty icon={PackageSearch} emoji="🔎" title="Nothing lost or found" hint="Good news. If something goes missing, or you find something, report it here." /></div>}
      <div className="card-grid">
        {(list.rows ?? []).map((i) => {
          const Glyph = i.kind === 'lost' ? CircleHelp : PackageCheck;
          return (
            <div className={`card tile${i.status === 'resolved' ? ' dim' : ''}`} key={i.id}>
              <div className={`thumb ${i.kind}`} aria-hidden="true"><Glyph size={30} /></div>
              <div className="tile-body">
                <p className="tile-top"><span className={`tag ${i.kind}`}>{i.kind === 'lost' ? 'Lost' : 'Found'}</span>{i.status === 'resolved' && <Badge value="resolved" />}</p>
                <h2>{i.title}</h2>
                {i.description && <p className="muted clamp">{i.description}</p>}
                <p className="muted">{i.place ? `${i.place} · ` : ''}{formatDate(i.happened_on)}</p>
                {i.resolved_note && <p>{i.resolved_note}</p>}
                <p className="tile-who"><span className="avatar" style={avatarColors(i.reported_by_name)} aria-hidden="true">{initials(i.reported_by_name)}</span><span>{i.reported_by_name}{i.contact_phone && <small>{i.contact_phone}</small>}</span></p>
                <p className="actions">
                  {i.is_mine && i.status === 'open' && (
                    <button onClick={() => {
                      const note = window.prompt(i.kind === 'lost' ? 'Got it back? Add a note (optional)' : 'Returned to its owner? Add a note (optional)', '');
                      if (note !== null) void act(() => api(`${base}/lost-found/${i.id}/resolve`, 'POST', note.trim() ? { note: note.trim() } : {}));
                    }}>{i.kind === 'lost' ? 'I found it' : 'Returned'}</button>
                  )}
                  {moderates && i.status === 'open' && !i.is_mine && (
                    <button onClick={() => {
                      const reason = window.prompt('Why is this being removed? The person who posted it will be told.');
                      if (reason?.trim()) void act(() => api(`${base}/lost-found/${i.id}/remove`, 'POST', { reason: reason.trim() }));
                    }}>Remove</button>
                  )}
                </p>
              </div>
            </div>
          );
        })}
      </div>
      {list.more && <button onClick={() => list.setOffset(list.offset + 50)}>Show more</button>}
    </>
  );
}
