import { useState } from 'react';
import { api } from '../api';
import type { SupportThread, SupportTicket } from '../types';
import { LifeBuoy } from 'lucide-react';
import { Badge, ConfirmButton, Empty, ErrorNote, Field, Form, formatDateTime, Select, useLoad, usePaged } from '../ui';
import { PlatformLayout } from './platform';
import { SocietyLayout, useSociety } from './society';

const ticketNo = (n: number) => `S-${String(n).padStart(3, '0')}`;

export function SupportPage() {
  const { isAdmin, base } = useSociety();
  return <SocietyLayout allowed={isAdmin}><Support api={`${base}/support`} raising /></SocietyLayout>;
}

export function PlatformSupportPage() {
  return <PlatformLayout><Support api="/platform/support" /></PlatformLayout>;
}

function Support({ api: root, raising = false }: { api: string; raising?: boolean }) {
  const [status, setStatus] = useState('open');
  const list = usePaged<SupportTicket>(`${root}${status ? `?status=${status}` : ''}`);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <>
      <header>
        <div><h1>Support</h1><p className="muted">{raising ? 'Ask the SocietyHub team for help. They reply here and you are notified.' : 'Requests from societies.'}</p></div>
        {raising && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'New request'}</button>}
      </header>
      <ErrorNote error={list.error} />
      {adding && (
        <div className="card narrow">
          <Form button="Send" submit={async (d) => {
            const t = await api<{ id: string }>(root, 'POST', { subject: d.subject, body: d.body });
            setAdding(false); setStatus('open'); setOpen(t.id); list.reload();
          }}>
            <Field label="Subject"><input name="subject" required maxLength={160} /></Field>
            <Field label="What do you need?"><textarea name="body" rows={4} required maxLength={4000} /></Field>
          </Form>
        </div>
      )}
      <div className="filters">
        <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); list.setOffset(0); }}>
          <option value="open">Open</option>
          <option value="closed">Closed</option>
          <option value="">All</option>
        </Select>
      </div>
      {list.rows && list.rows.length === 0 && <div className="card"><Empty icon={LifeBuoy} emoji="🛟" title={status === 'closed' ? 'No closed requests' : 'No open requests'} hint={raising ? 'Stuck or have a question? Write to the SocietyHub team and we will reply here.' : 'Requests from societies will appear here.'} /></div>}
      {(list.rows ?? []).map((t) => (
        <div className="card" key={t.id}>
          <h2>
            <button className="link" onClick={() => setOpen(open === t.id ? null : t.id)}>{ticketNo(t.number)} · {t.subject}</button> <Badge value={t.status} />
          </h2>
          <p className="muted">{!raising && `${t.society_name} · `}Last activity {formatDateTime(t.last_message_at)}</p>
          {open === t.id && <Thread root={root} id={t.id} onChange={list.reload} />}
        </div>
      ))}
      {list.more && <button onClick={() => list.setOffset(list.offset + 50)}>Show more</button>}
    </>
  );
}

function Thread({ root, id, onChange }: { root: string; id: string; onChange: () => void }) {
  const t = useLoad<SupportThread>(`${root}/${id}`);
  return (
    <>
      <ErrorNote error={t.error} />
      <ul className="activity">
        {t.data?.messages.map((m) => (
          <li key={m.id}>
            <span><strong>{m.from_platform ? `${m.author} (SocietyHub)` : m.author}</strong><small>{formatDateTime(m.created_at)}</small>
              <span style={{ display: 'block', whiteSpace: 'pre-wrap' }}>{m.body}</span></span>
          </li>
        ))}
      </ul>
      {t.data?.status === 'open' && (
        <>
          <Form button="Reply" submit={async (d, form) => { await api(`${root}/${id}/reply`, 'POST', { body: d.body }); form.reset(); t.reload(); onChange(); }}>
            <Field label="Your reply"><textarea name="body" rows={3} required maxLength={4000} /></Field>
          </Form>
          <ConfirmButton label="Close request" confirm="Confirm close" run={async () => { await api(`${root}/${id}/close`, 'POST'); t.reload(); onChange(); }} />
        </>
      )}
    </>
  );
}
