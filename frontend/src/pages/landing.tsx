import {
  ArrowRight, Building2, CalendarDays, Car, DoorOpen, FileClock, KeyRound, MessageSquareWarning, Network, Receipt,
  PackageSearch, ShieldCheck, Wallet, Wrench, type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import countryside from '../assets/countryside.jpg';
import lakeside from '../assets/lakeside.jpg';
import tower from '../assets/tower.jpg';
import { useSession } from '../session';
import { Brand } from '../ui';

// Only what the product does today. Keep this honest: if it is not built, it goes under "on the way".
const FEATURES: { icon: LucideIcon; title: string; text: string; tone: string }[] = [
  { icon: Building2, title: 'Flats and residents', text: 'Towers, flats, owners, tenants, family and vehicles, added one by one or imported from a spreadsheet.', tone: 'teal' },
  { icon: Receipt, title: 'Bills and payments', text: 'Monthly maintenance bills with late fees, online payment, cash and cheque, PDF receipts and a collection report.', tone: 'green' },
  { icon: MessageSquareWarning, title: 'Complaints', text: 'Numbered, assigned to the right person, tracked to the end, and rated by the resident when closed.', tone: 'rose' },
  { icon: DoorOpen, title: 'Gate and visitors', text: 'Residents announce guests with a code. Guards see answers live, call the flat if nobody replies, and check vehicles.', tone: 'rose' },
  { icon: Wrench, title: 'Repairs and upkeep', text: 'Lifts, pumps and generators on a schedule, jobs with costs, and reminders before service is due.', tone: 'blue' },
  { icon: Wallet, title: 'Accounts', text: 'Expenses, vendor dues, monthly budgets and an income and expense report you can download.', tone: 'green' },
  { icon: CalendarDays, title: 'Community', text: 'Events with RSVPs, polls with one vote per flat, facility bookings with no clashes, notices and documents.', tone: 'saffron' },
  { icon: PackageSearch, title: 'Lost and found', text: 'Report what you lost or found, and keep an emergency contacts page everyone can reach in a tap.', tone: 'plum' },
  { icon: Network, title: 'Groups of societies', text: 'One person can head a group: add societies, look after their admins and see all activity in one place.', tone: 'teal' },
];

const PEOPLE = [
  ['Committee and admin', 'Run the society from one place and see what needs attention today.'],
  ['Treasurer', 'Bills, payments, expenses and budgets, without the spreadsheets.'],
  ['Residents', 'Your flat, your bills, your visitors, complaints, bookings, polls and lost property, on your phone.'],
  ['Security guards', 'A desk made for the gate: who is waiting, who is allowed, who is inside.'],
  ['Staff', 'See the jobs and complaints given to you, and move them along.'],
  ['Group heads', 'Oversee every society in your group without signing in to each one.'],
];

const STEPS = [
  ['1', 'Set up the society', 'The platform team creates it and invites the first admin by email.'],
  ['2', 'Add flats and people', 'Type them in, or import a spreadsheet. Residents can also join with a code, and the committee approves.'],
  ['3', 'Run it day to day', 'Bills go out, complaints get answered, visitors get approved, and everything is recorded.'],
];

/** Fades a block in when it scrolls into view. Without scripting or with reduced motion, it is simply there. */
function Reveal({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const watch = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) { setSeen(true); watch.disconnect(); }
    }, { threshold: 0.15 });
    watch.observe(el);
    return () => watch.disconnect();
  }, [seen]);
  return <div ref={ref} className={`reveal${seen ? ' in' : ''} ${className}`}>{children}</div>;
}

export function LandingPage() {
  const { me } = useSession();
  // The header is clear over the photo and turns solid once the page moves.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  const action = me
    ? { to: '/home', label: 'Open dashboard' }
    : { to: '/login', label: 'Sign in' };
  return (
    <div className="landing">
      <nav className={`land-nav ${scrolled ? 'scrolled' : ''}`} aria-label="Main">
        <Brand />
        <a href="#features">Features</a>
        <a href="#people">Who it’s for</a>
        <a href="#how">How it works</a>
        <Link className="button light" to={action.to}>{action.label}</Link>
      </nav>
      <div className="land-hero" style={{ backgroundImage: `url(${lakeside})` }}>
        <div className="land-wrap">
          <p className="land-eyebrow">For apartment buildings and housing societies</p>
          <h1>One system to run a residential society</h1>
          <p>
            Bills, complaints, visitors, repairs, notices and more, in one place. Everyone sees what their
            role needs, and nothing gets lost in a chat group.
          </p>
          <div className="land-actions">
            <Link className="button light" to={action.to}>{action.label}<ArrowRight size={18} aria-hidden="true" /></Link>
            {!me && <Link className="button ghost" to="/join">Join with a code</Link>}
            <a className="button ghost" href="#features">See what it does</a>
          </div>
          <ul className="land-chips" aria-label="What it covers">
            {['Bills', 'Complaints', 'Visitors', 'Repairs', 'Notices', 'Accounts', 'Events', 'Parking'].map((c) => <li key={c}>{c}</li>)}
          </ul>
        </div>
      </div>

      <section id="features" className="land-wrap">
        <Reveal>
          <h2>Everything a society does, in one place</h2>
          <p className="muted">All of this works today.</p>
        </Reveal>
        <div className="features">
          {FEATURES.map(({ icon: Icon, title, text, tone }, i) => (
            <Reveal key={title} className="feature-cell">
              <article className="card" style={{ transitionDelay: `${(i % 3) * 70}ms` }}>
                <span className={`feature-icon ${tone}`} aria-hidden="true"><Icon size={22} /></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            </Reveal>
          ))}
        </div>
        <p className="land-note"><strong>On the way:</strong> photos and files on complaints and documents, push notifications to phones, and a resident mobile app.</p>
      </section>

      <section id="how" className="land-wrap">
        <Reveal>
          <h2>Up and running in three steps</h2>
        </Reveal>
        <ol className="steps">
          {STEPS.map(([n, title, text]) => (
            <li key={n}><Reveal><span className="step-number">{n}</span><h3>{title}</h3><p>{text}</p></Reveal></li>
          ))}
        </ol>
      </section>

      <section id="people" className="land-wrap land-split">
        <Reveal><img src={tower} alt="An apartment building in evening light" loading="lazy" /></Reveal>
        <Reveal>
          <h2>Made for everyone in the building</h2>
          <ul className="people">
            {PEOPLE.map(([who, what]) => (
              <li key={who}><strong>{who}</strong><span>{what}</span></li>
            ))}
          </ul>
          <h2>Keeping information safe</h2>
          <ul className="safety">
            <li><Building2 size={18} aria-hidden="true" />Each society’s data is kept separate, in the app and in the database.</li>
            <li><ShieldCheck size={18} aria-hidden="true" />People see only what their role allows.</li>
            <li><KeyRound size={18} aria-hidden="true" />Access is by invitation or committee approval.</li>
            <li><FileClock size={18} aria-hidden="true" />Important actions are recorded and stay with the society.</li>
            <li><Car size={18} aria-hidden="true" />Visitors are let in only after a resident says yes.</li>
          </ul>
        </Reveal>
      </section>

      <section className="land-close" style={{ backgroundImage: `url(${countryside})` }}>
        <Reveal>
          <h2>Ready to get started?</h2>
          <p>Open the link in your invitation email to set a password, join with your society’s code, or sign in.</p>
          <div className="land-actions centered">
            <Link className="button light" to={action.to}>{action.label}</Link>
            {!me && <Link className="button ghost" to="/join">Join with a code</Link>}
          </div>
        </Reveal>
      </section>

      <footer className="land-wrap"><Brand /><span className="muted">For apartment buildings and housing societies.</span></footer>
    </div>
  );
}
