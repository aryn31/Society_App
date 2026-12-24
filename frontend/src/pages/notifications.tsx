import { useNavigate } from 'react-router';
import { api } from '../api';
import type { NotificationRow } from '../types';
import { Bell } from 'lucide-react';
import { Empty, ErrorNote, formatDateTime, usePaged } from '../ui';
import { SocietyLayout, useSociety } from './society';

export function NotificationsPage() {
  return <SocietyLayout><Notifications /></SocietyLayout>;
}

function Notifications() {
  const { base } = useSociety();
  const list = usePaged<NotificationRow>(`${base}/notifications`);
  const navigate = useNavigate();
  const open = async (n: NotificationRow) => {
    if (!n.read_at) await api(`${base}/notifications/${n.id}/read`, 'POST');
    if (n.link) navigate(n.link); else list.reload();
  };
  return (
    <>
      <header>
        <h1>Notifications</h1>
        <button onClick={async () => { await api(`${base}/notifications/read-all`, 'POST'); list.reload(); }}>Mark all as read</button>
      </header>
      <ErrorNote error={list.error} />
      <div className="card">
        {list.rows?.length === 0 && <Empty icon={Bell} emoji="🔔" title="You are all caught up" hint="New activity will show here, and be emailed to you." />}
        <ul className="activity">
          {list.rows?.map((n) => (
            <li key={n.id}>
              <span>
                <button className="link" onClick={() => void open(n)}><span className={n.read_at ? '' : 'unread'}>{n.title}</span></button>
                {n.body && <small>{n.body}</small>}
              </span>
              <time>{formatDateTime(n.created_at)}</time>
            </li>
          ))}
        </ul>
        {(list.offset > 0 || list.more) && (
          <div className="pager">
            <button disabled={list.offset === 0} onClick={() => list.setOffset(list.offset - 50)}>Previous</button>
            <button disabled={!list.more} onClick={() => list.setOffset(list.offset + 50)}>Next</button>
          </div>
        )}
      </div>
    </>
  );
}
