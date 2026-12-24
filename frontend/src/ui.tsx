import { Children, Fragment, isValidElement, useCallback, useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { BarChart3, Building2, Check, Inbox, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { api, ApiError } from './api';

export const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export const formatDateTime = (value: string) =>
  new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

/** Nothing here yet: an icon, a kind sentence, and (optionally) the next step. Takes the colour of its section. */
export function Empty(props: { icon?: LucideIcon; emoji?: string; title: string; hint?: string; children?: ReactNode }) {
  const Glyph = props.icon ?? Inbox;
  return (
    <div className="empty">
      {props.emoji
        ? <span className="empty-emoji" aria-hidden="true">{props.emoji}</span>
        : <span className="empty-icon"><Glyph size={24} aria-hidden="true" /></span>}
      <strong>{props.title}</strong>
      {props.hint && <p>{props.hint}</p>}
      {props.children}
    </div>
  );
}

export const Logo = () => (
  <span className="logo" aria-hidden="true"><Building2 size={18} /></span>
);

/** The product name; always leads to the public landing page. */
export const Brand = ({ className = '' }) => (
  <Link to="/" className={`brand ${className}`}><Logo /> SocietyHub</Link>
);

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('');

/** The same person always gets the same colour, so a list of people is easy to scan. */
const AVATARS = [['#fdefd8', '#a8620c'], ['#e1f1f0', '#0f6e78'], ['#e3f3ea', '#2e8a58'], ['#fbe8e5', '#b8453c'], ['#f0e7f5', '#7a4a93'], ['#e4edf8', '#3a72b3']] as const;
export const avatarColors = (name: string) => {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = AVATARS[hash % AVATARS.length]!;
  return { background: bg, color: fg };
};

export function Person({ name, sub }: { name: string; sub?: string }) {
  return (
    <span className="person">
      <span className="avatar" style={avatarColors(name)} aria-hidden="true">{initials(name)}</span>
      <span><strong>{name}</strong>{sub && <small>{sub}</small>}</span>
    </span>
  );
}

const reducedMotion = () => typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A whole number that counts up to its value when it appears, unless the person asked for less motion. */
function CountUp({ to }: { to: number }) {
  const [shown, setShown] = useState(() => (reducedMotion() ? to : 0));
  useEffect(() => {
    if (reducedMotion()) { setShown(to); return; }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 700);
      setShown(Math.round(to * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return <>{shown}</>;
}

export function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="card stat">
      <span className="stat-icon" aria-hidden="true">{icon}</span>
      <span><small>{label}</small><strong>{typeof value === 'number' && Number.isInteger(value) ? <CountUp to={value} /> : value}</strong></span>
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

/** Grey placeholder shapes while something loads, so the page does not jump when it arrives. */
export function Skeleton({ rows = 3, height = '1.1rem' }: { rows?: number; height?: string }) {
  return (
    <div className="skeleton-list" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <span key={i} className="skeleton" style={{ height, width: `${92 - (i % 3) * 14}%` }} />)}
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

// --- Small messages that confirm something worked ---------------------------------------------------

interface ToastItem { id: number; text: string; celebrate: boolean }
const toastListeners = new Set<(items: ToastItem[]) => void>();
let toastItems: ToastItem[] = [];
let toastId = 0;

/** Good news worth a little confetti: something was created, started, joined or voted on. */
const CELEBRATE = /created|started|going|posted|published|vote recorded/i;

/** Shows a short "it worked" message in the corner for a few seconds. Happy news gets a burst of confetti. */
export function toast(text: string, options: { celebrate?: boolean } = {}) {
  const item = { id: ++toastId, text, celebrate: options.celebrate ?? CELEBRATE.test(text) };
  toastItems = [...toastItems, item];
  toastListeners.forEach((l) => l(toastItems));
  window.setTimeout(() => {
    toastItems = toastItems.filter((t) => t.id !== item.id);
    toastListeners.forEach((l) => l(toastItems));
  }, 3500);
}

const CONFETTI = ['🎉', '✨', '🎊', '⭐', '💫', '🌟'];
/** Pieces that fly out from the message. Each toast gets its own spread, the same on every render. */
function Confetti({ seed }: { seed: number }) {
  const pieces = Array.from({ length: 12 }, (_, i) => {
    const turn = (i / 12) * Math.PI * 2 + ((seed * 7 + i * 13) % 10) / 20;
    const far = 46 + ((seed * 11 + i * 17) % 38);
    return { e: CONFETTI[i % CONFETTI.length]!, x: Math.round(Math.cos(turn) * far), y: Math.round(Math.sin(turn) * far * 0.8 - 14), r: ((seed + i * 53) % 90) - 45, d: (i % 4) * 40 };
  });
  return (
    <span className="confetti" aria-hidden="true">
      {pieces.map((p, i) => <i key={i} style={{ '--x': `${p.x}px`, '--y': `${p.y}px`, '--r': `${p.r}deg`, animationDelay: `${p.d}ms` } as CSSProperties}>{p.e}</i>)}
    </span>
  );
}

/** Mounted once at the top of the app. */
export function Toasts() {
  const [items, setItems] = useState<ToastItem[]>(toastItems);
  useEffect(() => {
    toastListeners.add(setItems);
    return () => { toastListeners.delete(setItems); };
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="toast"><Check size={16} aria-hidden="true" />{t.text}{t.celebrate && <Confetti seed={t.id} />}</div>
      ))}
    </div>
  );
}

const QUIET = new Set(['Sign in', 'Send reset link', 'Email me a code', 'Accept invitation', 'Save password', 'Check vehicle', 'Check in', 'Pay another amount']);
/** "Add tower" becomes "Tower added", "Save changes" becomes "Saved". */
const doneText = (label: string): string => {
  const [verb, ...rest] = label.split(' ');
  const thing = rest.join(' ');
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  if (verb === 'Add' || verb === 'Create' || verb === 'Send' || verb === 'Register' || verb === 'Record') {
    const past = { Add: 'added', Create: 'created', Send: 'sent', Register: 'registered', Record: 'recorded' }[verb];
    return thing ? `${cap(thing)} ${past}` : 'Added';
  }
  if (verb === 'Save') return 'Saved';
  if (verb === 'Post') return 'Posted';
  if (verb === 'Publish') return 'Published';
  if (verb === 'Reply') return 'Reply sent';
  if (verb === 'Resolve') return 'Resolved';
  if (verb === 'Start') return thing ? `${cap(thing)} started` : 'Started';
  if (verb === 'Ask') return 'The flat has been asked';
  return 'Done';
};

/** Submits once at a time and shows the failure next to the form; a short message confirms it worked. */

export function Form(props: {
  submit: (data: Record<string, string>, form: HTMLFormElement) => Promise<void>;
  button: string;
  /** What the confirmation says. Defaults to one made from the button's label. */
  success?: string;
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
      if (props.success || !QUIET.has(props.button)) toast(props.success ?? doneText(props.button));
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
      toast('Done');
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
      {!rows && !error && <Skeleton rows={4} height="1.6rem" />}
      {rows?.length === 0 && <Empty emoji="📭" title={props.empty} />}
      {rows && rows.length > 0 && (
        <div className="scroll">
          <table className="stack">
            <thead>
              <tr>{props.columns.map(([title]) => <th key={title}>{title}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>{props.columns.map(([title, cell]) => <td key={title} data-label={title}>{cell(row)}</td>)}</tr>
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

/** "₹12.5L", "₹40k": short enough for an axis. Amounts are in paise. */
export const compactMoney = (paise: number): string => {
  const rupees = paise / 100;
  const trim = (n: number) => String(Number(n.toFixed(1)));
  if (rupees >= 1e7) return `₹${trim(rupees / 1e7)}Cr`;
  if (rupees >= 1e5) return `₹${trim(rupees / 1e5)}L`;
  if (rupees >= 1e3) return `₹${trim(rupees / 1e3)}k`;
  return `₹${Math.round(rupees)}`;
};

/** The top of the axis and the gap between its lines, chosen so the numbers on it are round. */
const niceScale = (max: number, lines = 4) => {
  const raw = max / lines;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((m) => m >= raw)!;
  return { step, top: step * Math.ceil(max / step) };
};

/** A bar with a rounded top and a flat bottom. */
const barPath = (x: number, y: number, w: number, h: number) => {
  const r = Math.min(6, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
};

export interface ChartPoint { label: string; /** Shown in the tooltip, such as "October 2026". */ full?: string; a: number; b?: number }

/**
 * Bars per period: one series, or two side by side (what was billed, and what came in). Money in paise.
 * It measures the space it is given, so text stays readable on a phone, and the details show on hover or focus.
 */
export function BarChart({ data, labels }: { data: ChartPoint[]; labels: [string, string?] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.floor(entry!.contentRect.width))));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const two = data.some((d) => d.b !== undefined);
  const max = Math.max(0, ...data.flatMap((d) => [d.a, d.b ?? 0]));
  if (max === 0) {
    return <Empty icon={BarChart3} title="Nothing to chart yet" hint="The bars appear once the first bills are issued." />;
  }

  const H = 232, top = 16, bottom = 32, left = 52, right = 8;
  const plotW = width - left - right, plotH = H - top - bottom;
  const { step, top: ceiling } = niceScale(max);
  const ticks = Array.from({ length: Math.round(ceiling / step) + 1 }, (_, i) => i * step);
  const y = (v: number) => top + plotH - (v / ceiling) * plotH;
  const slot = plotW / data.length;
  const barW = Math.min(34, slot * (two ? 0.3 : 0.46));
  const gap = 5;
  const groupW = two ? barW * 2 + gap : barW;
  const colors = { a: two ? 'var(--bar-billed)' : 'var(--accent)', b: 'var(--accent)' };

  const totalA = data.reduce((n, d) => n + d.a, 0);
  const totalB = data.reduce((n, d) => n + (d.b ?? 0), 0);
  const rate = (a: number, b: number) => (a > 0 ? Math.round((b / a) * 100) : null);
  const overall = two ? rate(totalA, totalB) : null;
  const tip = hover === null ? null : data[hover]!;
  const tipRate = tip && two ? rate(tip.a, tip.b ?? 0) : null;
  const tipLeft = hover === null ? 0 : Math.min(width - 84, Math.max(84, left + (hover + 0.5) * slot));
  const tipTop = tip ? Math.max(86, y(Math.max(tip.a, tip.b ?? 0)) - 10) : 0;

  return (
    <figure className="chart">
      {two && overall !== null && (
        <p className="chart-summary"><strong>{overall}%</strong> collected<small>{compactMoney(totalB)} of {compactMoney(totalA)} billed</small></p>
      )}
      <div className="chart-plot" ref={box}>
        <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} aria-hidden="true">
          {ticks.map((t) => (
            <g key={t}>
              <line className="chart-grid" x1={left} x2={width - right} y1={y(t)} y2={y(t)} />
              <text className="chart-axis" x={left - 8} y={y(t) + 4} textAnchor="end">{t === 0 ? '₹0' : compactMoney(t)}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const x0 = left + i * slot + (slot - groupW) / 2;
            const bar = (v: number, x: number, fill: string, k: number) => v > 0 && (
              <path className="bar" d={barPath(x, y(v), barW, y(0) - y(v))} fill={fill} style={{ animationDelay: `${i * 60 + k * 40}ms` }} />
            );
            const last = i === data.length - 1;
            return (
              <g key={`${d.label}${i}`} className={hover === i ? 'chart-slot on' : 'chart-slot'}>
                <rect className="slot-band" x={left + i * slot + 2} y={top} width={slot - 4} height={plotH} rx={8} />
                {bar(d.a, x0, colors.a, 0)}
                {two && bar(d.b ?? 0, x0 + barW + gap, colors.b, 1)}
                <text className={`chart-month${last ? ' now' : ''}`} x={left + (i + 0.5) * slot} y={H - 10} textAnchor="middle">{d.label}</text>
                <rect
                  className="slot-hit" x={left + i * slot} y={top} width={slot} height={plotH + bottom} tabIndex={0}
                  aria-label={`${d.full ?? d.label}: ${labels[0]} ${formatMoney(d.a)}${two ? `, ${labels[1]} ${formatMoney(d.b ?? 0)}` : ''}`}
                  onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                />
              </g>
            );
          })}
        </svg>
        {tip && (
          <div className="chart-tip" style={{ left: tipLeft, top: tipTop }} role="tooltip">
            <strong>{tip.full ?? tip.label}</strong>
            <span><i style={{ background: colors.a }} />{labels[0]}<b>{formatMoney(tip.a)}</b></span>
            {two && <span><i style={{ background: colors.b }} />{labels[1]}<b>{formatMoney(tip.b ?? 0)}</b></span>}
            {tipRate !== null && <em>{tipRate}% of what was billed</em>}
          </div>
        )}
      </div>
      <figcaption>
        <span><i style={{ background: colors.a }} />{labels[0]}</span>
        {two && labels[1] && <span><i style={{ background: colors.b }} />{labels[1]}</span>}
      </figcaption>
      <table className="sr-only">
        <caption>{labels[0]}{two ? ` and ${labels[1]}` : ''} by month</caption>
        <thead><tr><th>Month</th><th>{labels[0]}</th>{two && <th>{labels[1]}</th>}</tr></thead>
        <tbody>{data.map((d, i) => <tr key={i}><td>{d.full ?? d.label}</td><td>{formatMoney(d.a)}</td>{two && <td>{formatMoney(d.b ?? 0)}</td>}</tr>)}</tbody>
      </table>
    </figure>
  );
}

/** "October 2026". */
export const monthFull = (period: string) =>
  new Date(`${period.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export const monthLabel = (period: string) =>
  new Date(`${period.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' });

const textOf = (node: ReactNode): string =>
  Children.toArray(node).map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : isValidElement(c) ? textOf((c.props as { children?: ReactNode }).children) : '')).join('');

/** The <option> elements in children, looking inside fragments and arrays. */
const optionsOf = (node: ReactNode): ReactNode[] =>
  Children.toArray(node).flatMap((c) =>
    isValidElement(c) && c.type === Fragment ? optionsOf((c.props as { children?: ReactNode }).children) : [c]);

/**
 * A dropdown with a styled list, used instead of the browser's own. It is written like a
 * <select>: <option> children, name, value or defaultValue, required, and onChange(e.target.value).
 * The <option>s must be direct children (or inside fragments and arrays). A custom component that renders
 * options is not seen, so the dropdown would start empty: call such a helper as a function instead.
 */
export function Select(props: {
  name?: string;
  value?: string;
  defaultValue?: string;
  required?: boolean;
  disabled?: boolean;
  'aria-label'?: string;
  onChange?: (event: { target: { value: string } }) => void;
  children: ReactNode;
}) {
  const options = optionsOf(props.children).flatMap((c) =>
    isValidElement(c) && c.type === 'option'
      ? [{ value: String((c.props as { value?: string }).value ?? textOf((c.props as { children?: ReactNode }).children)), label: textOf((c.props as { children?: ReactNode }).children), disabled: Boolean((c.props as { disabled?: boolean }).disabled) }]
      : [],
  );
  const [inner, setInner] = useState(props.defaultValue ?? options.find((o) => !o.disabled)?.value ?? '');
  const value = props.value ?? inner;
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value);

  const choose = (next: string) => {
    setInner(next);
    props.onChange?.({ target: { value: next } });
    setOpen(false);
    root.current?.querySelector('button')?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  // A form reset puts an uncontrolled dropdown back to where it started.
  useEffect(() => {
    const form = root.current?.closest('form');
    if (!form || props.value !== undefined) return;
    const reset = () => setInner(props.defaultValue ?? options.find((o) => !o.disabled)?.value ?? '');
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  });

  const show = () => {
    const box = root.current?.getBoundingClientRect();
    setUp(Boolean(box && window.innerHeight - box.bottom < 260 && box.top > window.innerHeight - box.bottom));
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };

  const step = (from: number, dir: 1 | -1) => {
    for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (!options[i]!.disabled) return i;
    return from;
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return setOpen(false);
    if (e.key === 'Tab') return setOpen(false);
    if (!['ArrowDown', 'ArrowUp', 'Enter', ' ', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    if (!open) return show();
    if (e.key === 'ArrowDown') setActive(step(active, 1));
    else if (e.key === 'ArrowUp') setActive(step(active, -1));
    else if (e.key === 'Home') setActive(step(-1, 1));
    else if (e.key === 'End') setActive(step(options.length, -1));
    else if (options[active] && !options[active]!.disabled) choose(options[active]!.value);
  };

  return (
    <div className={`select${open ? ' open' : ''}`} ref={root}>
      {/* Keeps form submission and the browser's "required" check working. */}
      {props.name !== undefined && (
        <input className="select-proxy" tabIndex={-1} aria-hidden="true" name={props.name} value={value} required={props.required} onChange={() => {}} />
      )}
      <button
        type="button" className="select-trigger" role="combobox" aria-haspopup="listbox" aria-expanded={open}
        aria-controls={id} aria-label={props['aria-label']} disabled={props.disabled}
        onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKey}
      >
        <span className={current && current.value !== '' ? '' : 'placeholder'}>{current?.label || '\u00a0'}</span>
      </button>
      {open && (
        <ul id={id} role="listbox" className={`select-list${up ? ' up' : ''}`}>
          {options.map((o, i) => (
            <li
              key={o.value + i} role="option" aria-selected={o.value === value} aria-disabled={o.disabled}
              className={`${i === active ? 'active' : ''}${o.disabled ? ' disabled' : ''}`}
              onMouseEnter={() => !o.disabled && setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => { e.preventDefault(); if (!o.disabled) choose(o.value); }}
            >
              <span>{o.label}</span>
              {o.value === value && <Check size={15} aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
