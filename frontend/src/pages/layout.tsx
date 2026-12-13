import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { useSession } from '../session';

export function Layout(props: {
  area: 'platform' | 'society';
  subtitle: string;
  links: [string, string][];
  later?: string[];
  children: ReactNode;
}) {
  const { me, signOut } = useSession();
  const areas = (me?.societies.length ?? 0) + (me?.platformOwner ? 1 : 0);
  return (
    <div className={`shell ${props.area}`}>
      <aside>
        <p className="brand">SocietyHub</p>
        <p className="subtitle">{props.subtitle}</p>
        <nav>
          {props.links.map(([to, label]) => <NavLink key={to} to={to} end>{label}</NavLink>)}
          {props.later?.map((label) => (
            <span key={label} className="later">{label} <small>later</small></span>
          ))}
        </nav>
        <div className="account">
          <span>{me?.name}</span>
          {areas > 1 && <Link to="/choose">Switch</Link>}
          <button onClick={() => void signOut()}>Sign out</button>
        </div>
      </aside>
      <main>{props.children}</main>
    </div>
  );
}
