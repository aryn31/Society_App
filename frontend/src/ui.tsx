import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Building2 } from 'lucide-react';
import { Link } from 'react-router';
import { api, ApiError } from './api';

export const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export const formatDateTime = (value: string) =>
  new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

export const Logo = () => (
  <span className="logo" aria-hidden="true"><Building2 size={18} /></span>
);

/** The product name; always leads to the public landing page. */
export const Brand = ({ className = '' }) => (
  <Link to="/" className={`brand ${className}`}><Logo /> SocietyHub</Link>
);

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('');

export function Person({ name, sub }: { name: string; sub?: string }) {
  return (
    <span className="person">
      <span className="avatar" aria-hidden="true">{initials(name)}</span>
      <span><strong>{name}</strong>{sub && <small>{sub}</small>}</span>
    </span>
  );
}

export function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="card stat">
      <span className="stat-icon" aria-hidden="true">{icon}</span>
      <span><small>{label}</small><strong>{value}</strong></span>
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  const details = error instanceof ApiError ? error.details : [];
  return (
    <div className="note error" role="alert">
      {(error as Error).message}
      {details.length > 0 && <ul>{details.map((d) => <li key={d}>{d}</li>)}</ul>}
    </div>
  );
}

export const Badge = ({ value }: { value: string }) => <span className={`badge ${value}`}>{value}</span>;

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** Submits once at a time and shows the failure next to the form. */
export function Form(props: {
  submit: (data: Record<string, string>, form: HTMLFormElement) => Promise<void>;
  button: string;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError(null);
    try {
      await props.submit(Object.fromEntries(new FormData(form)) as Record<string, string>, form);
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={onSubmit}>
      {props.children}
      <ErrorNote error={error} />
      <button className="primary" disabled={busy}>{busy ? 'Please wait…' : props.button}</button>
    </form>
  );
}

/** Asks for a second click before doing something that cannot be undone. */
export function ConfirmButton({ label, confirm, run }: { label: string; confirm: string; run: () => Promise<void> }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function click() {
    if (!armed) return setArmed(true);
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
      setArmed(false);
    }
  }
  return (
    <>
      <button className={armed ? 'danger' : ''} disabled={busy} onClick={click} onBlur={() => setArmed(false)}>
        {armed ? confirm : label}
      </button>
      {error && <span className="inline-error" role="alert">{error}</span>}
    </>
  );
}

/** Loads one resource; reload() fetches it again. */
export function useLoad<T>(path: string) {
  const [state, setState] = useState<{ path: string; data: T } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    // An empty path means there is nothing to load yet.
    if (!path) return;
    let current = true;
    setError(null);
    api<T>(path).then(
      (data) => current && setState({ path, data }),
      (cause) => current && setError(cause),
    );
    return () => {
      current = false;
    };
  }, [path, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  // Never show what was loaded for a different path.
  return { data: state?.path === path ? state.data : undefined, error, reload };
}

export const formatMoney = (paise: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(paise / 100);

const PAGE = 50;

export function usePaged<T>(path: string) {
  const [state, setState] = useState<{ rows: T[]; more: boolean } | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    setError(null);
    // One extra row tells us whether there is a next page.
    api<T[]>(`${path}${path.includes('?') ? '&' : '?'}limit=${PAGE + 1}&offset=${offset}`).then(
      (rows) => current && setState({ rows: rows.slice(0, PAGE), more: rows.length > PAGE }),
      (cause) => current && setError(cause),
    );
    return () => {
      current = false;
    };
  }, [path, offset, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { rows: state?.rows, more: state?.more ?? false, offset, setOffset, error, reload };
}

export function Table<T extends { id: string }>(props: {
  list: ReturnType<typeof usePaged<T>>;
  columns: [string, (row: T) => ReactNode][];
  empty: string;
}) {
  const { rows, more, offset, setOffset, error } = props.list;
  return (
    <div className="card">
      <ErrorNote error={error} />
      {!rows && !error && <p className="muted">Loading…</p>}
      {rows?.length === 0 && <p className="muted">{props.empty}</p>}
      {rows && rows.length > 0 && (
        <div className="scroll">
          <table>
            <thead>
              <tr>{props.columns.map(([title]) => <th key={title}>{title}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>{props.columns.map(([title, cell]) => <td key={title}>{cell(row)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(offset > 0 || more) && (
        <div className="pager">
          <button disabled={offset === 0} onClick={() => setOffset(offset - PAGE)}>Previous</button>
          <button disabled={!more} onClick={() => setOffset(offset + PAGE)}>Next</button>
        </div>
      )}
    </div>
  );
}

/** Paired bars per period: what was billed, and what came in. */
export function BarChart({ data, labels }: { data: { label: string; a: number; b?: number }[]; labels: [string, string?] }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b ?? 0]));
  const W = 560, H = 160, pad = 24, slot = (W - pad) / data.length;
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H + 24}`} role="img" aria-label={`${labels[0]}${labels[1] ? ` and ${labels[1]}` : ''} by month`}>
        <line x1={pad} x2={W} y1={H} y2={H} stroke="var(--line)" />
        {data.map((d, i) => {
          const x = pad + i * slot;
          const bar = (v: number, dx: number, fill: string, name: string) => (
            <rect x={x + dx} y={H - (v / max) * (H - 10)} width={slot * 0.3} height={(v / max) * (H - 10)} rx={3} fill={fill}>
              <title>{`${d.label} · ${name}: ${formatMoney(v)}`}</title>
            </rect>
          );
          return (
            <g key={d.label}>
              {d.b !== undefined && bar(d.b, slot * 0.14, 'var(--accent)', labels[1] ?? '')}
              {bar(d.a, d.b !== undefined ? slot * 0.46 : slot * 0.3, d.b !== undefined ? '#c7d2fe' : 'var(--accent)', labels[0])}
              <text x={x + slot * 0.4} y={H + 16} textAnchor="middle" fontSize="11" fill="var(--muted)">{d.label}</text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        {labels[1] && <span><i style={{ background: 'var(--accent)' }} />{labels[1]}</span>}
        <span><i style={{ background: labels[1] ? '#c7d2fe' : 'var(--accent)' }} />{labels[0]}</span>
      </figcaption>
    </figure>
  );
}

export const monthLabel = (period: string) =>
  new Date(`${period.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' });
