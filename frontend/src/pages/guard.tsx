import { Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { VISITOR_KINDS, type DeskVisitor, type GuardDesk, type ParkingOverview } from '../types';
import { Badge, ErrorNote, Select, useLoad } from '../ui';
import { CodeCheckIn, VehicleCheck, WalkInForm } from './gate';
import { SocietyLayout, useSociety } from './society';

const REFRESH_SECONDS = 10;
const dial = (phone: string) => `tel:${phone.replace(/[^+\d]/g, '')}`;
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '');

export function GuardDeskPage() {
  const { worksGate } = useSociety();
  return <SocietyLayout allowed={worksGate}><GuardDesk /></SocietyLayout>;
}

function GuardDesk() {
  const { base, path } = useSociety();
  const desk = useLoad<GuardDesk>(`${base}/gate/desk`);
  const parking = useLoad<ParkingOverview>(`${base}/parking`);
  const [adding, setAdding] = useState(false);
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

  return (
    <>
      <header>
        <div>
          <h1>Guard desk</h1>
          <p className="muted" aria-live="polite">
            {desk.error ? 'No connection. Trying again…' : updated ? `Updates by itself every ${REFRESH_SECONDS} seconds. Last update ${updated.toLocaleTimeString('en-IN')}.` : 'Loading…'}
          </p>
        </div>
        <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Visitor at the gate'}</button>
      </header>
      <ErrorNote error={error} />
      {adding && <WalkInForm onDone={() => { setAdding(false); desk.reload(); }} />}

      <div className="columns">
        <CodeCheckIn onDone={desk.reload} />
        <VehicleCheck />
      </div>

      <section className="card" aria-label="Waiting at the gate">
        <h2>Waiting for an answer {!!d?.waiting.length && <Badge value={`${d.waiting.length}`} />}</h2>
        {d?.waiting.length === 0 && <p className="muted">Nobody is waiting.</p>}
        <ul className="activity">
          {d?.waiting.map((v) => (
            <li key={v.id}>
              <span>
                <strong>{v.name}</strong>
                <small>{VISITOR_KINDS[v.kind]} for {v.tower_name} {v.flat_number}{v.vehicle_number ? ` · ${v.vehicle_number}` : ''} · waiting {v.waiting_minutes} min</small>
                {v.unanswered && (
                  <small className="overdue">
                    No answer yet. Call the flat{v.flat_phones?.length ? ': ' : '.'}
                    {v.flat_phones?.map((p) => <a key={p.phone} href={dial(p.phone)} style={{ marginRight: '.75rem' }}><Phone size={13} aria-hidden="true" /> {p.name} {p.phone}</a>)}
                  </small>
                )}
              </span>
            </li>
          ))}
        </ul>
        <p className="muted">Nobody is let in until the flat allows them.</p>
      </section>

      <section className="card" aria-label="Allowed in">
        <h2>Allowed, let them in {!!d?.approved.length && <Badge value={`${d.approved.length}`} />}</h2>
        {d?.approved.length === 0 && <p className="muted">Nobody is waiting to go in.</p>}
        <ul className="activity">
          {d?.approved.map((v) => (
            <li key={v.id}>
              <span><strong>{v.name}</strong><small>{v.tower_name} {v.flat_number}{v.vehicle_number ? ` · ${v.vehicle_number}` : ''}</small></span>
              <button className="primary" onClick={() => void post(`${v.id}/enter`)}>Let in</button>
            </li>
          ))}
        </ul>
        {!!d?.denied.length && (
          <>
            <h3>Turned down in the last 2 hours</h3>
            <ul className="activity">
              {d.denied.map((v) => <li key={v.id}><span><strong>{v.name}</strong><small>{v.tower_name} {v.flat_number} said no</small></span><Badge value="denied" /></li>)}
            </ul>
          </>
        )}
      </section>

      <section className="card" aria-label="Expected today">
        <h2>Expected today {!!d?.expected_today.length && <Badge value={`${d.expected_today.length}`} />}</h2>
        {d?.expected_today.length === 0 && <p className="muted">No announced visitors today.</p>}
        <ul className="activity">
          {d?.expected_today.map((v) => (
            <li key={v.id}><span><strong>{v.name}</strong><small>{VISITOR_KINDS[v.kind]} for {v.tower_name} {v.flat_number}{v.vehicle_number ? ` · ${v.vehicle_number}` : ''}</small></span><small>Check in with their code</small></li>
          ))}
        </ul>
      </section>

      <section className="card" aria-label="Inside now">
        <h2>Inside now {!!d?.inside.length && <Badge value={`${d.inside.length}`} />}</h2>
        {d?.inside.length === 0 && <p className="muted">No visitors inside.</p>}
        <ul className="activity">
          {d?.inside.map((v) => (
            <li key={v.id}>
              <span><strong>{v.name}</strong><small>{v.tower_name} {v.flat_number} · in at {time(v.entered_at)}{v.vehicle_number ? ` · ${v.vehicle_number}` : ''}</small></span>
              <span className="actions">
                {!!parking.data?.visitorSlots.length && (
                  <Select aria-label={`Parking for ${v.name}`} value={v.slot_id ?? ''} onChange={(e) => void act(() => api(`${base}/visitors/${v.id}/slot`, 'POST', e.target.value ? { slotId: e.target.value } : {}))}>
                    <option value="">No parking</option>
                    {freeSlots(v).map((s) => <option key={s.id} value={s.id}>{s.number}</option>)}
                  </Select>
                )}
                <button onClick={() => void post(`${v.id}/exit`)}>Mark left</button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <p className="muted">
        Also: <Link to={`${path}/emergency-contacts`}>Emergency contacts</Link> · <Link to={`${path}/blacklist`}>Blacklist</Link> · <Link to={`${path}/directory`}>Directory</Link> · <Link to={`${path}/lost-found`}>Lost and found</Link> · <Link to={`${path}/gate`}>Full visitor log</Link>
      </p>
    </>
  );
}
