import { Banknote, Clock, FileDown, Receipt, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, download } from '../api';
import { ConfirmButton, ErrorNote, Field, Form, formatDate, formatMoney, Select, Stat, Table, useLoad, usePaged } from '../ui';
import { SocietyLayout, useSociety } from './society';

interface Bill {
  id: string; number: string; period: string; dueDate: string; flatId: string; flat: string; billedTo: string | null;
  status: string; totalPaise: number; paidPaise: number; balancePaise: number;
}
interface BillDetail extends Bill {
  cancelledReason: string | null;
  lines: { kind: string; description: string; amountPaise: number; taxPaise: number }[];
  payments: { id: string; method: string; amountPaise: number; receivedOn: string; receipt: string | null }[];
}
interface Payment { id: string; flat: string; method: string; status: string; amountPaise: number; receivedOn: string | null; reference: string | null; receipt: string | null }
interface Head { id: string; name: string; basis: string; amountPaise: number; taxBp: number; active: boolean; rates: { flatType: string; amountPaise: number }[] }
interface Preview { period: string; dueDate: string; bills: number; alreadyBilled: number; totalPaise: number; warnings: string[] }

const METHODS: Record<string, string> = { online: 'Online', cash: 'Cash', cheque: 'Cheque', bank_transfer: 'Bank transfer' };
const BASIS: Record<string, string> = { flat: 'Per flat', sqft: 'Per sq ft', car: 'Per car', two_wheeler: 'Per two-wheeler' };
const monthOf = (period: string) =>
  new Date(`${period.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const thisMonth = () => new Date().toISOString().slice(0, 7);
const toPaise = (rupees: string) => Math.round(Number(rupees) * 100);
const rupees = (paise: number) => (paise / 100).toString();

const StatusBadge = ({ status }: { status: string }) => <span className={`badge bill-${status}`}>{status.replace('_', ' ')}</span>;

const fixed = <T,>(rows: T[]) => ({ rows, more: false, offset: 0, setOffset: () => {}, error: null, reload: () => {} }) as never;

function ReceiptLink({ url, name }: { url: string; name: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button className="link" onClick={() => download(url, `${name}.pdf`).then(() => setError(null), (e) => setError(e.message))}>{name}</button>
      {error && <span className="inline-error" role="alert">{error}</span>}
    </>
  );
}

// --- the page for the treasurer and committee ---------------------------------

type Tab = 'bills' | 'payments' | 'setup';

export function BillingPage({ initial = 'bills' }: { initial?: Tab }) {
  const { seesBilling } = useSociety();
  return (
    <SocietyLayout allowed={seesBilling}>
      <Billing key={initial} initial={initial} />
    </SocietyLayout>
  );
}

function Billing({ initial }: { initial: Tab }) {
  const { base, managesBilling, isAdmin } = useSociety();
  const [tab, setTab] = useState<Tab>(initial);
  const tabs: [Tab, string][] = [['bills', 'Bills'], ['payments', 'Payments'], ['setup', 'Charges & settings']];
  return (
    <>
      <header><h1>Billing</h1></header>
      <div className="tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'bills' && <BillsTab key={base} base={base} manage={managesBilling} />}
      {tab === 'payments' && <PaymentsTab key={base} base={base} manage={managesBilling} />}
      {tab === 'setup' && <SetupTab key={base} base={base} manage={managesBilling} isAdmin={isAdmin} />}
    </>
  );
}

function BillsTab({ base, manage }: { base: string; manage: boolean }) {
  const [period, setPeriod] = useState(thisMonth());
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const summary = useLoad<{ billedPaise: number; collectedPaise: number; pendingPaise: number }>(`${base}/billing/summary?period=${period}`);
  const params = new URLSearchParams({ period, ...(status && { status }), ...(query && { search: query }) });
  const list = usePaged<Bill>(`${base}/bills?${params}`);
  const refresh = () => { summary.reload(); list.reload(); };

  async function remind() {
    setError(null);
    try {
      const r = await api<{ bills: number }>(`${base}/billing/reminders`, 'POST', { period });
      setNotice(r.bills ? `Reminders sent for ${r.bills} bill${r.bills === 1 ? '' : 's'}.` : 'No reminders to send. Each bill is reminded at most once a day.');
    } catch (e) { setError(e); }
  }

  return (
    <>
      <div className="toolbar">
        <Field label="Month"><input type="month" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} /></Field>
        <div className="actions">
          <button onClick={() => download(`${base}/billing/report?period=${period}&format=csv`, `collection-${period}.csv`).catch(setError)}><FileDown size={16} aria-hidden="true" />CSV</button>
          <button onClick={() => download(`${base}/billing/report?period=${period}&format=pdf`, `collection-${period}.pdf`).catch(setError)}><FileDown size={16} aria-hidden="true" />PDF</button>
          {manage && <button onClick={remind}>Send reminders</button>}
        </div>
      </div>
      <ErrorNote error={error} />
      {notice && <div className="note" role="status">{notice}</div>}
      {summary.data && (
        <div className="stats">
          <Stat icon={<Receipt size={20} />} label={`Billed, ${monthOf(period)}`} value={formatMoney(summary.data.billedPaise)} />
          <Stat icon={<Banknote size={20} />} label="Collected" value={formatMoney(summary.data.collectedPaise)} />
          <Stat icon={<Clock size={20} />} label="Pending" value={formatMoney(summary.data.pendingPaise)} />
        </div>
      )}
      {manage && <GenerateBills base={base} period={period} done={(m) => { setNotice(m); refresh(); }} />}
      <div className="toolbar">
        <input aria-label="Search bills" placeholder="Search flat, name or bill number" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option value="unpaid">Unpaid</option>
          <option value="overdue">Overdue</option>
          <option value="partially_paid">Partly paid</option>
          <option value="paid">Paid</option>
          <option value="cancelled">Cancelled</option>
        </Select>
      </div>
      <Table
        list={list}
        empty="No bills for these filters."
        columns={[
          ['Bill', (b) => <button className="link" onClick={() => setOpen(open === b.id ? null : b.id)}>{b.number}</button>],
          ['Flat', (b) => b.flat],
          ['Billed to', (b) => b.billedTo ?? '—'],
          ['Due', (b) => formatDate(b.dueDate)],
          ['Amount', (b) => formatMoney(b.totalPaise)],
          ['Paid', (b) => formatMoney(b.paidPaise)],
          ['Status', (b) => <StatusBadge status={b.status} />],
        ]}
      />
      {open && <BillPanel key={open} base={base} id={open} manage={manage} changed={refresh} close={() => setOpen(null)} />}
    </>
  );
}

function GenerateBills({ base, period, done }: { base: string; period: string; done: (message: string) => void }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setPreview(null), [period]);

  async function show() {
    setError(null);
    try { setPreview(await api<Preview>(`${base}/billing/preview?period=${period}`)); } catch (e) { setError(e); }
  }
  async function issue() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ created: number; skipped: number }>(`${base}/billing/issue`, 'POST', { period });
      setPreview(null);
      done(`${r.created} bill${r.created === 1 ? '' : 's'} created for ${monthOf(period)}${r.skipped ? `; ${r.skipped} flat${r.skipped === 1 ? ' was' : 's were'} skipped` : ''}.`);
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  return (
    <section className="card">
      <div className="toolbar">
        <h2>Generate bills for {monthOf(period)}</h2>
        <button onClick={show}>Preview</button>
      </div>
      <ErrorNote error={error} />
      {preview && (
        <>
          <p>
            {preview.bills} new bill{preview.bills === 1 ? '' : 's'}, {formatMoney(preview.totalPaise)} in all, due {formatDate(preview.dueDate)}.
            {preview.alreadyBilled > 0 && ` ${preview.alreadyBilled} flat${preview.alreadyBilled === 1 ? ' already has' : 's already have'} a bill and will be skipped.`}
          </p>
          {preview.warnings.map((w) => <div className="note" key={w}>{w}</div>)}
          {preview.bills > 0 && <button className="primary" disabled={busy} onClick={issue}>{busy ? 'Please wait…' : `Issue ${preview.bills} bill${preview.bills === 1 ? '' : 's'}`}</button>}
        </>
      )}
    </section>
  );
}

function BillPanel({ base, id, manage, changed, close }: { base: string; id: string; manage: boolean; changed: () => void; close: () => void }) {
  const bill = useLoad<BillDetail>(`${base}/bills/${id}`);
  const b = bill.data;
  const after = () => { bill.reload(); changed(); };
  return (
    <section className="card">
      <div className="toolbar">
        <h2>{b ? `Bill ${b.number}, flat ${b.flat}` : 'Bill'}</h2>
        <button onClick={close}>Close</button>
      </div>
      <ErrorNote error={bill.error} />
      {b && (
        <>
          <p><StatusBadge status={b.status} /> {monthOf(b.period)}, due {formatDate(b.dueDate)}{b.cancelledReason && `. Cancelled: ${b.cancelledReason}`}</p>
          <div className="scroll">
            <table>
              <thead><tr><th>Item</th><th>Amount</th><th>Tax</th></tr></thead>
              <tbody>
                {b.lines.map((l, i) => <tr key={i}><td>{l.description}</td><td>{formatMoney(l.amountPaise)}</td><td>{l.taxPaise ? formatMoney(l.taxPaise) : '—'}</td></tr>)}
                <tr><th>Total</th><th colSpan={2}>{formatMoney(b.totalPaise)}</th></tr>
              </tbody>
            </table>
          </div>
          {b.payments.length > 0 && (
            <>
              <h3>Payments towards this bill</h3>
              <ul className="plain">
                {b.payments.map((p) => (
                  <li key={p.id}>
                    {formatMoney(p.amountPaise)} by {METHODS[p.method]} on {formatDate(p.receivedOn)}
                    {p.receipt && <> · <ReceiptLink url={`${base}/payments/${p.id}/receipt`} name={p.receipt} /></>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {manage && b.status !== 'cancelled' && (
            <div className="columns">
              <div>
                <h3>Add a line</h3>
                <Form button="Add" submit={async (d, form) => {
                  await api(`${base}/bills/${id}/adjustments`, 'POST', { description: d.description, amountPaise: toPaise(d.amount) });
                  form.reset();
                  after();
                }}>
                  <Field label="Reason"><input name="description" required minLength={3} maxLength={200} /></Field>
                  <Field label="Amount in rupees (negative to reduce)"><input name="amount" type="number" step="0.01" required /></Field>
                </Form>
              </div>
              <div>
                <h3>Cancel this bill</h3>
                <Form button="Cancel bill" submit={async (d) => {
                  await api(`${base}/bills/${id}/cancel`, 'POST', { reason: d.reason });
                  after();
                }}>
                  <Field label="Reason"><input name="reason" required minLength={3} maxLength={300} /></Field>
                </Form>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// --- payments -----------------------------------------------------------------

function PaymentsTab({ base, manage }: { base: string; manage: boolean }) {
  const list = usePaged<Payment>(`${base}/payments`);
  const flats = useLoad<{ id: string; tower: string; number: string }[]>(`${base}/flats?limit=200`);
  const [error, setError] = useState<unknown>(null);
  return (
    <>
      {manage && (
        <section className="card narrow">
          <h2>Record a payment</h2>
          <p className="muted">For cash, cheque or bank transfer. It goes to the oldest unpaid bill first, and any extra is kept as an advance.</p>
          <Form button="Record payment" submit={async (d, form) => {
            await api(`${base}/payments`, 'POST', {
              flatId: d.flatId, amountPaise: toPaise(d.amount), method: d.method,
              ...(d.receivedOn && { receivedOn: d.receivedOn }), ...(d.reference && { reference: d.reference }),
            });
            form.reset();
            list.reload();
          }}>
            <Field label="Flat">
              <Select name="flatId" required defaultValue="">
                <option value="" disabled>Choose a flat</option>
                {flats.data?.map((f) => <option key={f.id} value={f.id}>{f.tower}-{f.number}</option>)}
              </Select>
            </Field>
            <Field label="Amount in rupees"><input name="amount" type="number" min="1" step="0.01" required /></Field>
            <Field label="Paid by">
              <Select name="method" defaultValue="cash">
                <option value="cash">Cash</option>
                <option value="cheque">Cheque</option>
                <option value="bank_transfer">Bank transfer</option>
              </Select>
            </Field>
            <Field label="Date received (optional)"><input name="receivedOn" type="date" max={new Date().toISOString().slice(0, 10)} /></Field>
            <Field label="Cheque number or reference (optional)"><input name="reference" maxLength={80} /></Field>
          </Form>
        </section>
      )}
      <ErrorNote error={error} />
      <Table
        list={list}
        empty="No payments yet."
        columns={[
          ['Date', (p) => (p.receivedOn ? formatDate(p.receivedOn) : '—')],
          ['Flat', (p) => p.flat],
          ['Amount', (p) => formatMoney(p.amountPaise)],
          ['Paid by', (p) => <>{METHODS[p.method]}{p.reference && <span className="muted"> · {p.reference}</span>}</>],
          ['Status', (p) => <StatusBadge status={p.status} />],
          ['', (p) => (
            <span className="actions">
              {p.receipt && p.status === 'succeeded' && <ReceiptLink url={`${base}/payments/${p.id}/receipt`} name={p.receipt} />}
              {manage && p.method === 'cheque' && p.status === 'succeeded' && (
                <ConfirmButton label="Bounced" confirm="Confirm bounced" run={async () => {
                  try { await api(`${base}/payments/${p.id}/bounce`, 'POST'); list.reload(); } catch (e) { setError(e); }
                }} />
              )}
            </span>
          )],
        ]}
      />
    </>
  );
}

// --- charges and settings -----------------------------------------------------

function SetupTab({ base, manage, isAdmin }: { base: string; manage: boolean; isAdmin: boolean }) {
  const heads = useLoad<Head[]>(`${base}/billing/charges`);
  const settings = useLoad<{ dueDay: number; lateFeePaise: number; graceDays: number }>(`${base}/billing/settings`);
  return (
    <>
      <section>
        <h2>Charges</h2>
        <ErrorNote error={heads.error} />
        {heads.data?.length === 0 && <div className="card"><p className="muted">No charges yet. Add maintenance first.</p></div>}
        {heads.data?.map((h) => <HeadRow key={`${h.id}${h.name}${h.amountPaise}${h.taxBp}${h.active}${JSON.stringify(h.rates)}`} head={h} base={base} manage={manage} reload={heads.reload} />)}
        {manage && (
          <div className="card narrow">
            <h3>Add a charge</h3>
            <Form button="Add charge" submit={async (d, form) => {
              await api(`${base}/billing/charges`, 'POST', { name: d.name, basis: d.basis, amountPaise: toPaise(d.amount), taxBp: Math.round(Number(d.tax || 0) * 100) });
              form.reset();
              heads.reload();
            }}>
              <Field label="Name"><input name="name" required maxLength={80} placeholder="Maintenance" /></Field>
              <Field label="Charged">
                <Select name="basis" defaultValue="flat">{Object.entries(BASIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
              </Field>
              <Field label="Amount in rupees"><input name="amount" type="number" min="0" step="0.01" required /></Field>
              <Field label="Tax % (optional)"><input name="tax" type="number" min="0" max="100" step="0.01" /></Field>
            </Form>
          </div>
        )}
      </section>
      <section>
        <h2>Due date and late fee</h2>
        <ErrorNote error={settings.error} />
        {settings.data && (
          <div className="card narrow">
            <Form button="Save" submit={async (d) => {
              await api(`${base}/billing/settings`, 'PUT', { dueDay: Number(d.dueDay), lateFeePaise: toPaise(d.lateFee), graceDays: Number(d.graceDays) });
              settings.reload();
            }}>
              <fieldset disabled={!manage}>
                <Field label="Bills are due on this day of the month"><input name="dueDay" type="number" min="1" max="28" defaultValue={settings.data.dueDay} required /></Field>
                <Field label="Late fee in rupees (0 for none; charged once)"><input name="lateFee" type="number" min="0" step="0.01" defaultValue={rupees(settings.data.lateFeePaise)} required /></Field>
                <Field label="Grace days after the due date"><input name="graceDays" type="number" min="0" max="60" defaultValue={settings.data.graceDays} required /></Field>
              </fieldset>
            </Form>
          </div>
        )}
      </section>
      {isAdmin && <PaymentAccount base={base} />}
    </>
  );
}

function HeadRow({ head, base, manage, reload }: { head: Head; base: string; manage: boolean; reload: () => void }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const save = (patch: Partial<{ name: string; amountPaise: number; taxBp: number; active: boolean; rates: { flatType: string; amountPaise: number }[] }>) =>
    api(`${base}/billing/charges/${head.id}`, 'PUT', { name: head.name, amountPaise: head.amountPaise, taxBp: head.taxBp, active: head.active, rates: head.rates, ...patch });
  return (
    <div className="card narrow">
      <div className="toolbar">
        <h3>{head.name} {!head.active && <span className="chip">Off</span>}</h3>
        <span>{formatMoney(head.amountPaise)} · {BASIS[head.basis]}{head.taxBp ? ` · ${head.taxBp / 100}% tax` : ''}</span>
      </div>
      {head.rates.length > 0 && <p className="muted">By flat type: {head.rates.map((r) => `${r.flatType} ${formatMoney(r.amountPaise)}`).join(', ')}</p>}
      <ErrorNote error={error} />
      {manage && (
        <div className="actions">
          <button onClick={() => setEditing(!editing)}>{editing ? 'Close' : 'Edit'}</button>
          <button onClick={() => save({ active: !head.active }).then(reload, setError)}>{head.active ? 'Turn off' : 'Turn on'}</button>
        </div>
      )}
      {editing && (
        <Form button="Save charge" submit={async (d) => {
          const rates = (d.rates ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
            const [type, amount] = l.split('=').map((x) => x.trim());
            return { flatType: type!, amountPaise: toPaise(amount ?? '') };
          });
          await save({ name: d.name, amountPaise: toPaise(d.amount), taxBp: Math.round(Number(d.tax || 0) * 100), rates: head.basis === 'flat' ? rates : [] });
          setEditing(false);
          reload();
        }}>
          <Field label="Name"><input name="name" defaultValue={head.name} required maxLength={80} /></Field>
          <Field label="Amount in rupees"><input name="amount" type="number" min="0" step="0.01" defaultValue={rupees(head.amountPaise)} required /></Field>
          <Field label="Tax %"><input name="tax" type="number" min="0" max="100" step="0.01" defaultValue={head.taxBp / 100} /></Field>
          {head.basis === 'flat' && (
            <Field label="Different amounts by flat type, one per line, like 2bhk = 2500">
              <textarea name="rates" rows={3} defaultValue={head.rates.map((r) => `${r.flatType} = ${rupees(r.amountPaise)}`).join('\n')} />
            </Field>
          )}
        </Form>
      )}
    </div>
  );
}

function PaymentAccount({ base }: { base: string }) {
  const account = useLoad<{ configured: boolean; keyId: string | null }>(`${base}/billing/payment-account`);
  return (
    <section>
      <h2>Online payments</h2>
      <div className="card narrow">
        <ErrorNote error={account.error} />
        <p className="muted">
          Residents pay with your own Razorpay account, so the money goes straight to you. Create the keys in the Razorpay dashboard,
          and add a webhook to <code>{`${location.origin}/v1/webhooks/razorpay/${base.split('/').pop()}`}</code> for the "payment captured" event.
        </p>
        {account.data && <p>{account.data.configured ? <>Connected with key <strong>{account.data.keyId}</strong>. Secrets are stored encrypted and never shown again.</> : 'Not connected. Residents can only pay at the office.'}</p>}
        <Form button={account.data?.configured ? 'Replace keys' : 'Connect Razorpay'} submit={async (d, form) => {
          await api(`${base}/billing/payment-account`, 'PUT', { keyId: d.keyId, keySecret: d.keySecret, webhookSecret: d.webhookSecret });
          form.reset();
          account.reload();
        }}>
          <Field label="Key ID"><input name="keyId" required autoComplete="off" /></Field>
          <Field label="Key secret"><input name="keySecret" type="password" required minLength={8} autoComplete="off" /></Field>
          <Field label="Webhook secret"><input name="webhookSecret" type="password" required minLength={8} autoComplete="off" /></Field>
        </Form>
      </div>
    </section>
  );
}

// --- what a resident sees on "My flat" ----------------------------------------

interface Account {
  outstandingPaise: number; creditPaise: number; onlineEnabled: boolean; bills: Bill[];
  payments: { id: string; method: string; status: string; amountPaise: number; receivedOn: string; receipt: string | null }[];
}

declare global {
  interface Window { Razorpay?: new (options: Record<string, unknown>) => { open(): void; on(event: string, cb: () => void): void } }
}

let checkoutScript: Promise<void> | null = null;
const loadCheckout = () =>
  (checkoutScript ??= new Promise<void>((resolve, reject) => {
    const el = Object.assign(document.createElement('script'), { src: 'https://checkout.razorpay.com/v1/checkout.js', async: true });
    el.onload = () => resolve();
    el.onerror = () => { checkoutScript = null; reject(new Error('Could not load the payment window. Check your connection.')); };
    document.head.append(el);
  }));

export function FlatBilling({ flatId }: { flatId: string }) {
  const { base, membership } = useSociety();
  const url = `${base}/my-flats/${flatId}`;
  const account = useLoad<Account>(`${url}/account`);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const a = account.data;

  async function pay(amountPaise?: number) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const order = await api<{ orderId: string; keyId: string; amountPaise: number }>(`${url}/pay`, 'POST', amountPaise ? { amountPaise } : {});
      await loadCheckout();
      const checkout = new window.Razorpay!({
        key: order.keyId, order_id: order.orderId, amount: order.amountPaise, currency: 'INR', name: membership?.name,
        handler: async (response: Record<string, string>) => {
          try {
            await api(`${url}/pay/verify`, 'POST', response);
            setMessage('Payment received. Thank you.');
          } catch (e) {
            setError(e);
          }
          setBusy(false);
          account.reload();
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      checkout.on('payment.failed', () => { setError(new Error('The payment did not go through. You have not been charged.')); setBusy(false); });
      checkout.open();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  return (
    <>
      <h2>Maintenance bills</h2>
      <ErrorNote error={account.error ?? error} />
      {message && <div className="note" role="status">{message}</div>}
      {a && (
        <>
          <div className="stats">
            <Stat icon={<Wallet size={20} />} label="To pay" value={formatMoney(a.outstandingPaise)} />
            {a.creditPaise > 0 && <Stat icon={<Banknote size={20} />} label="Advance paid" value={formatMoney(a.creditPaise)} />}
          </div>
          {a.onlineEnabled && (
            <div className="card narrow">
              {a.outstandingPaise > 0 && <button className="primary" disabled={busy} onClick={() => void pay()}>Pay {formatMoney(a.outstandingPaise)} online</button>}
              <Form button="Pay another amount" submit={async (d) => { await pay(toPaise(d.amount)); }}>
                <Field label="Amount in rupees"><input name="amount" type="number" min="1" step="0.01" required /></Field>
              </Form>
            </div>
          )}
          {!a.onlineEnabled && a.outstandingPaise > 0 && <p className="muted">Online payment is not set up yet. Please pay at the society office.</p>}
          <Table
            list={fixed(a.bills)}
            empty="No bills yet."
            columns={[
              ['Bill', (b: Bill) => b.number],
              ['Month', (b: Bill) => monthOf(b.period)],
              ['Due', (b: Bill) => formatDate(b.dueDate)],
              ['Amount', (b: Bill) => formatMoney(b.totalPaise)],
              ['Balance', (b: Bill) => formatMoney(b.balancePaise)],
              ['Status', (b: Bill) => <StatusBadge status={b.status} />],
            ]}
          />
          {a.payments.length > 0 && (
            <>
              <h3>Payments</h3>
              <Table
                list={fixed(a.payments)}
                empty=""
                columns={[
                  ['Date', (p: Account['payments'][number]) => formatDate(p.receivedOn)],
                  ['Amount', (p: Account['payments'][number]) => formatMoney(p.amountPaise)],
                  ['Paid by', (p: Account['payments'][number]) => METHODS[p.method]],
                  ['Status', (p: Account['payments'][number]) => <StatusBadge status={p.status} />],
                  ['', (p: Account['payments'][number]) => p.receipt && p.status === 'succeeded' && <ReceiptLink url={`${url}/payments/${p.id}/receipt`} name={p.receipt} />],
                ]}
              />
            </>
          )}
        </>
      )}
    </>
  );
}
