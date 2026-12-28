import { useState } from 'react';
import { api } from '../api';
import { VISITOR_KINDS, type FlatDetail, type ParkingOverview, type Visitor } from '../types';
import { Badge, ErrorNote, Field, Form, formatDate, formatDateTime, Select, Table, useLoad, usePaged } from '../ui';
import { SocietyLayout, useSociety } from './society';

const today = () => new Date().toLocaleDateString('en-CA');
/** Called like a function, not used as <Kinds />: Select only sees <option>s that are its direct children. */
export const Kinds = () => <>{Object.entries(VISITOR_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</>;

export function GatePage() {
  const { seesGate } = useSociety();
  return <SocietyLayout allowed={seesGate}><Gate /></SocietyLayout>;
}

function Gate() {
  const { base, worksGate } = useSociety();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const list = usePaged<Visitor>(`${base}/visitors?${new URLSearchParams({ ...(status && { status }), ...(search && { search }) })}`);
  const parking = useLoad<ParkingOverview>(worksGate ? `${base}/parking` : '');
  const [error, setError] = useState<unknown>(null);
  const [adding, setAdding] = useState(false);

  const act = async (path: string) => {
    try { await api(`${base}/visitors/${path}`, 'POST'); setError(null); list.reload(); } catch (e) { setError(e); }
  };

  return (
    <>
      <header>
        <div><h1>Gate</h1><p className="muted">Who is expected, who is waiting at the gate, who is inside.</p></div>
        {worksGate && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Visitor at the gate'}</button>}
      </header>
      <ErrorNote error={error} />
      {worksGate && <CodeCheckIn onDone={list.reload} />}
      {worksGate && <VehicleCheck />}
      {adding && <WalkInForm onDone={() => { setAdding(false); list.reload(); }} />}
      <div className="filters">
        <input aria-label="Search" placeholder="Name, phone, vehicle or flat" value={search} onChange={(e) => { setSearch(e.target.value); list.setOffset(0); }} />
        <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); list.setOffset(0); }}>
          <option value="">All visitors</option>
          <option value="expected">Expected</option>
          <option value="waiting">Waiting at the gate</option>
          <option value="approved">Approved</option>
          <option value="inside">Inside</option>
          <option value="left">Left</option>
          <option value="denied">Denied</option>
        </Select>
      </div>
      <Table list={list} empty="No visitors." columns={[
        ['Visitor', (v) => <span><strong>{v.name}</strong><small>{VISITOR_KINDS[v.kind]}{v.vehicle_number ? ` · ${v.vehicle_number}` : ''}{v.slot_number ? ` · slot ${v.slot_number}` : ''}</small></span>],
        ['Flat', (v) => <span>{v.tower_name} {v.flat_number}</span>],
        ['Status', (v) => <span><Badge value={v.status} />{v.expected_on && v.status === 'expected' && <small>{formatDate(v.expected_on)}</small>}</span>],
        ['In / out', (v) => <span>{v.entered_at ? formatDateTime(v.entered_at) : '—'}<small>{v.left_at ? formatDateTime(v.left_at) : v.expected_out_at ? `Due out ${formatDateTime(v.expected_out_at)}` : ''}</small></span>],
        ...(worksGate ? [['', (v: Visitor) => (
          <span>
            {v.status === 'approved' && <button onClick={() => void act(`${v.id}/enter`)}>Let in</button>}
            {v.status === 'inside' && (
              <Select aria-label={`Parking for ${v.name}`} value={v.slot_id ?? ''} onChange={async (e) => {
                try { await api(`${base}/visitors/${v.id}/slot`, 'POST', e.target.value ? { slotId: e.target.value } : {}); setError(null); list.reload(); parking.reload(); } catch (x) { setError(x); }
              }}>
                <option value="">No parking</option>
                {(parking.data?.visitorSlots ?? []).filter((s) => !s.visitor_id || s.id === v.slot_id).map((s) => <option key={s.id} value={s.id}>{s.number}</option>)}
              </Select>
            )}
            {v.status === 'inside' && <button onClick={() => void act(`${v.id}/exit`)}>Mark left</button>}
          </span>
        )] as [string, (v: Visitor) => React.ReactNode]] : []),
      ]} />
    </>
  );
}

export function MyVisitorsPage() {
  const { mayHaveFlat } = useSociety();
  return <SocietyLayout allowed={mayHaveFlat}><MyVisitors /></SocietyLayout>;
}

function MyVisitors() {
  const { base } = useSociety();
  const list = usePaged<Visitor>(`${base}/my-visitors`);
  const flats = useLoad<FlatDetail[]>(`${base}/my-flats`);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const act = async (path: string, body?: object) => {
    try { await api(`${base}/my-visitors/${path}`, 'POST', body); setError(null); list.reload(); } catch (e) { setError(e); }
  };
  return (
    <>
      <header>
        <div><h1>My visitors</h1><p className="muted">Announce a visitor and give them the code, or answer someone waiting at the gate.</p></div>
        {!!flats.data?.length && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Expect a visitor'}</button>}
      </header>
      <ErrorNote error={error ?? flats.error} />
      {adding && (
        <div className="card narrow">
          <Form button="Create code" submit={async (d) => {
            await api(`${base}/my-visitors`, 'POST', {
              flatId: d.flatId, name: d.name, kind: d.kind, expectedOn: d.expectedOn, expectedOutAt: d.outTime ? new Date(`${d.expectedOn}T${d.outTime}`).toISOString() : undefined,
              phone: d.phone || undefined, vehicleNumber: d.vehicleNumber || undefined, purpose: d.purpose || undefined,
            });
            setAdding(false); list.reload();
          }}>
            <Field label="Flat"><Select name="flatId">{(flats.data ?? []).map((f) => <option key={f.id} value={f.id}>{f.tower} {f.number}</option>)}</Select></Field>
            <Field label="Name"><input name="name" required maxLength={120} /></Field>
            <Field label="Kind"><Select name="kind">{Kinds()}</Select></Field>
            <Field label="Date"><input name="expectedOn" type="date" required min={today()} defaultValue={today()} /></Field>
            <Field label="Tentative out time (optional)"><input name="outTime" type="time" /></Field>
            <Field label="Phone (optional)"><input name="phone" maxLength={30} /></Field>
            <Field label="Vehicle number (optional)"><input name="vehicleNumber" maxLength={20} /></Field>
          </Form>
        </div>
      )}
      <Table list={list} empty="No visitors yet." columns={[
        ['Visitor', (v) => <span><strong>{v.name}</strong><small>{VISITOR_KINDS[v.kind]} · {v.tower_name} {v.flat_number}</small></span>],
        ['Status', (v) => <span><Badge value={v.status} />{v.expected_on && <small>{formatDate(v.expected_on)}</small>}</span>],
        ['Code', (v) => <strong>{v.code ?? '—'}</strong>],
        ['', (v) => (
          <span>
            {v.status === 'waiting' && <><button onClick={() => void act(`${v.id}/decision`, { approve: true })}>Allow</button><button onClick={() => void act(`${v.id}/decision`, { approve: false })}>Deny</button></>}
            {(v.status === 'expected' || v.status === 'waiting' || v.status === 'approved') && <button onClick={() => void act(`${v.id}/cancel`)}>Cancel</button>}
          </span>
        ),
        ],
      ]} />
    </>
  );
}

interface VehicleHit {
  number: string;
  resident: { number: string; kind: string; flat_number: string; tower: string; slot_number: string | null }[];
  expected: { id: string; name: string; status: string; flat_number: string; tower: string }[];
  blacklisted: { name: string; reason: string }[];
}

export function VehicleCheck() {
  const { base } = useSociety();
  const [hit, setHit] = useState<VehicleHit | null>(null);
  return (
    <div className="card narrow">
      <Form button="Check vehicle" submit={async (d) => { setHit(await api<VehicleHit>(`${base}/gate/vehicle?number=${encodeURIComponent(d.number)}`)); }}>
        <Field label="Vehicle number"><input name="number" required minLength={3} maxLength={20} placeholder="MH12 AB 1234" /></Field>
      </Form>
      {hit && (
        <div role="status">
          {hit.blacklisted.map((b, i) => <p key={i} className="overdue">Blacklisted: {b.name}. {b.reason}</p>)}
          {hit.resident.map((r, i) => <p key={i}>Resident vehicle: {r.tower} {r.flat_number}{r.slot_number ? `, slot ${r.slot_number}` : ''}</p>)}
          {hit.expected.map((x) => <p key={x.id}>Visitor {x.name} for {x.tower} {x.flat_number} ({x.status})</p>)}
          {!hit.blacklisted.length && !hit.resident.length && !hit.expected.length && <p className="muted">Not known. Treat as a walk-in.</p>}
        </div>
      )}
    </div>
  );
}

/** The guard types the 6 digit code a visitor was given. */
export function CodeCheckIn({ onDone }: { onDone: () => void }) {
  const { base } = useSociety();
  const [checked, setChecked] = useState('');
  return (
    <div className="card narrow">
      <Form button="Check in" submit={async (d, form) => {
        const r = await api<{ name: string }>(`${base}/visitors/check-in`, 'POST', { code: d.code });
        setChecked(`${r.name} is inside.`); form.reset(); onDone();
      }}>
        <Field label="Visitor's 6 digit code"><input name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} required autoComplete="off" /></Field>
      </Form>
      {checked && <p className="muted" role="status">{checked}</p>}
    </div>
  );
}

/** Someone at the gate with no announcement: the flat is asked to allow or deny. */
export function WalkInForm({ onDone }: { onDone: () => void }) {
  const { base } = useSociety();
  const flats = useLoad<{ id: string; number: string; tower: string }[]>(`${base}/gate/flats`);
  return (
    <div className="card narrow">
      <ErrorNote error={flats.error} />
      <Form button="Ask the flat" submit={async (d) => {
        await api(`${base}/visitors`, 'POST', {
          flatId: d.flatId, name: d.name, kind: d.kind, phone: d.phone || undefined,
          vehicleNumber: d.vehicleNumber || undefined, purpose: d.purpose || undefined,
          expectedOutAt: d.outTime ? new Date(`${today()}T${d.outTime}`).toISOString() : undefined,
        });
        onDone();
      }}>
        <Field label="Flat"><Select name="flatId" required><option value="">Choose…</option>{(flats.data ?? []).map((f) => <option key={f.id} value={f.id}>{f.tower} {f.number}</option>)}</Select></Field>
        <Field label="Name"><input name="name" required maxLength={120} /></Field>
        <Field label="Kind"><Select name="kind">{Kinds()}</Select></Field>
        <Field label="Phone (optional)"><input name="phone" maxLength={30} /></Field>
        <Field label="Vehicle number (optional)"><input name="vehicleNumber" maxLength={20} /></Field>
        <Field label="Tentative out time (optional)"><input name="outTime" type="time" /></Field>
        <Field label="Purpose (optional)"><input name="purpose" maxLength={200} /></Field>
      </Form>
    </div>
  );
}
