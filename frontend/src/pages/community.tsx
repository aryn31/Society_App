import { useState } from 'react';
import { api } from '../api';
import { BLACKLIST_NAMES, type BlacklistEntry, type Booking } from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, Form, formatDate, formatDateTime, Select, Table, useLoad, usePaged } from '../ui';
import { SocietyLayout, useSociety } from './society';

const today = () => new Date().toLocaleDateString('en-CA');
const slotText = (b: { event_date: string; start_time: string; end_time: string }) =>
  `${formatDate(b.event_date)}, ${b.start_time}–${b.end_time}`;

// --- Clubhouse booking -------------------------------------------------------------

export function ClubhousePage() {
  return <SocietyLayout><Clubhouse /></SocietyLayout>;
}

function Clubhouse() {
  const { base, managesBookings } = useSociety();
  const mine = usePaged<Booking>(`${base}/my-bookings`);
  const all = usePaged<Booking>(`${base}/bookings`);
  const calendar = useLoad<Pick<Booking, 'event_date' | 'start_time' | 'end_time' | 'status'>[]>(`${base}/clubhouse/calendar`);
  const [notice, setNotice] = useState('');
  const refresh = () => { mine.reload(); calendar.reload(); if (managesBookings) all.reload(); };

  const cancel = (b: Booking) => (b.status === 'pending' || b.status === 'approved') && (
    <ConfirmButton label="Cancel" confirm="Confirm cancel" run={async () => {
      await api(`${base}/bookings/${b.id}`, 'DELETE');
      refresh();
    }} />
  );

  return (
    <>
      <header><div><h1>Clubhouse booking</h1><p className="muted">Book the clubhouse for a function or event. The committee approves each request.</p></div></header>
      {notice && <div className="note success">{notice}</div>}
      <div className="columns">
        <section className="card">
          <h2>Request the clubhouse</h2>
          <Form button="Send request" submit={async (d, form) => {
            setNotice('');
            await api(`${base}/bookings`, 'POST', {
              title: d.title, date: d.date, start: d.start, end: d.end,
              guests: d.guests ? Number(d.guests) : undefined, note: d.note || undefined,
            });
            form.reset();
            setNotice('Request sent. You will see the decision under My bookings.');
            refresh();
          }}>
            <Field label="Function or event"><input name="title" required maxLength={120} placeholder="Birthday party" /></Field>
            <Field label="Date"><input name="date" type="date" required min={today()} /></Field>
            <Field label="From"><input name="start" type="time" required /></Field>
            <Field label="Until"><input name="end" type="time" required /></Field>
            <Field label="Expected guests (optional)"><input name="guests" type="number" min={0} max={5000} /></Field>
            <Field label="Note (optional)"><textarea name="note" rows={2} maxLength={500} /></Field>
          </Form>
        </section>
        <section className="card">
          <h2>Upcoming bookings</h2>
          <ErrorNote error={calendar.error} />
          {calendar.data?.length === 0 && <p className="muted">The clubhouse is free for now.</p>}
          <ul className="activity">
            {calendar.data?.map((c, i) => (
              <li key={i}><span>{slotText(c)}</span><Badge value={c.status} /></li>
            ))}
          </ul>
        </section>
      </div>

      <h2>My bookings</h2>
      <Table list={mine} empty="You have not booked the clubhouse." columns={[
        ['Event', (b) => b.title],
        ['When', slotText],
        ['Status', (b) => <Badge value={b.status} />],
        ['', cancel],
      ]} />

      {managesBookings && (
        <>
          <h2>All requests</h2>
          <Table list={all} empty="No requests yet." columns={[
            ['Event', (b) => <span><strong>{b.title}</strong><small>{b.booked_by}{b.guests ? ` · ${b.guests} guests` : ''}</small></span>],
            ['When', slotText],
            ['Status', (b) => <Badge value={b.status} />],
            ['', (b) => b.status === 'pending' ? (
              <span className="actions">
                <ConfirmButton label="Approve" confirm="Confirm approve" run={async () => {
                  await api(`${base}/bookings/${b.id}/decision`, 'POST', { decision: 'approved' });
                  refresh();
                }} />
                <ConfirmButton label="Reject" confirm="Confirm reject" run={async () => {
                  await api(`${base}/bookings/${b.id}/decision`, 'POST', { decision: 'rejected' });
                  refresh();
                }} />
              </span>
            ) : cancel(b)],
          ]} />
        </>
      )}
    </>
  );
}

// --- Blacklist ---------------------------------------------------------------------

export function BlacklistPage() {
  const { seesBlacklist } = useSociety();
  return <SocietyLayout allowed={seesBlacklist}><Blacklist /></SocietyLayout>;
}

function Blacklist() {
  const { base, managesBlacklist } = useSociety();
  const [show, setShow] = useState('active');
  const [kind, setKind] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const query = new URLSearchParams({ show, ...(kind && { kind }), ...(search && { search }) }).toString();
  const list = usePaged<BlacklistEntry>(`${base}/blacklist?${query}`);
  return (
    <>
      <header>
        <div><h1>Blacklist</h1><p className="muted">People who are not allowed in: residents, visitors, vendors and others.</p></div>
        {managesBlacklist && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add to blacklist'}</button>}
      </header>
      {adding && (
        <div className="card narrow">
          <Form button="Add to blacklist" submit={async (d) => {
            await api(`${base}/blacklist`, 'POST', {
              kind: d.kind, name: d.name, reason: d.reason,
              phone: d.phone || undefined, flat: d.flat || undefined, vehicleNumber: d.vehicleNumber || undefined,
            });
            setAdding(false);
            list.reload();
          }}>
            <Field label="Who">
              <Select name="kind">
                {Object.entries(BLACKLIST_NAMES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Name"><input name="name" required maxLength={120} /></Field>
            <Field label="Phone (optional)"><input name="phone" type="tel" maxLength={20} /></Field>
            <Field label="Flat, if a resident or visitor (optional)"><input name="flat" maxLength={40} placeholder="A-101" /></Field>
            <Field label="Vehicle number (optional)"><input name="vehicleNumber" maxLength={20} /></Field>
            <Field label="Reason"><textarea name="reason" required rows={2} maxLength={500} /></Field>
          </Form>
        </div>
      )}
      <div className="filters">
        <input aria-label="Search" placeholder="Search name, phone, flat or vehicle" value={search}
          onChange={(e) => { setSearch(e.target.value); list.setOffset(0); }} />
        <Select aria-label="Who" value={kind} onChange={(e) => { setKind(e.target.value); list.setOffset(0); }}>
          <option value="">Everyone</option>
          {Object.entries(BLACKLIST_NAMES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <Select aria-label="Show" value={show} onChange={(e) => { setShow(e.target.value); list.setOffset(0); }}>
          <option value="active">Currently blacklisted</option>
          <option value="lifted">Removed</option>
          <option value="all">All</option>
        </Select>
      </div>
      <Table list={list} empty="Nobody is on the list." columns={[
        ['Name', (e) => <span><strong>{e.name}</strong><small>{[e.phone, e.flat_label, e.vehicle_number].filter(Boolean).join(' · ')}</small></span>],
        ['Who', (e) => <span className="chip">{BLACKLIST_NAMES[e.kind]}</span>],
        ['Reason', (e) => <span style={{ whiteSpace: 'normal' }}>{e.reason}</span>],
        ['Added', (e) => <span>{formatDateTime(e.created_at)}<small>{e.added_by}</small></span>],
        ['Status', (e) => <Badge value={e.lifted_at ? 'lifted' : 'blacklisted'} />],
        ...(managesBlacklist ? [['', (e: BlacklistEntry) => !e.lifted_at && (
          <ConfirmButton label="Remove" confirm="Confirm remove" run={async () => {
            await api(`${base}/blacklist/${e.id}/lift`, 'POST', {});
            list.reload();
          }} />
        )] as [string, (e: BlacklistEntry) => React.ReactNode]] : []),
      ]} />
    </>
  );
}
