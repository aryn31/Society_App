import {
  ArrowRight, Building2, FileClock, KeyRound, Megaphone, MessageSquareWarning, Receipt,
  ShieldCheck, Users, Wrench,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import countryside from '../assets/countryside.jpg';
import lakeside from '../assets/lakeside.jpg';
import tower from '../assets/tower.jpg';
import { useSession } from '../session';
import { Brand } from '../ui';

// Only what the product does today is marked available. Keep this honest as modules ship.
const FEATURES = [
  { icon: Users, title: 'Members and roles', text: 'Invite your committee, residents, guards and staff. Each sees only what their role allows.', ready: true },
  { icon: FileClock, title: 'Records that stay', text: 'Invitations, removals and other key actions are logged and stay with the society when the committee changes.', ready: true },
  { icon: Building2, title: 'Flats and residents', text: 'Towers, flats, owners, tenants, family and vehicles, added one by one or from a spreadsheet.', ready: true },
  { icon: Receipt, title: 'Maintenance bills', text: 'Monthly bills, late fees, online or cash payments and receipts.', ready: false },
  { icon: MessageSquareWarning, title: 'Complaints', text: 'Raise with photos, assign to someone and follow the status.', ready: false },
  { icon: Wrench, title: 'Repairs and upkeep', text: 'Reminders before lift, pump and generator servicing is due.', ready: false },
  { icon: Megaphone, title: 'Notices and visitors', text: 'Alerts on residents’ phones and visitor approval from the gate.', ready: false },
];

const PEOPLE = [
  ['Committee', 'Run the society’s daily work from one place.'],
  ['Residents', 'See your flat, add family and vehicles and, later, pay bills and raise complaints.'],
  ['Security guards', 'A simple gate screen for visitors and deliveries (coming soon).'],
  ['Staff', 'See and update the jobs given to you (coming soon).'],
];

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
        <Link className="button light" to={action.to}>{action.label}</Link>
      </nav>
      <div className="land-hero" style={{ backgroundImage: `url(${lakeside})` }}>
        <div className="land-wrap">
          <h1>One system to run a residential society</h1>
          <p>
            SocietyHub is being built to replace paper registers, spreadsheets and crowded chat groups
            for apartment buildings and housing societies.
          </p>
          <div className="land-actions">
            <Link className="button light" to={action.to}>{action.label}<ArrowRight size={18} aria-hidden="true" /></Link>
            <a className="button ghost" href="#features">See what it does</a>
          </div>
        </div>
      </div>

      <section id="features" className="land-wrap">
        <h2>What it does</h2>
        <p className="muted">Members, flats and residents are ready today. The rest is on the way.</p>
        <div className="features">
          {FEATURES.map(({ icon: Icon, title, text, ready }) => (
            <article key={title} className="card">
              <span className="stat-icon" aria-hidden="true"><Icon size={20} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
              <span className={`badge ${ready ? 'active' : ''}`}>{ready ? 'available now' : 'coming soon'}</span>
            </article>
          ))}
        </div>
      </section>

      <section id="people" className="land-wrap land-split">
        <img src={tower} alt="An apartment building in evening light" loading="lazy" />
        <div>
          <h2>Made for everyone in the building</h2>
          <ul className="people">
            {PEOPLE.map(([who, what]) => (
              <li key={who}><strong>{who}</strong><span>{what}</span></li>
            ))}
          </ul>
          <h2>Keeping information safe</h2>
          <ul className="safety">
            <li><Building2 size={18} aria-hidden="true" />Each society’s data is kept separate.</li>
            <li><ShieldCheck size={18} aria-hidden="true" />People see only what their role allows.</li>
            <li><KeyRound size={18} aria-hidden="true" />Access is by invitation or committee approval.</li>
          </ul>
        </div>
      </section>

      <section className="land-close" style={{ backgroundImage: `url(${countryside})` }}>
        <div>
          <h2>Already invited?</h2>
          <p>Open the link in your invitation email to set a password, or sign in.</p>
          <Link className="button light" to={action.to}>{action.label}</Link>
        </div>
      </section>

      <footer className="land-wrap"><Brand /><span className="muted">For apartment buildings and housing societies.</span></footer>
    </div>
  );
}
