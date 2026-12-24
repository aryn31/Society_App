import {
  Building2, ChevronDown, CreditCard, FileClock, Home, LifeBuoy, LogOut, Megaphone, MessageSquareWarning,
  DoorOpen, ShieldCheck, CalendarDays, Vote, FileText, Store, Siren, PackageSearch, Bell, Receipt, Car, Landmark, PartyPopper, Ban, Search, Layers, Sliders, Network, Repeat, Settings, UserPlus, TrendingUp, Users, Wallet, Wrench, HardHat, LayoutDashboard, ArrowLeftRight,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { useSession } from '../session';
import { Brand, Person } from '../ui';

const ICONS: Record<string, LucideIcon> = {
  'My flat': DoorOpen, Gate: DoorOpen, 'Guard desk': ShieldCheck, Parking: Car, Events: CalendarDays, Polls: Vote, Documents: FileText, Marketplace: Store, 'Emergency contacts': Siren, 'Lost & found': PackageSearch, Neighbours: Store, 'My visitors': Users, 'Join requests': UserPlus, Settings, Overview: Home, Members: Users, 'Audit log': FileClock, Societies: Building2,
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

/** A menu entry: where it goes, its label, and other paths that also count as being on it. */
export type NavItem = [to: string, label: string, also?: string[]];
/** `open` is how the group starts for someone who has not opened or closed it yet. */
export interface NavGroup { title: string; items: NavItem[]; open?: boolean }

const onItem = (pathname: string, [to, , also = []]: NavItem) =>
  [to, ...also].some((p) => pathname === p || pathname.startsWith(`${p}/`));

const OPEN_KEY = 'nav-open';
const savedOpen = (): Record<string, boolean> => {
  try { return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}') as Record<string, boolean>; } catch { return {}; }
};

/**
 * Menu entries under a heading that opens and closes. The heading holding the page you are on is always open;
 * the others remember how you left them. On a phone the menu is one row, so the headings disappear.
 */
function NavSection({ group, badges }: { group: NavGroup; badges?: Record<string, number> }) {
  const { pathname } = useLocation();
  const [saved, setSaved] = useState(savedOpen);
  const here = group.items.some((item) => onItem(pathname, item));
  const open = here || (saved[group.title] ?? group.open === true);
  const count = group.items.reduce((n, [, label]) => n + (badges?.[label] ?? 0), 0);
  const toggle = () => {
    const next = { ...saved, [group.title]: !open };
    setSaved(next);
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* private mode: it just will not be remembered */ }
  };
  const id = `nav-${group.title.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className="nav-group">
      <button type="button" className="nav-group-head" aria-expanded={open} aria-controls={id} onClick={toggle}>
        <span>{group.title}</span>
        {!open && count > 0 && <span className="pill">{count}</span>}
        <ChevronDown size={14} aria-hidden="true" className={open ? 'open' : ''} />
      </button>
      <div id={id} className="nav-group-items" hidden={!open}>
        {group.items.map((item) => (
          <Link key={item[0]} to={item[0]} className={onItem(pathname, item) ? 'active' : undefined} aria-current={onItem(pathname, item) ? 'page' : undefined}>
            <Icon name={item[1]} />{item[1]}{badges?.[item[1]] ? <span className="pill">{badges[item[1]]}</span> : null}
          </Link>
        ))}
      </div>
    </div>
  );
}

export function Layout(props: {
  area: 'platform' | 'society';
  subtitle: string;
  links: [string, string][];
  /** Entries gathered under headings, shown after `links`. */
  groups?: NavGroup[];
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
          {props.groups?.map((group) => <NavSection key={group.title} group={group} badges={props.badges} />)}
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
