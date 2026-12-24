import { useState } from 'react';
import { api } from '../api';
import type { Poll, SocietyEvent } from '../types';
import { CalendarDays, Vote } from 'lucide-react';
import { Badge, ConfirmButton, Empty, ErrorNote, Field, Form, formatDateTime, Select, toast, usePaged } from '../ui';
import { SocietyLayout, useSociety } from './society';

export function EventsPage() {
  return <SocietyLayout><Events /></SocietyLayout>;
}

function Events() {
  const { base, managesEvents } = useSociety();
  const [when, setWhen] = useState<'upcoming' | 'past'>('upcoming');
  const list = usePaged<SocietyEvent>(`${base}/events?when=${when}`);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [people, setPeople] = useState<{ id: string; rows: { name: string; guests: number }[] } | null>(null);
  const run = async (fn: () => Promise<unknown>) => { try { await fn(); setError(null); list.reload(); } catch (e) { setError(e); } };

  return (
    <>
      <header>
        <div><h1>Events</h1><p className="muted">Festivals, meetings and get-togethers in the society.</p></div>
        {managesEvents && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'New event'}</button>}
      </header>
      <ErrorNote error={error ?? list.error} />
      {adding && (
        <div className="card narrow">
          <Form button="Create event" submit={async (d) => {
            await api(`${base}/events`, 'POST', {
              title: d.title, description: d.description || undefined, location: d.location || undefined,
              startsAt: new Date(d.startsAt!).toISOString(), endsAt: d.endsAt ? new Date(d.endsAt).toISOString() : undefined,
              capacity: d.capacity ? Number(d.capacity) : undefined,
            });
            setAdding(false); list.reload();
          }}>
            <Field label="Title"><input name="title" required maxLength={160} /></Field>
            <Field label="Starts"><input name="startsAt" type="datetime-local" required /></Field>
            <Field label="Ends (optional)"><input name="endsAt" type="datetime-local" /></Field>
            <Field label="Place (optional)"><input name="location" maxLength={160} /></Field>
            <Field label="Most people, guests included (optional)"><input name="capacity" type="number" min={1} /></Field>
            <Field label="Details (optional)"><textarea name="description" rows={3} maxLength={2000} /></Field>
          </Form>
        </div>
      )}
      <div className="filters">
        <Select aria-label="When" value={when} onChange={(e) => { setWhen(e.target.value as 'upcoming' | 'past'); list.setOffset(0); }}>
          <option value="upcoming">Upcoming</option>
          <option value="past">Past</option>
        </Select>
      </div>
      {list.rows && list.rows.length === 0 && (
        <div className="card">
          <Empty icon={CalendarDays} emoji="🎉" title={when === 'upcoming' ? 'No events coming up' : 'No past events'} hint={managesEvents && when === 'upcoming' ? 'Plan the first get-together, a festival or a meeting, and everyone is told.' : 'When the committee plans something, it will show here.'}>
            {managesEvents && when === 'upcoming' && <button className="primary" onClick={() => setAdding(true)}>Plan an event</button>}
          </Empty>
        </div>
      )}
      {(list.rows ?? []).map((e) => {
        const going = e.my_guests !== null;
        const full = !!e.capacity && e.seats_taken >= e.capacity && !going;
        const start = new Date(e.starts_at);
        const pct = e.capacity ? Math.min(100, Math.round((e.seats_taken / e.capacity) * 100)) : 0;
        return (
          <div className={`card event${e.cancelled_at ? ' cancelled' : ''}`} key={e.id}>
            <div className="date-badge" aria-hidden="true">
              <span>{start.toLocaleDateString('en-IN', { month: 'short' })}</span>
              <strong>{start.getDate()}</strong>
              <small>{start.toLocaleDateString('en-IN', { weekday: 'short' })}</small>
            </div>
            <div className="event-body">
              <h2>{e.title} {e.cancelled_at && <Badge value="cancelled" />} {going && !e.cancelled_at && <span className="tag found">You are going</span>}</h2>
              <p className="muted">{formatDateTime(e.starts_at)}{e.ends_at ? ` to ${formatDateTime(e.ends_at)}` : ''}{e.location ? ` · ${e.location}` : ''}</p>
              {e.description && <p>{e.description}</p>}
              {e.capacity ? (
                <div className="meter-row">
                  <div className={`meter${pct >= 100 ? ' full' : ''}`} role="img" aria-label={`${e.seats_taken} of ${e.capacity} places taken`}><i style={{ width: `${pct}%` }} /></div>
                  <small>{e.seats_taken} of {e.capacity} places taken{going && e.my_guests ? ` · yours includes ${e.my_guests} guest${e.my_guests > 1 ? 's' : ''}` : ''}</small>
                </div>
              ) : <small>{e.seats_taken} going</small>}
              {when === 'upcoming' && !e.cancelled_at && (
                <form className="inline rsvp" onSubmit={(ev) => {
                  ev.preventDefault();
                  const guests = Number(new FormData(ev.currentTarget).get('guests') || 0);
                  void run(() => api(`${base}/events/${e.id}/rsvp`, 'PUT', { guests }).then(() => toast(going ? 'RSVP updated' : "You're going")));
                }}>
                  <label>Guests <input name="guests" type="number" min={0} max={10} defaultValue={e.my_guests ?? 0} style={{ width: '4.5rem' }} /></label>
                  <button className={going ? undefined : 'primary'} disabled={full}>{going ? 'Update' : full ? 'Full' : "I'm going"}</button>
                  {going && <button type="button" onClick={() => void run(() => api(`${base}/events/${e.id}/rsvp`, 'DELETE').then(() => toast('RSVP removed')))}>Not going</button>}
                </form>
              )}
              {managesEvents && (
                <p className="actions">
                  <button onClick={async () => setPeople(people?.id === e.id ? null : { id: e.id, rows: await api(`${base}/events/${e.id}/attendees`) })}>Who is coming</button>
                  {!e.cancelled_at && when === 'upcoming' && <ConfirmButton label="Cancel event" confirm="Confirm cancel" run={async () => { await api(`${base}/events/${e.id}/cancel`, 'POST'); list.reload(); }} />}
                </p>
              )}
              {people?.id === e.id && (people.rows.length ? <ul>{people.rows.map((p, i) => <li key={i}>{p.name}{p.guests ? ` +${p.guests}` : ''}</li>)}</ul> : <p className="muted">Nobody yet.</p>)}
            </div>
          </div>
        );
      })}
      {list.more && <button onClick={() => list.setOffset(list.offset + 50)}>Show more</button>}
    </>
  );
}

export function PollsPage() {
  return <SocietyLayout><Polls /></SocietyLayout>;
}

function Polls() {
  const { base, managesEvents } = useSociety();
  const list = usePaged<Poll>(`${base}/polls`);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const vote = async (p: Poll, optionId: string, flatId: string) => {
    try { await api(`${base}/polls/${p.id}/vote`, 'POST', { optionId, flatId }); setError(null); toast('Vote recorded'); list.reload(); } catch (e) { setError(e); }
  };
  return (
    <>
      <header>
        <div><h1>Polls</h1><p className="muted">One vote for each flat. You can change your vote until the poll closes.</p></div>
        {managesEvents && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'New poll'}</button>}
      </header>
      <ErrorNote error={error ?? list.error} />
      {adding && (
        <div className="card narrow">
          <Form button="Start poll" submit={async (d) => {
            await api(`${base}/polls`, 'POST', {
              question: d.question, description: d.description || undefined, closesAt: new Date(d.closesAt!).toISOString(),
              options: d.options!.split('\n').map((o) => o.trim()).filter(Boolean),
            });
            setAdding(false); list.reload();
          }}>
            <Field label="Question"><input name="question" required maxLength={200} /></Field>
            <Field label="Options, one on each line (2 to 10)"><textarea name="options" rows={4} required /></Field>
            <Field label="Closes"><input name="closesAt" type="datetime-local" required /></Field>
            <Field label="Details (optional)"><textarea name="description" rows={2} maxLength={2000} /></Field>
          </Form>
        </div>
      )}
      {list.rows && list.rows.length === 0 && (
        <div className="card">
          <Empty icon={Vote} emoji="🗳️" title="No polls right now" hint={managesEvents ? 'Ask the society a question. Each flat gets one vote.' : 'When the committee asks a question, you can vote here.'}>
            {managesEvents && <button className="primary" onClick={() => setAdding(true)}>Start a poll</button>}
          </Empty>
        </div>
      )}
      {(list.rows ?? []).map((p) => (
        <div className="card" key={p.id}>
          <h2>{p.question} <Badge value={p.open ? 'open' : 'closed'} /></h2>
          <p className="muted">{p.open ? `Closes ${formatDateTime(p.closes_at)}` : 'Closed'}</p>
          {p.description && <p>{p.description}</p>}
          <ul className="poll-options">
            {p.options.map((o, i) => {
              const pct = o.votes !== null && p.total_votes ? Math.round((o.votes / p.total_votes) * 100) : 0;
              const mine = p.my_votes.some((m) => m.option_id === o.id);
              const lead = o.votes !== null && p.total_votes! > 0 && o.votes === Math.max(...p.options.map((x) => x.votes ?? 0));
              return (
                <li key={o.id} className={`poll-option${mine ? ' mine' : ''}${lead && !p.open ? ' lead' : ''}`}>
                  <div className="poll-row">
                    <span className="poll-label"><strong>{o.label}</strong>{mine && <span className="tag found">Your vote</span>}</span>
                    {o.votes !== null && <span className="poll-count">{pct}% <small>{o.votes} vote{o.votes === 1 ? '' : 's'}</small></span>}
                  </div>
                  {o.votes !== null && <div className="meter poll-bar" role="img" aria-label={`${pct} percent`}><i style={{ width: `${pct}%`, background: `var(--poll-${i % 5})` }} /></div>}
                  {p.open && p.my_votes.length > 0 && (
                    <span className="actions">
                      {p.my_votes.map((m) => (
                        <button key={m.flat_id} disabled={m.option_id === o.id} onClick={() => void vote(p, o.id, m.flat_id)}>
                          {m.option_id === o.id ? 'Voted' : p.my_votes.length > 1 ? `Vote for ${m.flat}` : 'Vote for this'}
                        </button>
                      ))}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {p.open && p.my_votes.length === 0 && !managesEvents && <p className="muted">Only people who live in a flat can vote. The result shows when the poll closes.</p>}
          {p.total_votes !== null && <p className="muted">{p.total_votes} flat{p.total_votes === 1 ? '' : 's'} voted.</p>}
          {managesEvents && p.open && <ConfirmButton label="Close now" confirm="Confirm close" run={async () => { await api(`${base}/polls/${p.id}/close`, 'POST'); list.reload(); }} />}
        </div>
      ))}
      {list.more && <button onClick={() => list.setOffset(list.offset + 50)}>Show more</button>}
    </>
  );
}
