import { FileDown } from 'lucide-react';
import { useState } from 'react';
import { api, download } from '../api';
import { EXPENSE_NAMES, type AccountsReport, type Expense, type Vendor } from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, Form, formatDate, formatMoney, monthLabel, Select, Table, useLoad, usePaged } from '../ui';
import { SocietyLayout, useSociety } from './society';

const today = () => new Date().toLocaleDateString('en-CA');
const thisMonth = () => today().slice(0, 7);
const monthsAgo = (n: number) => {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n);
  return d.toLocaleDateString('en-CA').slice(0, 7);
};

export function AccountsPage() {
  const { seesAccounts } = useSociety();
  return <SocietyLayout allowed={seesAccounts}><Accounts /></SocietyLayout>;
}

function Accounts() {
  const [tab, setTab] = useState<'expenses' | 'budget' | 'report'>('expenses');
  return (
    <>
      <header><div><h1>Accounts</h1><p className="muted">Income comes in from collected bills by itself. Record what the society spends here.</p></div></header>
      <div className="filters">
        <Select aria-label="View" value={tab} onChange={(e) => setTab(e.target.value as typeof tab)}>
          <option value="expenses">Expenses</option>
          <option value="budget">Budget</option>
          <option value="report">Report</option>
        </Select>
      </div>
      {tab === 'expenses' && <Expenses />}
      {tab === 'budget' && <Budget />}
      {tab === 'report' && <Report />}
    </>
  );
}

function Expenses() {
  const { base, managesAccounts } = useSociety();
  const [status, setStatus] = useState('');
  const [adding, setAdding] = useState(false);
  const list = usePaged<Expense>(`${base}/expenses${status ? `?status=${status}` : ''}`);
  const vendors = useLoad<Vendor[]>(managesAccounts ? `${base}/vendors` : '');
  return (
    <>
      <div className="filters">
        <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); list.setOffset(0); }}>
          <option value="">All</option>
          <option value="due">Still owed to vendors</option>
          <option value="paid">Paid</option>
        </Select>
        {managesAccounts && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add expense'}</button>}
      </div>
      {adding && (
        <div className="card narrow">
          <Form button="Add expense" submit={async (d) => {
            await api(`${base}/expenses`, 'POST', {
              category: d.category, description: d.description, date: d.date, amountPaise: Math.round(Number(d.amount) * 100),
              vendorId: d.vendorId || undefined, paid: d.paid === 'yes', reference: d.reference || undefined,
            });
            setAdding(false); list.reload();
          }}>
            <Field label="Category"><Select name="category">{Object.entries(EXPENSE_NAMES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <Field label="What for"><input name="description" required maxLength={200} /></Field>
            <Field label="Amount in rupees"><input name="amount" type="number" min={0.01} step="0.01" required /></Field>
            <Field label="Date"><input name="date" type="date" required defaultValue={today()} /></Field>
            <Field label="Vendor (needed if not yet paid)">
              <Select name="vendorId"><option value="">None</option>{(vendors.data ?? []).filter((v) => v.active).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select>
            </Field>
            <Field label="Paid?"><Select name="paid"><option value="yes">Paid already</option><option value="no">Not paid yet (owed to vendor)</option></Select></Field>
            <Field label="Reference (optional)"><input name="reference" maxLength={80} placeholder="Cheque or UPI reference" /></Field>
          </Form>
        </div>
      )}
      <Table list={list} empty="No expenses." columns={[
        ['Date', (e) => <span>{formatDate(e.expense_date)}</span>],
        ['What', (e) => <span><strong>{e.description}</strong><small>{e.vendor_name}</small></span>],
        ['Category', (e) => <span className="chip">{EXPENSE_NAMES[e.category]}</span>],
        ['Amount', (e) => <strong>{formatMoney(e.amount_paise)}</strong>],
        ['Status', (e) => <span><Badge value={e.status} />{e.paid_on && <small>{formatDate(e.paid_on)}</small>}</span>],
        ...(managesAccounts ? [['', (e: Expense) => e.status === 'due' && (
          <span>
            <ConfirmButton label="Mark paid" confirm="Confirm paid" run={async () => { await api(`${base}/expenses/${e.id}/pay`, 'POST', {}); list.reload(); }} />
            <ConfirmButton label="Delete" confirm="Confirm delete" run={async () => { await api(`${base}/expenses/${e.id}`, 'DELETE'); list.reload(); }} />
          </span>
        )] as [string, (e: Expense) => React.ReactNode]] : []),
      ]} />
    </>
  );
}

function Budget() {
  const { base, managesAccounts } = useSociety();
  const [month, setMonth] = useState(thisMonth());
  const rows = useLoad<{ category: string; budgetPaise: number; actualPaise: number }[]>(`${base}/budgets?month=${month}`);
  const [error, setError] = useState<unknown>(null);
  const save = async (category: string, text: string) => {
    const rupees = Number(text);
    if (!Number.isFinite(rupees) || rupees < 0) return setError(new Error('Enter the budget as a number'));
    try {
      await api(`${base}/budgets`, 'POST', { category, month, amountPaise: Math.round(rupees * 100) });
      setError(null); rows.reload();
    } catch (e) { setError(e); }
  };
  return (
    <>
      <div className="filters"><input type="month" aria-label="Month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
      <ErrorNote error={error ?? rows.error} />
      <div className="card">
        <h2>{monthLabel(month)}</h2>
        {rows.data && (
          <div className="scroll"><table>
            <thead><tr><th>Category</th><th>Budget (₹)</th><th>Spent</th><th>Left</th></tr></thead>
            <tbody>{rows.data.map((r) => (
              <tr key={`${month}${r.category}${r.budgetPaise}`}>
                <td>{EXPENSE_NAMES[r.category]}</td>
                <td>{managesAccounts
                  ? <input type="number" min={0} step="0.01" defaultValue={r.budgetPaise / 100} aria-label={`Budget for ${EXPENSE_NAMES[r.category]}`} style={{ width: 120 }}
                      onBlur={(e) => { if (Number(e.target.value) * 100 !== r.budgetPaise) void save(r.category, e.target.value); }} />
                  : formatMoney(r.budgetPaise)}</td>
                <td>{formatMoney(r.actualPaise)}</td>
                <td className={r.actualPaise > r.budgetPaise ? 'overdue' : ''}>{formatMoney(r.budgetPaise - r.actualPaise)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}

function Report() {
  const { base } = useSociety();
  const [from, setFrom] = useState(monthsAgo(5));
  const [to, setTo] = useState(thisMonth());
  const q = `from=${from}&to=${to}`;
  const r = useLoad<AccountsReport>(from <= to ? `${base}/accounts/report?${q}` : '');
  const [error, setError] = useState<unknown>(null);
  return (
    <>
      <div className="filters">
        <input type="month" aria-label="From" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        <input type="month" aria-label="To" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />
        <button onClick={() => download(`${base}/accounts/report?${q}&format=csv`, `accounts-${from}-to-${to}.csv`).catch(setError)}><FileDown size={16} aria-hidden="true" />CSV</button>
      </div>
      <ErrorNote error={error ?? r.error} />
      {from > to && <p className="muted">"From" must not be after "To".</p>}
      {r.data && (
        <>
          <div className="card">
            <h2>Income and expenses</h2>
            <div className="scroll"><table>
              <thead><tr><th>Month</th><th>Income</th><th>Expenses</th><th>Net</th></tr></thead>
              <tbody>
                {r.data.rows.map((m) => <tr key={m.month}><td>{monthLabel(m.month)}</td><td>{formatMoney(m.incomePaise)}</td><td>{formatMoney(m.expensePaise)}</td><td>{formatMoney(m.netPaise)}</td></tr>)}
                <tr><td><strong>Total</strong></td><td><strong>{formatMoney(r.data.totals.incomePaise)}</strong></td><td><strong>{formatMoney(r.data.totals.expensePaise)}</strong></td><td><strong>{formatMoney(r.data.totals.netPaise)}</strong></td></tr>
              </tbody>
            </table></div>
          </div>
          <div className="columns">
            <section className="card">
              <h2>Spent by category</h2>
              {r.data.expenseByCategory.length === 0 && <p className="muted">Nothing spent.</p>}
              <ul className="activity">{r.data.expenseByCategory.map((c) => <li key={c.category}><strong>{EXPENSE_NAMES[c.category]}</strong><span>{formatMoney(c.paise)}</span></li>)}</ul>
            </section>
            <section className="card">
              <h2>Owed to vendors</h2>
              {r.data.vendorDues.length === 0 && <p className="muted">Nothing is owed.</p>}
              <ul className="activity">{r.data.vendorDues.map((v) => <li key={v.vendorId}><strong>{v.vendor}</strong><span>{formatMoney(v.duePaise)} · since {formatDate(v.since)}</span></li>)}</ul>
              <h2>Paid to vendors in this period</h2>
              {r.data.vendorPayments.length === 0 && <p className="muted">No vendor payments.</p>}
              <ul className="activity">{r.data.vendorPayments.map((v) => <li key={v.vendorId}><strong>{v.vendor}</strong><span>{formatMoney(v.paidPaise)}</span></li>)}</ul>
            </section>
          </div>
        </>
      )}
    </>
  );
}
