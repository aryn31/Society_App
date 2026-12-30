import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import homes from '../landing/homes.jpg';
import lakeside from '../landing/lakeside.jpg';
import tower from '../landing/tower.jpg';
import billing from '../landing/shots/billing.jpg';
import clubhouse from '../landing/shots/clubhouse.jpg';
import complaints from '../landing/shots/complaints.jpg';
import guard from '../landing/shots/guard.jpg';
import home from '../landing/shots/home.jpg';
import mHome from '../landing/shots/m_home.jpg';
import mVisitors from '../landing/shots/m_visitors.jpg';
import property from '../landing/shots/property.jpg';
import { useSession } from '../session';
import { Brand } from '../ui';
import '../landing/landing.css';

/** Set VITE_CONTACT_EMAIL (in frontend/.env) so "Schedule a demo" opens an email; without it the button scrolls to the sign-in options. */
const CONTACT_EMAIL = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined) || '';

// Everything here is something the product does today. Pictures of the product are the real app with sample data.
const SHOWCASE = [
  { id: 'overview', label: 'Society admin', title: 'The day at a glance', text: 'Flats, collections, complaints and notices on one page, with what needs attention first.', src: home },
  { id: 'billing', label: 'Maintenance and payments', title: 'Billing that closes itself', text: 'Monthly bills for every flat, who has paid, who is late, and reminders at a click.', src: billing },
  { id: 'guard', label: 'Visitor management', title: 'A desk made for the gate', text: 'Who is waiting, who is allowed and who is inside, updating by itself.', src: guard },
  { id: 'complaints', label: 'Maintenance management', title: 'Complaints, assigned and tracked', text: 'Numbered, given to the right person and followed until the resident is satisfied.', src: complaints },
  { id: 'flats', label: 'Towers and flats', title: 'Every flat on record', text: 'Type, area, owner or tenant, who lives there, and the vehicles and parking that belong to it.', src: property },
  { id: 'bookings', label: 'Community', title: 'Facilities, without clashes', text: 'Residents request the clubhouse; the committee approves, and nothing overlaps.', src: clubhouse },
] as const;

const ZONES = ['towers', 'clubhouse', 'gate', 'parking', 'office', 'facilities'] as const;
type Zone = (typeof ZONES)[number];

/** Where the photograph settles for each area: the point it zooms into, and how far. Purely atmospheric. */
const FRAMING: Record<Zone | 'all', { x: number; y: number; z: number }> = {
  all: { x: 50, y: 45, z: 1.02 }, towers: { x: 24, y: 34, z: 1.7 }, clubhouse: { x: 82, y: 40, z: 1.8 }, gate: { x: 50, y: 62, z: 1.35 },
  parking: { x: 58, y: 38, z: 1.55 }, office: { x: 66, y: 36, z: 1.9 }, facilities: { x: 35, y: 70, z: 1.5 },
};

const ZONE_INFO: Record<Zone, { name: string; title: string; text: string; points: string[]; src: string; alt: string }> = {
  towers: { name: 'Towers and flats', title: 'Tower and flat management', text: 'Every tower and flat is on record, with its people and vehicles.', points: ['Towers and flats, added one by one or imported from a spreadsheet', 'Owners, tenants and family on each flat', 'Vehicles and parking slots that belong to the flat', 'New residents join with a code and the committee approves'], src: property, alt: 'The flats list in the platform' },
  clubhouse: { name: 'Clubhouse', title: 'Facility booking', text: 'Residents request the clubhouse; the committee approves.', points: ['Booking requests with date, time and guests', 'Committee approval, so nothing clashes', 'Events with RSVPs and capacity', 'Everyone notified when something is booked or cancelled'], src: clubhouse, alt: 'The bookings page in the platform' },
  gate: { name: 'Security entrance', title: 'Visitor and security management', text: 'A visitor is let in only after a resident says yes.', points: ['Residents announce a guest and share a 6-digit code', 'Live approvals the guard sees within seconds', 'Blacklist and emergency contacts at hand', 'Every entry and exit recorded'], src: guard, alt: 'The guard desk in the platform' },
  parking: { name: 'Parking', title: 'Parking and vehicles', text: 'Every flat’s slots, and visitor slots handed out at the gate.', points: ['Each flat’s slots, and the vehicle parked in each', 'Visitor slots given by the guard, freed on exit', 'Type a vehicle number to see who it belongs to', 'Residents choose which of their vehicles uses their slot'], src: guard, alt: 'The guard desk with vehicle check' },
  office: { name: 'Society office', title: 'Billing, accounts and administration', text: 'The office runs on one set of records.', points: ['Monthly bills with late fees, online and offline payments', 'Expenses, vendor dues and monthly budgets', 'Notices to everyone, one tower or one role', 'An audit log of what administrators did'], src: billing, alt: 'The billing page in the platform' },
  facilities: { name: 'Common facilities', title: 'Upkeep of common facilities', text: 'Lifts, pumps and generators looked after on schedule.', points: ['Assets with a repeat service schedule and reminders', 'Jobs with cost and service history', 'Complaints assigned to staff and tracked', 'Staff attendance and vendor contracts'], src: complaints, alt: 'The complaints page in the platform' },
};

const WORDS = 'One platform for every part of community living: the money, the gate, the repairs and the people, kept in order and open to everyone who needs to see it.'.split(' ');
const CHAPTERS = ['Society management', 'Maintenance and billing', 'Digital payments', 'Security and visitors', 'Community communication', 'Property records', 'Clubhouse and facilities', 'Smart administration'];

const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));

/** Calls fn with the current scroll position, at most once per frame. */
function useScroll(fn: (y: number) => void) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    let raf = 0;
    const run = () => { raf = 0; ref.current(window.scrollY); };
    const on = () => { if (!raf) raf = requestAnimationFrame(run); };
    run();
    window.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); if (raf) cancelAnimationFrame(raf); };
  }, []);
}

/** Fades a block in as it enters the screen. */
function Reveal({ children, className = '', delay = 0, as: Tag = 'div' }: { children: ReactNode; className?: string; delay?: number; as?: 'div' | 'li' | 'p' }) {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current; if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.12 });
    io.observe(el); return () => io.disconnect();
  }, [seen]);
  const Any = Tag as 'div';
  return <Any ref={ref as React.RefObject<HTMLDivElement>} className={`lx-rev${seen ? ' in' : ''} ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</Any>;
}

/** A device whose screen scrolls, so the whole page can be read. The scroll goes back to the top when `resetKey` changes. */
function Device({ children, kind, resetKey }: { children: ReactNode; kind: 'laptop' | 'phone'; resetKey?: unknown }) {
  const screen = useRef<HTMLDivElement>(null);
  useEffect(() => { if (screen.current) screen.current.scrollTop = 0; }, [resetKey]);
  return <div className={`lx-device ${kind}`}><div className="lx-screen" ref={screen} tabIndex={0} role="region" aria-label={kind === 'laptop' ? 'Screenshot, scrollable' : 'Phone screenshot, scrollable'}>{children}</div></div>;
}

/** A screenshot in a frame that scrolls, for the pictures that are not inside a device. */
function Scroller({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  return <div className={`lx-scroller ${className}`} tabIndex={0} role="region" aria-label="Screenshot, scrollable"><img src={src} alt={alt} /></div>;
}

export function LandingPage() {
  const { me } = useSession();
  const action = me ? { to: '/home', label: 'Open dashboard' } : { to: '/login', label: 'Sign in' };
  const demoProps = CONTACT_EMAIL ? { href: `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('SocietyHub demo')}` } : { href: '#demo' };

  const [navSolid, setNavSolid] = useState(false);
  const [menu, setMenu] = useState(false);
  const [tab, setTab] = useState(0);
  const heroWrap = useRef<HTMLDivElement>(null);
  const heroPhoto = useRef<HTMLDivElement>(null);
  const heroPhoto2 = useRef<HTMLDivElement>(null);
  const heroCopy = useRef<HTMLDivElement>(null);
  const heroCaption = useRef<HTMLDivElement>(null);
  const statement = useRef<HTMLParagraphElement>(null);

  useScroll((y) => {
    setNavSolid(y > 40);
    const wrap = heroWrap.current;
    if (wrap) {
      const span = wrap.offsetHeight - window.innerHeight;
      const p = clamp(y / Math.max(1, span));
      // A slow push in on the waterfront, then a dissolve to the tower in the evening light.
      if (heroPhoto.current) { heroPhoto.current.style.transform = `translate3d(0, ${-p * 4}%, 0) scale(${1.04 + p * 0.26})`; heroPhoto.current.style.opacity = String(1 - clamp((p - 0.5) / 0.3)); }
      if (heroPhoto2.current) { heroPhoto2.current.style.opacity = String(clamp((p - 0.5) / 0.3)); heroPhoto2.current.style.transform = `scale(${1.12 - p * 0.1})`; }
      if (heroCopy.current) { const k = clamp((p - 0.25) / 0.22); heroCopy.current.style.opacity = String(1 - k); heroCopy.current.style.transform = `translateY(${-k * 40}px)`; heroCopy.current.style.pointerEvents = k > 0.8 ? 'none' : 'auto'; }
      if (heroCaption.current) { const k = clamp((p - 0.62) / 0.2); heroCaption.current.style.opacity = String(k); heroCaption.current.style.transform = `translateY(${(1 - k) * 30}px)`; }
    }
    const st = statement.current;
    if (st) {
      const r = st.getBoundingClientRect();
      const p = clamp((window.innerHeight * 0.85 - r.top) / (window.innerHeight * 0.55 + r.height * 0.4));
      const spans = st.children;
      for (let i = 0; i < spans.length; i++) (spans[i] as HTMLElement).style.opacity = String(0.16 + 0.84 * clamp(p * (WORDS.length + 6) - i));
    }
  });
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);

  const [zone, setZone] = useState<Zone | null>(null);
  const frame = FRAMING[zone ?? 'all'];
  const info = zone ? ZONE_INFO[zone] : null;
  const chapters = useMemo(() => CHAPTERS, []);

  return (
    <div className="lx">
      <div className={`lx-nav${navSolid ? ' solid' : ''}${menu ? ' open' : ''}`} role="navigation" aria-label="Main">
        <Brand />
        <div className="lx-navlinks">
          <a href="#platform" onClick={() => setMenu(false)}>Platform</a>
          <a href="#explore" onClick={() => setMenu(false)}>Explore</a>
          <a href="#features" onClick={() => setMenu(false)}>Features</a>
          <a href="#security" onClick={() => setMenu(false)}>Security</a>
        </div>
        <Link className="lx-signin" to={action.to}>{action.label}</Link>
        <button type="button" className="lx-burger" aria-expanded={menu} aria-label={menu ? 'Close menu' : 'Open menu'} onClick={() => setMenu(!menu)}><i /><i /></button>
      </div>

      {/* Hero */}
      <div className="lx-hero" ref={heroWrap}>
        <div className="lx-hero-stick">
          <div className="lx-hero-photo" ref={heroPhoto} style={{ backgroundImage: `url(${lakeside})` }} role="img" aria-label="Apartment blocks on a calm waterfront in clear light" />
          <div className="lx-hero-photo two" ref={heroPhoto2} style={{ backgroundImage: `url(${tower})` }} aria-hidden="true" />
          <div className="lx-hero-shade" aria-hidden="true" />
          <div className="lx-hero-copy" ref={heroCopy}>
            <p className="lx-kicker">Society management platform</p>
            <h1>Better living begins with better management.</h1>
            <p className="lx-lede">One intelligent platform to connect residents, simplify society operations, and bring every aspect of community management together.</p>
            <div className="lx-actions">
              <a className="lx-btn solid" href="#platform">Discover the platform</a>
              <a className="lx-btn line" {...demoProps}>Schedule a demo</a>
            </div>
          </div>
          <div className="lx-hero-caption" ref={heroCaption}>
            <p>Towers, clubhouse, gate and parking.<br />Every part of the community, in one system.</p>
          </div>
          <a className="lx-scrollcue" href="#statement" aria-label="Scroll down"><span /></a>
        </div>
      </div>

      <section id="statement" className="lx-statement">
        <p className="lx-index">01 &nbsp;Platform</p>
        <p className="lx-big" ref={statement}>{WORDS.map((w, i) => <span key={i}>{w} </span>)}</p>
      </section>

      {/* Product */}
      <section id="platform" className="lx-product">
        <div className="lx-product-head">
          <Reveal as="p" className="lx-index light">02 &nbsp;The product</Reveal>
          <Reveal><h2>The platform, as it is today.</h2></Reveal>
          <Reveal delay={80}><p className="lx-sub">Real screens from the running product, shown with sample data. A platform owner looks after every society; each society’s admins, committee, treasurer, guards and residents see only their own.</p></Reveal>
        </div>
        <div className="lx-stage">
          <ol className="lx-tabs" role="tablist" aria-label="Product areas">
            {SHOWCASE.map((s, i) => (
              <li key={s.id}>
                <button type="button" role="tab" aria-selected={tab === i} className={tab === i ? 'on' : undefined} onClick={() => setTab(i)}>
                  <span className="n">{String(i + 1).padStart(2, '0')}</span>
                  <span className="t"><b>{s.label}</b><em>{s.title}</em></span>
                </button>
              </li>
            ))}
          </ol>
          <div className="lx-devices">
            <Device kind="laptop" resetKey={tab}>
              {SHOWCASE.map((s, i) => <img key={s.id} src={s.src} alt={i === tab ? `${s.label}: ${s.title}` : ''} aria-hidden={i !== tab} className={i === tab ? 'on' : undefined} />)}
            </Device>
            <div className="lx-phone-wrap"><Device kind="phone" resetKey={tab}><img src={tab % 2 ? mHome : mVisitors} alt="The resident’s view on a phone" /></Device><span className="lx-phone-note">Resident view</span></div>
            <p className="lx-caption" aria-live="polite">{SHOWCASE[tab]!.text}</p>
            <p className="lx-hint">Scroll the screen to see the whole page</p>
          </div>
        </div>
      </section>

      {/* Explore */}
      <section id="explore" className="lx-explore">
        <div className="lx-explore-head">
          <Reveal as="p" className="lx-index">03 &nbsp;Explore</Reveal>
          <Reveal><h2>Every part of the community, and what runs it.</h2></Reveal>
          <Reveal delay={80}><p className="lx-sub dark">Choose an area to see how the platform looks after it.</p></Reveal>
        </div>
        <div className="lx-explorer">
          <div className="lx-model">
            <div className="lx-model-photo" role="img" aria-label="Apartment blocks on a waterfront" style={{ backgroundImage: `url(${lakeside})`, transformOrigin: `${frame.x}% ${frame.y}%`, transform: `scale(${frame.z})` }} />
            <div className="lx-model-shade" aria-hidden="true" />
            <ol className="lx-zonechips" aria-label="Areas">
              {ZONES.map((z) => <li key={z}><button type="button" aria-pressed={zone === z} className={zone === z ? 'on' : undefined} onClick={() => setZone(zone === z ? null : z)}>{ZONE_INFO[z].name}</button></li>)}
            </ol>
            <p className="lx-photo-note">Illustrative photograph</p>
          </div>
          <div className="lx-panel" aria-live="polite">
            {info ? (
              <div key={zone} className="lx-panel-in">
                <p className="lx-index light">{info.name}</p>
                <h3>{info.title}</h3>
                <p className="lx-panel-lede">{info.text}</p>
                <ul>{info.points.map((p) => <li key={p}>{p}</li>)}</ul>
                <Scroller src={info.src} alt={info.alt} className="small" />
              </div>
            ) : (
              <div className="lx-panel-in">
                <p className="lx-index light">Overview</p>
                <h3>Six places. One set of records.</h3>
                <p className="lx-panel-lede">Select the towers, the clubhouse, the security entrance, the parking, the society office or the common facilities to see how the platform runs them.</p>
                <ol className="lx-zonelist">{ZONES.map((z, i) => <li key={z}><button type="button" onClick={() => setZone(z)}><span>{String(i + 1).padStart(2, '0')}</span>{ZONE_INFO[z].name}</button></li>)}</ol>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="lx-chapters">
        <div className="lx-chap-head">
          <Reveal as="p" className="lx-index">04 &nbsp;What it does</Reveal>
          <Reveal><h2>Eight things a society does, each done properly.</h2></Reveal>
        </div>

        <article className="lx-ch c1">
          <Reveal className="lx-ch-img"><img src={tower} alt="Apartment tower in evening light" /></Reveal>
          <Reveal className="lx-ch-text" delay={80}>
            <span className="lx-num">01</span><h3>{chapters[0]}</h3>
            <p>Societies, towers, flats, owners, tenants and administrators, each with exactly the access they need. Add them one by one or import a spreadsheet; residents can also join with a code, and the committee decides.</p>
            <dl className="lx-dl"><div><dt>Societies</dt><dd>Many, each fully separate</dd></div><div><dt>Property</dt><dd>Towers and flats</dd></div><div><dt>People</dt><dd>Owners, tenants, family</dd></div><div><dt>Roles</dt><dd>Six, plus the platform owner</dd></div></dl>
          </Reveal>
        </article>

        <article className="lx-ch c2">
          <Reveal className="lx-ch-text">
            <span className="lx-num">02</span><h3>{chapters[1]}</h3>
            <p>Monthly maintenance generated for every flat, by flat type, area or vehicle, with tax, due dates and a one-time late fee. Outstanding dues are visible the moment they arise.</p>
            <ol className="lx-steps"><li>Preview the month</li><li>Issue every bill at once</li><li>Send reminders</li><li>Watch collections arrive</li></ol>
          </Reveal>
          <Reveal className="lx-ch-wide" delay={80}><Scroller src={billing} alt="The billing page showing billed, collected and pending amounts" /></Reveal>
        </article>

        <article className="lx-ch c3">
          <Reveal className="lx-ch-text">
            <span className="lx-num">03</span><h3>{chapters[2]}</h3>
            <p>Residents pay online from their flat page. The treasurer records cash, cheques and bank transfers, and every payment is verified, applied to the oldest bill first and receipted.</p>
          </Reveal>
          <Reveal className="lx-ledger" delay={80}>
            <ul>
              <li><span>Online</span><b>Razorpay, using each society’s own keys</b></li>
              <li><span>Offline</span><b>Cash, cheque (with bounce) and bank transfer</b></li>
              <li><span>Receipts</span><b>A PDF for every payment</b></li>
              <li><span>Advances</span><b>Carried forward to the next bill</b></li>
              <li><span>Reports</span><b>Collection by month, on screen, CSV and PDF</b></li>
            </ul>
          </Reveal>
        </article>

        <article className="lx-ch c4">
          <div className="lx-c4-bg" style={{ backgroundImage: `url(${tower})` }} aria-hidden="true" />
          <Reveal className="lx-ch-text">
            <span className="lx-num">04</span><h3>{chapters[3]}</h3>
            <p>Nobody is let in unless a resident says yes. The guard sees the answer within seconds, and every entry and exit is recorded.</p>
          </Reveal>
          <ol className="lx-flow">
            {[['Announce', 'The resident names the visitor and gets a 6-digit code.'], ['Arrive', 'The guard checks them in by code, or logs someone at the gate.'], ['Approve', 'The flat allows or denies, live. After two minutes, the guard can call.'], ['Record', 'Entry, exit, parking and vehicle, all on the record.']].map(([t, d], i) => (
              <Reveal as="li" key={t} delay={i * 90}><span>{String(i + 1).padStart(2, '0')}</span><b>{t}</b><em>{d}</em></Reveal>
            ))}
          </ol>
          <Reveal className="lx-c4-shot" delay={100}><Scroller src={guard} alt="The guard desk" /></Reveal>
        </article>

        <article className="lx-ch c5">
          <Reveal className="lx-ch-text">
            <span className="lx-num">05</span><h3>{chapters[4]}</h3>
            <p>Say it once and reach the right people: everyone, one tower, one role or one flat, in the app and by email.</p>
          </Reveal>
          <ul className="lx-words">
            {[['Notices', 'Announcements, circulars, water and power updates, with an optional time to delete themselves.'], ['Events', 'RSVPs with guests, capacity counted, everyone told if it is cancelled.'], ['Polls', 'One vote per flat, until the poll closes.'], ['Groups', 'A group head looks after several societies from one place.']].map(([w, d]) => (
              <li key={w}><b>{w}</b><span>{d}</span></li>
            ))}
          </ul>
        </article>

        <article className="lx-ch c6">
          <Reveal className="lx-ch-wide"><Scroller src={property} alt="The flats list with type, area and who lives there" /></Reveal>
          <Reveal className="lx-ch-text" delay={80}>
            <span className="lx-num">06</span><h3>{chapters[5]}</h3>
            <p>Each flat’s type, area, owner or tenant, the people who live there, and the vehicles and parking that go with it, always current.</p>
            <p className="lx-note">Listings for sale and rent are on the roadmap, not in the product yet.</p>
          </Reveal>
        </article>

        <article className="lx-ch c7">
          <div className="lx-c7-bg" style={{ backgroundImage: `url(${lakeside})` }} aria-hidden="true" />
          <Reveal className="lx-ch-text">
            <span className="lx-num">07</span><h3>{chapters[6]}</h3>
            <p>Residents request the clubhouse or another facility for a date and time. The committee approves, bookings never overlap, and everyone can see what is coming up.</p>
          </Reveal>
          <Reveal className="lx-c7-shot" delay={80}><Device kind="laptop"><img className="on" src={clubhouse} alt="The bookings page" /></Device></Reveal>
        </article>

        <article className="lx-ch c8">
          <Reveal className="lx-ch-text">
            <span className="lx-num">08</span><h3>{chapters[7]}</h3>
            <p>The small things that keep a society orderly.</p>
          </Reveal>
          <div className="lx-cols">
            {[['Lost and found', 'Post what you lost or found, and mark it solved when it is back. The committee can step in.'], ['Blacklist', 'People and vehicles turned away at the gate, with the reason on record.'], ['Audit logs', 'What administrators did, and when, kept with the society.']].map(([t, d], i) => (
              <Reveal key={t} delay={i * 90} className="lx-col"><b>{t}</b><span>{d}</span></Reveal>
            ))}
          </div>
        </article>
      </section>

      {/* Trust */}
      <section id="security" className="lx-trust">
        <div className="lx-trust-head">
          <Reveal as="p" className="lx-index light">05 &nbsp;Why it gets easier</Reveal>
          <Reveal><h2>Less chasing. More clarity.</h2></Reveal>
        </div>
        <ol className="lx-benefits">
          {[['Centralised society management', 'People, flats, vehicles and records in one place.'], ['Better financial transparency', 'Every bill, payment and expense on the record.'], ['Simpler maintenance collection', 'Bills, reminders and receipts without the spreadsheet.'], ['A better resident experience', 'Their flat, bills, visitors and complaints, on a phone.'], ['Enhanced security', 'Entry only with a resident’s yes, and recorded.'], ['Efficient administration', 'Roles, approvals and tasks that move along.'], ['Clearer community communication', 'The right message to the right people.'], ['Administrative activity tracking', 'An audit log of what was done, and by whom.']].map(([t, d], i) => (
            <Reveal as="li" key={t} delay={(i % 2) * 70}><span>{String(i + 1).padStart(2, '0')}</span><b>{t}</b><em>{d}</em></Reveal>
          ))}
        </ol>
        <div className="lx-sec">
          <Reveal className="lx-sec-copy">
            <p className="lx-index light">Security</p>
            <h3>Built so that each person sees only their own part.</h3>
          </Reveal>
          <Reveal className="lx-sec-list" delay={80}>
            <div><b>Role-based access</b><span>Admin, treasurer, committee, resident, guard and staff each see what their role needs, and a platform owner oversees the platform.</span></div>
            <div><b>Secure authentication</b><span>Sign-in by invitation or committee-approved code, password reset by email, and a second security code for the platform owner.</span></div>
            <div><b>Separate societies</b><span>Each society’s data is kept apart, in the app and in the database.</span></div>
            <div><b>Audit logs</b><span>Important actions are recorded and stay with the society.</span></div>
          </Reveal>
        </div>
      </section>

      {/* Conversion */}
      <section id="demo" className="lx-final" style={{ backgroundImage: `url(${homes})` }}>
        <div className="lx-final-in">
          <Reveal><h2>Make your society smarter starting today.</h2></Reveal>
          <Reveal delay={80}><p>Bring your residents, management, maintenance, and community operations together on one intelligent platform.</p></Reveal>
          <Reveal delay={140} className="lx-actions">
            <a className="lx-btn solid light" {...demoProps}>Schedule a demo</a>
            <Link className="lx-btn line" to={action.to}>{action.label}</Link>
            {!me && <Link className="lx-btn line" to="/join">Join with a code</Link>}
          </Reveal>
          {!CONTACT_EMAIL && <p className="lx-final-note">Already part of a society? Sign in, or join with the code your committee gave you.</p>}
        </div>
      </section>

      <footer className="lx-foot">
        <div className="lx-foot-top">
          <div><Brand /><p>For apartment buildings and housing societies.</p></div>
          <div className="lx-foot-links" role="navigation" aria-label="Footer">
            <a href="#platform">Platform</a><a href="#explore">Explore</a><a href="#features">Features</a><a href="#security">Security</a>
          </div>
          <div className="lx-foot-links" role="navigation" aria-label="Account">
            <Link to="/login">Sign in</Link><Link to="/join">Join with a code</Link><a {...demoProps}>Schedule a demo</a>
          </div>
        </div>
        <p className="lx-foot-end">© {new Date().getFullYear()} SocietyHub</p>
      </footer>
    </div>
  );
}
