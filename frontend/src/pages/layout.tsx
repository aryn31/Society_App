import {
  Building2, CreditCard, FileClock, Home, LifeBuoy, LogOut, Megaphone, MessageSquareWarning,
  DoorOpen, CalendarDays, Vote, FileText, Store, Siren, PackageSearch, Bell, Receipt, Car, Landmark, PartyPopper, Ban, Search, Layers, Sliders, Network, Repeat, Settings, UserPlus, TrendingUp, Users, Wallet, Wrench, HardHat, LayoutDashboard, ArrowLeftRight,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { useSession } from '../session';
import { Brand, Person } from '../ui';

const ICONS: Record<string, LucideIcon> = {
  'My flat': DoorOpen, Gate: DoorOpen, Parking: Car, Events: CalendarDays, Polls: Vote, Documents: FileText, Marketplace: Store, 'Emergency contacts': Siren, 'Lost & found': PackageSearch, 'My visitors': Users, 'Join requests': UserPlus, Settings, Overview: Home, Members: Users, 'Audit log': FileClock, Societies: Building2,
  Property: Building2, Billing: Receipt, Complaints: MessageSquareWarning, Maintenance: Wrench,
  'Staff & Vendors': HardHat, Accounts: Wallet, Community: Megaphone, Dashboard: LayoutDashboard, Plans: CreditCard,
  Notices: Megaphone, Notifications: Bell, Vehicles: Car, Towers: Landmark, Clubhouse: PartyPopper, Bookings: PartyPopper, Blacklist: Ban, 'Directory': Search, Groups: Network,
  'Charges & settings': Sliders, 'Admin log': Layers, 'Audit logs': FileClock,
  Subscriptions: Repeat, Revenue: TrendingUp, Support: LifeBuoy,
};

function Icon({ name }: { name: string }) {
  const Glyph = ICONS[name] ?? Wallet;
  return <Glyph size={18} aria-hidden="true" />;
}

export function Layout(props: {
  area: 'platform' | 'society';
  subtitle: string;
  links: [string, string][];
  later?: string[];
  /** Small counts shown beside a menu entry, by its label. */
  badges?: Record<string, number>;
  children: ReactNode;
}) {
  const { me, signOut } = useSession();
  const areas = (me?.societies.length ?? 0) + (me?.groups.length ?? 0) + (me?.platformOwner ? 1 : 0);
  return (
    <div className={`shell ${props.area}`}>
      <aside>
        <div className="side-head">
          <Brand />
          <p className="subtitle">{props.subtitle}</p>
        </div>
        <nav>
          {props.links.map(([to, label]) => (
            <NavLink key={to} to={to} end><Icon name={label} />{label}{props.badges?.[label] ? <span className="pill">{props.badges[label]}</span> : null}</NavLink>
          ))}
          {props.later && <p className="nav-title">Coming soon</p>}
          {props.later?.map((label) => (
            <span key={label} className="later"><Icon name={label} />{label}</span>
          ))}
        </nav>
        <div className="account">
          {me && <Person name={me.name} sub={me.email} />}
          <div className="account-actions">
            {areas > 1 && <Link to="/choose"><ArrowLeftRight size={16} aria-hidden="true" />Switch</Link>}
            <button onClick={() => void signOut()}><LogOut size={16} aria-hidden="true" />Sign out</button>
          </div>
        </div>
      </aside>
      <main><div className="content">{props.children}</div></main>
    </div>
  );
}
