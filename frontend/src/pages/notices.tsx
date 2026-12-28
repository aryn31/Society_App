import { useState } from 'react';
import { api } from '../api';
import { ROLE_NAMES, NOTICE_NAMES, type FlatRow, type NoticeRow, type Role, type Tower } from '../types';
import { Megaphone } from 'lucide-react';
import { ConfirmButton, Empty, ErrorNote, Field, Form, formatDateTime, Select, useLoad, usePaged } from '../ui';
import { SocietyLayout, useSociety } from './society';

export function NoticesPage() {
  return <SocietyLayout><Notices /></SocietyLayout>;
}

function Notices() {
  const { base, managesComplaints: manages } = useSociety();
  const list = usePaged<NoticeRow>(`${base}/notices`);
  const [adding, setAdding] = useState(false);
  const towers = useLoad<Tower[]>(adding ? `${base}/towers` : '');
  const flats = useLoad<FlatRow[]>(adding ? `${base}/flats?limit=200` : '');
  const [audience, setAudience] = useState('all');
  const names = new Map<string, string>([
    ...(towers.data ?? []).map((t) => [t.id, `Tower ${t.name}`] as [string, string]),
    ...(flats.data ?? []).map((f) => [f.id, `${f.tower}-${f.number}`] as [string, string]),
  ]);
  const audienceText = (n: NoticeRow) =>
    n.audience === 'all' ? 'Everyone'
      : n.audience === 'role' ? n.targets.map((t) => ROLE_NAMES[t as Role] ?? t).join(', ')
        : `${n.targets.length} ${n.audience === 'tower' ? 'tower' : 'flat'}${n.targets.length === 1 ? '' : 's'}`;
  return (
    <>
      <header>
        <h1>Notices</h1>
        {manages && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Post a notice'}</button>}
      </header>
      {adding && (
        <div className="card narrow">
          <Form button="Publish" submit={async (d, form) => {
            const targets = [...form.querySelectorAll<HTMLInputElement | HTMLOptionElement>('[data-target]:checked, option[data-target]:checked')]
              .map((el) => el.value);
            await api(`${base}/notices`, 'POST', { kind: d.kind, title: d.title, body: d.body, audience: d.audience, targets: d.audience === 'all' ? undefined : targets, expiresAt: d.expiresAt ? new Date(d.expiresAt).toISOString() : undefined });
            setAdding(false);
            setAudience('all');
            list.reload();
          }}>
            <Field label="Type">
              <Select name="kind">{Object.entries(NOTICE_NAMES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
            </Field>
            <Field label="Title"><input name="title" required maxLength={160} /></Field>
            <Field label="Message"><textarea name="body" required rows={4} maxLength={5000} /></Field>
            <Field label="Send to">
              <Select name="audience" value={audience} onChange={(e) => setAudience(e.target.value)}>
                <option value="all">Everyone in the society</option>
                <option value="tower">Chosen towers</option>
                <option value="role">Chosen roles</option>
                <option value="flat">Chosen flats</option>
              </Select>
            </Field>
            {audience === 'tower' && (
              <div className="checks">{towers.data?.map((t) => <label key={t.id}><input data-target type="checkbox" value={t.id} />{t.name}</label>)}</div>
            )}
            {audience === 'role' && (
              <div className="checks">{Object.entries(ROLE_NAMES).map(([v, l]) => <label key={v}><input data-target type="checkbox" value={v} />{l}</label>)}</div>
            )}
            {audience === 'flat' && (
              <Field label="Flats (hold Ctrl or Cmd to pick several)">
                <select multiple size={6}>{flats.data?.map((f) => <option data-target key={f.id} value={f.id}>{f.tower}-{f.number}</option>)}</select>
              </Field>
            )}
            <Field label="Delete automatically at (optional)"><input name="expiresAt" type="datetime-local" min={new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16)} /></Field>
            <p className="muted">Leave the time empty to keep the notice until you delete it.</p>
            <p className="muted">Everyone it is addressed to gets it in their notifications and by email.</p>
          </Form>
        </div>
      )}
      <ErrorNote error={list.error} />
      {list.rows?.length === 0 && <div className="card"><Empty icon={Megaphone} emoji="📣" title="No notices yet" hint="Announcements, circulars and water or power updates will show here." /></div>}
      {list.rows?.map((n) => (
        <article key={n.id} className="card spaced-card">
          <div className="toolbar">
            <h2>{n.title} <span className="chip">{NOTICE_NAMES[n.kind]}</span></h2>
            {manages && (
              <ConfirmButton label="Delete" confirm="Confirm delete" run={async () => { await api(`${base}/notices/${n.id}`, 'DELETE'); list.reload(); }} />
            )}
          </div>
          <p className="pre">{n.body}</p>
          <small>{n.posted_by} · {formatDateTime(n.created_at)}{n.expires_at ? ` · removed automatically ${formatDateTime(n.expires_at)}` : ''}{manages ? ` · to ${audienceText(n)}${n.audience !== 'all' && n.audience !== 'role' ? ` (${n.targets.map((t) => names.get(t)).filter(Boolean).join(', ')})` : ''}` : ''}</small>
        </article>
      ))}
      {(list.offset > 0 || list.more) && (
        <div className="pager">
          <button disabled={list.offset === 0} onClick={() => list.setOffset(list.offset - 50)}>Previous</button>
          <button disabled={!list.more} onClick={() => list.setOffset(list.offset + 50)}>Next</button>
        </div>
      )}
    </>
  );
}
