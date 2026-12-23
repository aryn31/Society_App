import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api';
import {
  COMPLAINT_CATEGORIES, STATUS_NAMES, type ComplaintDetail, type ComplaintRow, type ComplaintStatus,
} from '../types';
import { Badge, ErrorNote, Field, Form, formatDateTime, Select, Stat, Table, useLoad, usePaged } from '../ui';
import { SocietyLayout, useSociety } from './society';

export function ComplaintsPage() {
  return <SocietyLayout><Complaints /></SocietyLayout>;
}

function Complaints() {
  const { base, path, seesAllComplaints: managesComplaints, viewer } = useSociety();
  const [status, setStatus] = useState('');
  const [raising, setRaising] = useState(false);
  const navigate = useNavigate();
  const list = usePaged<ComplaintRow>(
    managesComplaints ? `${base}/complaints${status ? `?status=${status}` : ''}` : `${base}/my-complaints`,
  );
  const summary = useLoad<{ open: number; in_progress: number; resolved_this_month: number }>(managesComplaints ? `${base}/complaints-summary` : '');
  return (
    <>
      <header>
        <h1>Complaints</h1>
        {!viewer && <button className="primary" onClick={() => setRaising(!raising)}>{raising ? 'Cancel' : 'Raise a complaint'}</button>}
      </header>
      {managesComplaints && summary.data && (
        <div className="stats">
          <Stat icon="!" label="Open" value={summary.data.open} />
          <Stat icon="…" label="In progress" value={summary.data.in_progress} />
          <Stat icon="✓" label="Resolved this month" value={summary.data.resolved_this_month} />
        </div>
      )}
      {raising && (
        <div className="card narrow">
          <Form button="Send complaint" submit={async (d) => {
            const { id } = await api<{ id: string }>(`${base}/complaints`, 'POST', {
              category: d.category, title: d.title, description: d.description,
            });
            navigate(`${path}/complaints/${id}`);
          }}>
            <Field label="Category">
              <Select name="category">
                {Object.entries(COMPLAINT_CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Short title"><input name="title" required maxLength={120} /></Field>
            <Field label="What is the problem?"><textarea name="description" required rows={3} maxLength={2000} /></Field>
          </Form>
          <p className="muted">Photos and video are not supported yet.</p>
        </div>
      )}
      {managesComplaints && (
        <div className="filters">
          <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); list.setOffset(0); }}>
            <option value="">All statuses</option>
            {Object.entries(STATUS_NAMES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </div>
      )}
      <Table list={list} empty={managesComplaints ? 'No complaints.' : 'You have not raised any complaints.'} columns={[
        ['No.', (c) => <Link to={`${path}/complaints/${c.id}`}>{c.number}</Link>],
        ['Complaint', (c) => <span><strong>{c.title}</strong><small>{COMPLAINT_CATEGORIES[c.category]}{managesComplaints && c.raised_by ? ` · ${c.raised_by}` : ''}</small></span>],
        ['Priority', (c) => <Badge value={c.priority} />],
        ['Status', (c) => <Badge value={c.status} />],
        ['Assigned to', (c) => c.assignee ?? '—'],
        ['Raised', (c) => formatDateTime(c.created_at)],
      ]} />
    </>
  );
}

export function ComplaintPage() {
  return <SocietyLayout><Complaint /></SocietyLayout>;
}

function Complaint() {
  const { base, path } = useSociety();
  const { complaintId } = useParams();
  const url = `${base}/complaints/${complaintId}`;
  const c = useLoad<ComplaintDetail>(url);
  const assignees = useLoad<{ userId: string; name: string }[]>(c.data?.can_manage ? `${base}/complaint-assignees` : '');
  const [resolving, setResolving] = useState(false);
  const d = c.data;
  if (!d) return <>{c.error ? <ErrorNote error={c.error} /> : <p className="muted">Loading…</p>}</>;
  const act = async (fn: () => Promise<unknown>) => { await fn(); c.reload(); };
  return (
    <>
      <p><Link to={`${path}/complaints`}>← All complaints</Link></p>
      <header>
        <div><h1>{d.number}: {d.title}</h1><p className="muted">{COMPLAINT_CATEGORIES[d.category]} · raised by {d.raised_by} · {formatDateTime(d.created_at)}</p></div>
        <span className="actions"><Badge value={d.priority} /><Badge value={d.status} /></span>
      </header>
      <div className="columns">
        <section className="card">
          <h2>Details</h2>
          <p className="pre">{d.description}</p>
          <dl>
            <dt>Assigned to</dt><dd>{d.assignee ?? 'Nobody yet'}</dd>
            {d.resolution_note && <><dt>What was done</dt><dd className="pre">{d.resolution_note}</dd></>}
            {d.rating && <><dt>Rating</dt><dd>{d.rating} of 5</dd></>}
          </dl>
        </section>
        <section className="card">
          <h2>Actions</h2>
          {d.can_manage && d.status !== 'closed' && (
            <Form button="Save" submit={async (f) => {
              await api(`${url}/triage`, 'PUT', { priority: f.priority, assigneeUserId: f.assignee || null });
              c.reload();
            }}>
              <Field label="Priority">
                <Select name="priority" defaultValue={d.priority}>
                  <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
                </Select>
              </Field>
              <Field label="Assign to staff">
                <Select name="assignee" defaultValue="">
                  <option value="">Nobody</option>
                  {assignees.data?.map((a) => <option key={a.userId} value={a.userId}>{a.name}</option>)}
                </Select>
              </Field>
            </Form>
          )}
          {d.can_work && (d.status === 'open' || d.status === 'in_progress') && (
            <div className="actions" style={{ marginTop: '1rem' }}>
              {d.status === 'open' && <button onClick={() => act(() => api(`${url}/status`, 'POST', { status: 'in_progress' }))}>Start work</button>}
              <button className="primary" onClick={() => setResolving(!resolving)}>Mark resolved</button>
            </div>
          )}
          {resolving && (
            <Form button="Resolve" submit={async (f) => {
              await api(`${url}/status`, 'POST', { status: 'resolved', note: f.note });
              setResolving(false);
              c.reload();
            }}>
              <Field label="What was done?"><textarea name="note" required rows={2} maxLength={2000} /></Field>
            </Form>
          )}
          {d.is_owner && d.status === 'resolved' && (
            <Form button="Close complaint" submit={async (f) => {
              await api(`${url}/close`, 'POST', { rating: f.rating ? Number(f.rating) : undefined });
              c.reload();
            }}>
              <p>Is it fixed? Close it, or reopen it if not. It closes by itself after 7 days.</p>
              <Field label="Rate the work (optional)">
                <Select name="rating" defaultValue="">
                  <option value="">No rating</option>
                  {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} of 5</option>)}
                </Select>
              </Field>
            </Form>
          )}
          {d.is_owner && d.status === 'resolved' && (
            <button onClick={() => act(() => api(`${url}/reopen`, 'POST'))}>Reopen</button>
          )}
          {d.status === 'closed' && <p className="muted">This complaint is closed.</p>}
        </section>
      </div>
      <h2>History</h2>
      <div className="card">
        <ul className="timeline">
          {d.events.length === 0 && <li className="muted">Nothing yet.</li>}
          {d.events.map((e) => (
            <li key={e.id} className={e.internal ? 'internal' : ''}>
              <small>{e.actor ?? 'System'} · {formatDateTime(e.created_at)}{e.internal ? ' · internal note' : ''}</small>
              {e.kind === 'comment' ? e.body : <em>{labelFor(e.kind, e.body)}</em>}
            </li>
          ))}
        </ul>
        {d.status !== 'closed' && (
          <Form button="Add comment" submit={async (f, form) => {
            await api(`${url}/comments`, 'POST', { text: f.text, internal: f.internal === 'on' });
            form.reset();
            c.reload();
          }}>
            <Field label="Comment"><textarea name="text" required rows={2} maxLength={2000} /></Field>
            {d.can_work && <label className="check"><input name="internal" type="checkbox" />Internal note (the resident will not see it)</label>}
          </Form>
        )}
      </div>
    </>
  );
}

function labelFor(kind: string, body: string) {
  if (kind === 'assigned') return `Assigned to ${body}`;
  if (kind === 'priority') return `Priority set to ${body}`;
  return body in STATUS_NAMES ? STATUS_NAMES[body as ComplaintStatus] : body;
}
