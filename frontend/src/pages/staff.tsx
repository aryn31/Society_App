import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api';
import type { StaffMember, Vendor, VendorDetail } from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, Form, formatDate, formatDateTime, formatMoney, Select, useLoad } from '../ui';
import { SocietyLayout, useSociety } from './society';

const today = () => new Date().toLocaleDateString('en-CA');

export function StaffPage() {
  const { seesStaff } = useSociety();
  return <SocietyLayout allowed={seesStaff}><Staff /></SocietyLayout>;
}

function Staff() {
  const { base, managesStaff } = useSociety();
  const [tab, setTab] = useState<'staff' | 'attendance' | 'vendors'>('staff');
  return (
    <>
      <header><div><h1>Staff & vendors</h1><p className="muted">Your own staff, their attendance, and the vendors you pay.</p></div></header>
      <div className="filters">
        <Select aria-label="View" value={tab} onChange={(e) => setTab(e.target.value as typeof tab)}>
          <option value="staff">Staff</option>
          <option value="attendance">Attendance</option>
          <option value="vendors">Vendors</option>
        </Select>
      </div>
      {tab === 'staff' && <StaffList base={base} manage={managesStaff} />}
      {tab === 'attendance' && <Attendance base={base} manage={managesStaff} />}
      {tab === 'vendors' && <Vendors base={base} manage={managesStaff} />}
    </>
  );
}

function StaffList({ base, manage }: { base: string; manage: boolean }) {
  const list = useLoad<StaffMember[]>(`${base}/staff`);
  const [adding, setAdding] = useState(false);
  return (
    <>
      {manage && <div className="action-gap"><button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add staff'}</button></div>}
      {adding && (
        <div className="card narrow">
          <Form button="Add staff" submit={async (d) => {
            await api(`${base}/staff`, 'POST', {
              name: d.name, jobTitle: d.jobTitle, phone: d.phone || undefined,
              dutyStart: d.dutyStart || undefined, dutyEnd: d.dutyEnd || undefined, dutyDays: d.dutyDays || undefined,
            });
            setAdding(false); list.reload();
          }}>
            <Field label="Name"><input name="name" required maxLength={120} /></Field>
            <Field label="Role (plumber, sweeper…)"><input name="jobTitle" required maxLength={80} /></Field>
            <Field label="Phone (optional)"><input name="phone" type="tel" maxLength={20} /></Field>
            <Field label="Duty from (optional)"><input name="dutyStart" type="time" /></Field>
            <Field label="Duty until (optional)"><input name="dutyEnd" type="time" /></Field>
            <Field label="Duty days (optional)"><input name="dutyDays" maxLength={60} placeholder="Mon-Sat" /></Field>
          </Form>
        </div>
      )}
      <div className="card">
        <ErrorNote error={list.error} />
        {list.data?.length === 0 && <p className="muted">No staff yet.</p>}
        {list.data && list.data.length > 0 && (
          <div className="scroll"><table>
            <thead><tr><th>Name</th><th>Role</th><th>Duty</th><th>Phone</th><th /></tr></thead>
            <tbody>{list.data.map((s) => (
              <tr key={s.id}>
                <td><strong>{s.name}</strong>{!s.active && <Badge value="retired" />}</td>
                <td>{s.job_title}</td>
                <td>{s.duty_start ? `${s.duty_start}–${s.duty_end}` : '—'}<small>{s.duty_days}</small></td>
                <td>{s.phone ? <a href={`tel:${s.phone}`}>{s.phone}</a> : '—'}</td>
                <td>{manage && <ConfirmButton label={s.active ? 'Deactivate' : 'Reactivate'} confirm="Confirm" run={async () => {
                  await api(`${base}/staff/${s.id}/active`, 'POST', { active: !s.active }); list.reload();
                }} />}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}

function Attendance({ base, manage }: { base: string; manage: boolean }) {
  const [date, setDate] = useState(today());
  const day = useLoad<{ id: string; name: string; job_title: string; status: string | null }[]>(`${base}/attendance?date=${date}`);
  const month = useLoad<{ id: string; name: string; present: number; absent: number; leave: number }[]>(`${base}/attendance/summary?month=${date.slice(0, 7)}`);
  const [error, setError] = useState<unknown>(null);
  const mark = async (staffId: string, status: string) => {
    try {
      await api(`${base}/attendance`, 'POST', { date, staffId, status });
      day.reload(); month.reload(); setError(null);
    } catch (e) { setError(e); }
  };
  return (
    <>
      <div className="filters"><input type="date" aria-label="Date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
      <ErrorNote error={error} />
      <div className="card">
        <h2>Marked for {formatDate(date)}</h2>
        {day.data?.length === 0 && <p className="muted">No active staff.</p>}
        {day.data && day.data.length > 0 && (
          <div className="scroll"><table>
            <thead><tr><th>Name</th><th>Role</th><th>Status</th>{manage && <th />}</tr></thead>
            <tbody>{day.data.map((s) => (
              <tr key={s.id}>
                <td><strong>{s.name}</strong></td><td>{s.job_title}</td>
                <td>{s.status ? <Badge value={s.status} /> : <span className="muted">Not marked</span>}</td>
                {manage && <td>{(['present', 'absent', 'leave'] as const).map((st) => <button key={st} disabled={s.status === st} onClick={() => void mark(s.id, st)}>{st}</button>)}</td>}
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
      <div className="card">
        <h2>This month ({date.slice(0, 7)})</h2>
        {month.data && (
          <div className="scroll"><table>
            <thead><tr><th>Name</th><th>Present</th><th>Absent</th><th>Leave</th></tr></thead>
            <tbody>{month.data.map((s) => <tr key={s.id}><td>{s.name}</td><td>{s.present}</td><td>{s.absent}</td><td>{s.leave}</td></tr>)}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}

function Vendors({ base, manage }: { base: string; manage: boolean }) {
  const { path } = useSociety();
  const list = useLoad<Vendor[]>(`${base}/vendors`);
  const [adding, setAdding] = useState(false);
  return (
    <>
      {manage && <div className="action-gap"><button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add vendor'}</button></div>}
      {adding && (
        <div className="card narrow">
          <Form button="Add vendor" submit={async (d) => {
            await api(`${base}/vendors`, 'POST', { name: d.name, service: d.service, phone: d.phone || undefined });
            setAdding(false); list.reload();
          }}>
            <Field label="Name"><input name="name" required maxLength={120} /></Field>
            <Field label="Service they provide"><input name="service" required maxLength={80} /></Field>
            <Field label="Phone (optional)"><input name="phone" type="tel" maxLength={20} /></Field>
          </Form>
        </div>
      )}
      <div className="card">
        <ErrorNote error={list.error} />
        {list.data?.length === 0 && <p className="muted">No vendors yet.</p>}
        {list.data && list.data.length > 0 && (
          <div className="scroll"><table>
            <thead><tr><th>Vendor</th><th>Service</th><th>Contract ends</th><th>Jobs done</th><th>Owed</th><th /></tr></thead>
            <tbody>{list.data.map((v) => (
              <tr key={v.id}>
                <td><strong><Link to={`${path}/vendors/${v.id}`}>{v.name}</Link></strong>{!v.active && <Badge value="retired" />}</td>
                <td>{v.service}</td>
                <td>{v.contract_ends ? formatDate(v.contract_ends) : '—'}</td>
                <td>{v.jobs_done}</td>
                <td>{v.due_paise ? formatMoney(v.due_paise) : '—'}</td>
                <td>{manage && <ConfirmButton label={v.active ? 'Deactivate' : 'Reactivate'} confirm="Confirm" run={async () => {
                  await api(`${base}/vendors/${v.id}/active`, 'POST', { active: !v.active }); list.reload();
                }} />}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}

export function VendorPage() {
  const { seesStaff } = useSociety();
  return <SocietyLayout allowed={seesStaff}><VendorDetailView /></SocietyLayout>;
}

function VendorDetailView() {
  const { vendorId } = useParams();
  const { base, path, managesStaff } = useSociety();
  const v = useLoad<VendorDetail>(`${base}/vendors/${vendorId}`);
  const [adding, setAdding] = useState(false);
  if (!v.data) return <><ErrorNote error={v.error} />{!v.error && <p className="muted">Loading…</p>}</>;
  return (
    <>
      <header>
        <div><h1>{v.data.name}</h1><p className="muted">{v.data.service}{v.data.phone && ` · ${v.data.phone}`} · <Link to={`${path}/staff`}>All vendors</Link></p></div>
        {managesStaff && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add contract'}</button>}
      </header>
      {v.data.duePaise > 0 && <div className="note warning">{formatMoney(v.data.duePaise)} is owed to this vendor. Pay it from Accounts.</div>}
      {adding && (
        <div className="card narrow">
          <Form button="Add contract" submit={async (d) => {
            await api(`${base}/vendors/${vendorId}/contracts`, 'POST', {
              title: d.title, startsOn: d.startsOn, endsOn: d.endsOn, amountPaise: d.amount ? Math.round(Number(d.amount) * 100) : undefined,
            });
            setAdding(false); v.reload();
          }}>
            <Field label="Title"><input name="title" required maxLength={160} placeholder="Annual maintenance" /></Field>
            <Field label="Starts"><input name="startsOn" type="date" required defaultValue={today()} /></Field>
            <Field label="Ends (a reminder goes out 30 days before)"><input name="endsOn" type="date" required /></Field>
            <Field label="Value in rupees (optional)"><input name="amount" type="number" min={0} step="0.01" /></Field>
          </Form>
        </div>
      )}
      <div className="card">
        <h2>Contracts</h2>
        {v.data.contracts.length === 0 && <p className="muted">No contracts.</p>}
        {v.data.contracts.length > 0 && (
          <div className="scroll"><table>
            <thead><tr><th>Contract</th><th>Period</th><th>Value</th><th /></tr></thead>
            <tbody>{v.data.contracts.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.title}</strong></td>
                <td>{formatDate(c.starts_on)} – {formatDate(c.ends_on)}{c.ends_on < today() && <small className="overdue">Expired</small>}</td>
                <td>{c.amount_paise != null ? formatMoney(c.amount_paise) : '—'}</td>
                <td>{managesStaff && <ConfirmButton label="Remove" confirm="Confirm remove" run={async () => { await api(`${base}/contracts/${c.id}`, 'DELETE'); v.reload(); }} />}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
      <div className="card">
        <h2>Service history</h2>
        {v.data.history.length === 0 && <p className="muted">No completed jobs yet.</p>}
        {v.data.history.length > 0 && (
          <div className="scroll"><table>
            <thead><tr><th>Job</th><th>Completed</th><th>Cost</th></tr></thead>
            <tbody>{v.data.history.map((h) => (
              <tr key={h.id}><td>{h.title}</td><td>{formatDateTime(h.completed_at)}</td><td>{h.cost_paise != null ? formatMoney(h.cost_paise) : '—'}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}
