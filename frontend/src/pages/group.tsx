import { Building2, DoorClosed, Users } from 'lucide-react';
import { Link, Navigate, useParams } from 'react-router';
import { useSession } from '../session';
import type { GroupOverview } from '../types';
import { Badge, ErrorNote, Stat, Table, useLoad } from '../ui';
import { Layout } from './layout';

/** For people who manage a group of societies: an overview, and each society to look into (read-only). */
export function GroupPage() {
  const { groupId } = useParams();
  const { me } = useSession();
  const membership = me?.groups.find((g) => g.id === groupId);
  const overview = useLoad<GroupOverview>(`/me/groups/${groupId}`);
  if (!membership) return <Navigate to="/home" replace />;
  const societies = overview.data?.societies ?? [];
  const sum = (key: 'flats' | 'occupied' | 'residents') => societies.reduce((n, s) => n + s[key], 0);
  return (
    <Layout area="society" subtitle={`Group: ${membership.name}`} links={[[`/group/${groupId}`, 'Overview']]}>
      <header><h1>{membership.name}</h1></header>
      <ErrorNote error={overview.error} />
      {overview.data && (
        <div className="stats">
          <Stat icon={<Building2 size={20} />} label="Societies" value={societies.length} />
          <Stat icon={<DoorClosed size={20} />} label="Flats" value={sum('flats')} />
          <Stat icon={<Users size={20} />} label="People" value={sum('residents')} />
        </div>
      )}
      <Table
        list={{ rows: overview.data ? societies : undefined, more: false, offset: 0, setOffset: () => {}, error: null, reload: overview.reload }}
        empty="No societies are in this group yet."
        columns={[
          ['Society', (s) => <span><strong><Link to={`/society/${s.id}`}>{s.name}</Link></strong><small>{s.address}</small></span>],
          ['Status', (s) => <Badge value={s.status} />],
          ['Towers', (s) => s.towers],
          ['Flats', (s) => s.flats],
          ['Occupied', (s) => s.occupied],
          ['People', (s) => s.residents],
        ]}
      />
    </Layout>
  );
}
