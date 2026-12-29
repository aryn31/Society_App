import { CalendarCheck, DoorOpen, Hourglass, Phone, UserCheck, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { VISITOR_KINDS, type DeskVisitor, type GateHelper, type GuardDesk, type ParkingOverview } from '../types';
import { avatarColors, ErrorNote, initials, Select, useLoad } from '../ui';
import { CodeCheckIn, VehicleCheck, WalkInForm } from './gate';
import { SocietyLayout, useSociety } from './society';

const REFRESH_SECONDS = 10;
const dial = (phone: string) => `tel:${phone.replace(/[^+\d]/g, '')}`;
/** "12 min", "3 h 5 min", "2 days 4 h": how long someone has waited. */
const waited = (min: number) => (min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.floor(min / 1440)} d ${Math.floor((min % 1440) / 60)} h`);
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '');

/** Only the form for someone at the gate, opened from the menu. */
export function GateVisitorPage() {
  const { worksGate } = useSociety();
  return <SocietyLayout allowed={worksGate}><GateVisitor /></SocietyLayout>;
}

function GateVisitor() {
  const { path } = useSociety();
  const [sent, setSent] = useState(0);
  return (
    <>
      <header>
        <div><h1>Visitor at the gate</h1><p className="muted">Someone is here with no announcement. The flat is asked to allow or deny; nobody is let in until it says yes.</p></div>
      </header>
      {sent > 0 && <div className="note success" role="status">Sent. The flat has been asked. <Link to={`${path}/guard`}>See it on the guard desk</Link></div>}
      <WalkInForm key={sent} onDone={() => setSent((n) => n + 1)} />
    </>
  );
}

export function GuardDeskPage() {
  const { worksGate } = useSociety();
  return <SocietyLayout allowed={worksGate}><GuardDesk /></SocietyLayout>;
}

function GuardDesk() {
  const { base, path } = useSociety();
  const desk = useLoad<GuardDesk>(`${base}/gate/desk`);
  const parking = useLoad<ParkingOverview>(`${base}/parking`);
  const helpers = useLoad<GateHelper[]>(`${base}/gate/helpers`);
  const [helperSearch, setHelperSearch] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [updated, setUpdated] = useState<Date | null>(null);

  // Residents answer on their own phones: refresh on a timer so the guard never has to reload.
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) desk.reload(); }, REFRESH_SECONDS * 1000);
    return () => window.clearInterval(timer);
  }, [desk.reload]);
  useEffect(() => { if (desk.data) setUpdated(new Date()); }, [desk.data]);

  const act = async (fn: () => Promise<unknown>) => {
    try { await fn(); setError(null); desk.reload(); parking.reload(); } catch (e) { setError(e); }
  };
  const post = (p: string, body?: object) => act(() => api(`${base}/visitors/${p}`, 'POST', body));
  const d = desk.data;
  const freeSlots = (v: DeskVisitor) => (parking.data?.visitorSlots ?? []).filter((s) => !s.visitor_id || s.id === v.slot_id);

  const counts: [string, number | undefined, string, string][] = [
    ['Waiting', d?.waiting.length, 'waiting', '⏳'], ['Allowed', d?.approved.length, 'allowed', '✅'],
    ['Inside', d?.inside.length, 'inside', '🏠'], ['Expected today', d?.expected_today.length, 'expected', '📅'],
  ];
  const needle = helperSearch.trim().toLowerCase();
  const shownHelpers = (helpers.data ?? []).filter((h) => !needle || [h.name, h.job_title, h.phone ?? '', `${h.tower_name} ${h.flat_number}`, h.flat_number].some((x) => x.toLowerCase().includes(needle)));
  const who = (v: DeskVisitor) => (
    <span className="visitor-who">
      <span className="avatar" style={avatarColors(v.name)} aria-hidden="true">{initials(v.name)}</span>
      <span><strong>{v.name}</strong><small>{VISITOR_KINDS[v.kind]} · {v.tower_name} {v.flat_number}{v.vehicle_number ? ` · ${v.vehicle_number}` : ''}</small></span>
    </span>
  );

  return (
    <>
      <header>
        <div>
          <h1>Guard desk</h1>
          <p className="muted" aria-live="polite"><span className="live-dot" aria-hidden="true" />
            {desk.error ? 'No connection. Trying again…' : updated ? `Updates by itself every ${REFRESH_SECONDS} seconds. Last update ${updated.toLocaleTimeString('en-IN')}.` : 'Loading…'}
          </p>
        </div>
      </header>
      <ErrorNote error={error} />

      <div className="desk-counts" role="list">
        {counts.map(([label, n, tone, emoji]) => (
          <div key={label} role="listitem" className={`desk-count ${tone}${tone === 'waiting' && (n ?? 0) > 0 ? ' alert' : ''}`}>
            <strong>{n ?? '–'}</strong><span>{label}</span>
          </div>
        ))}
      </div>

      <div className="columns desk-tools">
        <CodeCheckIn onDone={desk.reload} />
        <VehicleCheck />
      </div>

      <section className="card desk-card waiting" aria-label="Waiting for an answer">
        <h2><Hourglass size={18} aria-hidden="true" />Waiting for an answer</h2>
        {d?.waiting.length === 0 && <p className="muted">Nobody is waiting.</p>}
        <ul className="visitors">
          {d?.waiting.map((v) => (
            <li key={v.id} className={v.unanswered ? 'unanswered' : undefined}>
              {who(v)}
              {v.purpose && <p className="wait-purpose">{v.purpose}</p>}
              <span className="visitor-state">
                {v.unanswered ? <span className="pulse-badge">No answer · {waited(v.waiting_minutes ?? 0)}</span> : <small>Waiting {waited(v.waiting_minutes ?? 0)}</small>}
              </span>
              {v.unanswered && (
                <span className="call-row">
                  {v.flat_phones?.length ? v.flat_phones.map((p) => (
                    <a key={p.phone} className="call-button" href={dial(p.phone)}><Phone size={16} aria-hidden="true" /><span>Call {p.name}<small>{p.phone}</small></span></a>
                  )) : <small>No phone number on file for this flat.</small>}
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className="muted">Nobody is let in until the flat allows them.</p>
      </section>

      <section className="card desk-card allowed" aria-label="Allowed in">
        <h2><DoorOpen size={18} aria-hidden="true" />Allowed, let them in</h2>
        {d?.approved.length === 0 && <p className="muted">Nobody is waiting to go in.</p>}
        <ul className="visitors">
          {d?.approved.map((v) => (
            <li key={v.id}>{who(v)}<button className="primary big" onClick={() => void post(`${v.id}/enter`)}>Let in</button></li>
          ))}
        </ul>
        {!!d?.denied.length && (
          <>
            <h3>Turned down in the last 2 hours</h3>
            <ul className="visitors">
              {d.denied.map((v) => <li key={v.id}>{who(v)}<span className="tag lost">Said no</span></li>)}
            </ul>
          </>
        )}
      </section>

      <div className="columns desk-lists">
        <section className="card desk-card inside" aria-label="Inside now">
          <h2><UserCheck size={18} aria-hidden="true" />Inside now</h2>
          {d?.inside.length === 0 && <p className="muted">No visitors inside.</p>}
          <ul className="visitors">
            {d?.inside.map((v) => (
              <li key={v.id}>
                {who(v)}
                <span className="visitor-state"><small>In at {time(v.entered_at)}</small>{v.expected_out_at && <small className={new Date(v.expected_out_at) < new Date() ? 'overdue' : undefined}>{new Date(v.expected_out_at) < new Date() ? 'Overdue, was due out ' : 'Due out '}{time(v.expected_out_at)}</small>}</span>
                <span className="actions">
                  {!!parking.data?.visitorSlots.length && (
                    <Select aria-label={`Parking for ${v.name}`} value={v.slot_id ?? ''} onChange={(e) => void act(() => api(`${base}/visitors/${v.id}/slot`, 'POST', e.target.value ? { slotId: e.target.value } : {}))}>
                      <option value="">No parking</option>
                      {freeSlots(v).map((s) => <option key={s.id} value={s.id}>{s.number}</option>)}
                    </Select>
                  )}
                  <button className="big" onClick={() => void post(`${v.id}/exit`)}>Mark left</button>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card desk-card expected" aria-label="Expected today">
          <h2><CalendarCheck size={18} aria-hidden="true" />Expected today</h2>
          {d?.expected_today.length === 0 && <p className="muted">No announced visitors today.</p>}
          <ul className="visitors">
            {d?.expected_today.map((v) => <li key={v.id}>{who(v)}<small>Check in with their code{v.expected_out_at ? ` · due out ${time(v.expected_out_at)}` : ''}</small></li>)}
          </ul>
        </section>
      </div>

      <section className="card desk-card" aria-label="Household staff">
        <h2><Users size={18} aria-hidden="true" />Household staff</h2>
        <p className="muted">Maids, cooks, drivers and others that flats have registered. Check who they work for before letting them in.</p>
        <input aria-label="Search household staff" placeholder="Name, work, phone or flat" value={helperSearch} onChange={(e) => setHelperSearch(e.target.value)} />
        {helpers.data?.length === 0 && <p className="muted">No one has registered household staff yet.</p>}
        {!!helpers.data?.length && !shownHelpers.length && <p className="muted">No match.</p>}
        <ul className="visitors">
          {shownHelpers.map((h) => (
            <li key={h.id}>
              <span className="visitor-who">
                <span className="avatar" style={avatarColors(h.name)} aria-hidden="true">{initials(h.name)}</span>
                <span><strong>{h.name}</strong><small>{h.job_title} · works at {h.tower_name} {h.flat_number}</small></span>
              </span>
              <span className="visitor-state">
                {(h.work_days || h.work_start) && <small>{[h.work_days, h.work_start && h.work_end ? `${h.work_start.slice(0, 5)} to ${h.work_end.slice(0, 5)}` : ''].filter(Boolean).join(' · ')}</small>}
                {h.phone && <a className="call-button" href={dial(h.phone)}><Phone size={16} aria-hidden="true" />Call</a>}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <p className="muted desk-links">
        Also: <Link to={`${path}/emergency-contacts`}>Emergency contacts</Link> · <Link to={`${path}/blacklist`}>Blacklist</Link> · <Link to={`${path}/directory`}>Directory</Link> · <Link to={`${path}/lost-found`}>Lost and found</Link> · <Link to={`${path}/gate`}>Full visitor log</Link>
      </p>
    </>
  );
}
