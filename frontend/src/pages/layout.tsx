import {
  Building2, ChevronDown, CreditCard, FileClock, Home, LifeBuoy, LogOut, Megaphone, MessageSquareWarning,
  DoorOpen, ShieldCheck, CalendarDays, Vote, FileText, Siren, PackageSearch, Bell, Receipt, Car, Landmark, PartyPopper, Ban, Search, Layers, Sliders, Network, Repeat, Settings, UserPlus, TrendingUp, Users, Wallet, Wrench, HardHat, LayoutDashboard, ArrowLeftRight, FolderPlus,
  type LucideIcon,
} from 'lucide-react';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { useSession } from '../session';
import { Brand, Logo, Person } from '../ui';

const ICONS: Record<string, LucideIcon> = {
  'My flat': DoorOpen, Gate: DoorOpen, 'Guard desk': ShieldCheck, 'Visitor at the gate': UserPlus, Parking: Car, Events: CalendarDays, Polls: Vote, Documents: FileText, 'Emergency contacts': Siren, 'Lost & found': PackageSearch, 'My visitors': Users, 'Join requests': UserPlus, Settings, Overview: Home, Members: Users, 'Audit log': FileClock, Societies: Building2,
  Property: Building2, Billing: Receipt, Complaints: MessageSquareWarning, Maintenance: Wrench,
  'Staff & Vendors': HardHat, Accounts: Wallet, Community: Megaphone, Dashboard: LayoutDashboard, Plans: CreditCard,
  Notices: Megaphone, Notifications: Bell, Vehicles: Car, Towers: Landmark, Clubhouse: PartyPopper, Bookings: PartyPopper, Blacklist: Ban, 'Directory': Search, Groups: Network, 'Create group': FolderPlus,
  'Charges & settings': Sliders, 'Admin log': Layers, 'Audit logs': FileClock,
  Subscriptions: Repeat, Revenue: TrendingUp, Support: LifeBuoy,
};

function Icon({ name }: { name: string }) {
  const Glyph = ICONS[name] ?? Wallet;
  return <Glyph size={18} aria-hidden="true" />;
}

/** Each menu section has its own colour and icon, so you can tell where you are at a glance. */
const TONES: Record<string, { color: string; soft: string; icon: LucideIcon }> = {
  'People & property': { color: '#0f6e78', soft: '#e1f1f0', icon: Building2 },
  Money: { color: '#2e8a58', soft: '#e3f3ea', icon: Wallet },
  Operations: { color: '#3a72b3', soft: '#e4edf8', icon: Wrench },
  'Safety & gate': { color: '#c4493f', soft: '#fbe8e5', icon: ShieldCheck },
  Community: { color: '#cf7a1d', soft: '#fdeed9', icon: Megaphone },
  'My home': { color: '#9c6733', soft: '#f6ebdd', icon: Home },
  Admin: { color: '#5a6674', soft: '#ebeef1', icon: Settings },
};
/** One emoji per page. It sits beside the title and again, large and faint, behind the title band. */
const EMOJI: Record<string, string> = {
  Property: '🏢', Members: '👥', 'Join requests': '🙋', Directory: '📇', Vehicles: '🚗', Billing: '💰', Accounts: '📒',
  Maintenance: '🔧', 'Staff & Vendors': '🧑‍🔧', Gate: '🚪', Parking: '🅿️', Blacklist: '🚫', 'Emergency contacts': '🚨',
  Notices: '📣', Complaints: '📝', Events: '🎉', Polls: '🗳️', Documents: '📄', Bookings: '🏛️', 'Lost & found': '🔎',
  'My flat': '🏠', 'My visitors': '🤝', Support: '🛟', Settings: '⚙️', 'Audit logs': '🔍', 'Guard desk': '🛡️',
  Notifications: '🔔', Dashboard: '📊', Societies: '🏘️', Groups: '🌐', 'Create group': '➕', Plans: '🏷️', 'Audit log': '🔍',
};
const toneStyle = (title?: string, emoji?: string): CSSProperties | undefined => {
  const t = title ? TONES[title] : undefined;
  if (!t && !emoji) return undefined;
  return { ...(t && { '--tone': t.color, '--tone-soft': t.soft }), ...(emoji && { '--emoji': `"${emoji}"` }) } as CSSProperties;
};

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
    <div className="nav-group" style={toneStyle(group.title)}>
      <button type="button" className="nav-group-head" aria-expanded={open} aria-controls={id} onClick={toggle}>
        <i className="dot" aria-hidden="true" />
        <span>{group.title}</span>
        {!open && count > 0 && <span className="pill">{count}</span>}
        <ChevronDown size={14} aria-hidden="true" className={open ? 'open' : ''} />
      </button>
      <div id={id} className={`nav-collapse${open ? ' open' : ''}`}>
        <div className="nav-group-items">
          {group.items.map((item) => (
            <Link key={item[0]} to={item[0]} className={onItem(pathname, item) ? 'active' : undefined} aria-current={onItem(pathname, item) ? 'page' : undefined}>
              <Icon name={item[1]} />{item[1]}{badges?.[item[1]] ? <span className="pill">{badges[item[1]]}</span> : null}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Every page draws its own menu, so the menu is rebuilt on each click. Remember how far it was scrolled and put it back. */
let menuScroll = 0;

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
  const { pathname } = useLocation();
  const side = useRef<HTMLElement>(null);
  useLayoutEffect(() => { if (side.current) side.current.scrollTop = menuScroll; }, []);
  const section = props.groups?.find((g) => g.items.some((item) => onItem(pathname, item)));
  const entry = section?.items.find((item) => onItem(pathname, item));
  const Chip = section ? TONES[section.title]?.icon : undefined;
  const areas = (me?.societies.length ?? 0) + (me?.groups.length ?? 0) + (me?.platformOwner ? 1 : 0);
  return (
    <div className={`shell ${props.area}`}>
      <aside ref={side} onScroll={(e) => { menuScroll = e.currentTarget.scrollTop; }}>
        <div className="side-head">
          {props.area === 'society' ? (
            <p className="brand society-name"><Logo /> <span>{props.subtitle}</span></p>
          ) : (
            <>
              <Brand />
              <p className="subtitle">{props.subtitle}</p>
            </>
          )}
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
        <p className="side-foot">Powered by <Link to="/">SocietyHub</Link><span>Society management platform</span></p>
      </aside>
      <main style={toneStyle(section?.title, EMOJI[entry?.[1] ?? props.links.find(([to]) => to === pathname)?.[1] ?? ''])}>
        <div className="content">
          {section && entry && Chip && (
            <p className="crumb"><span className="crumb-icon"><Chip size={15} aria-hidden="true" /></span>{section.title}{entry[1] !== section.title && <><span className="sep">/</span><strong>{entry[1]}</strong></>}</p>
          )}
          {props.children}
        </div>
        <footer className="page-foot">
          <Brand className="small" />
          <span>Society management platform · © {new Date().getFullYear()} SocietyHub</span>
        </footer>
      </main>
    </div>
  );
}
