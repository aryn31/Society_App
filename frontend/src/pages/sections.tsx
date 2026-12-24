import { NavLink } from 'react-router';
import { useSociety } from './society';

/** Pages that share one menu entry show their siblings as tabs along the top. */
function SectionTabs({ label, tabs }: { label: string; tabs: [to: string, label: string][] }) {
  return (
    <div className="tabs" role="navigation" aria-label={label}>
      {tabs.map(([to, text]) => (
        <NavLink key={to} to={to} end className={({ isActive }) => (isActive ? 'active' : undefined)}>{text}</NavLink>
      ))}
    </div>
  );
}

export function PropertyTabs() {
  const { path } = useSociety();
  return <SectionTabs label="Property" tabs={[[`${path}/property`, 'Flats'], [`${path}/towers`, 'Towers']]} />;
}

export function NeighbourTabs() {
  const { path } = useSociety();
  return <SectionTabs label="Neighbours" tabs={[[`${path}/listings`, 'Marketplace'], [`${path}/lost-found`, 'Lost & found']]} />;
}
