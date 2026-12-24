import { useState } from 'react';
import { api } from '../api';
import { ASSET_NAMES, type Asset, type Job, type StaffMember, type Vendor } from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, Form, formatDate, formatDateTime, formatMoney, Select, Table, useLoad, usePaged } from '../ui';
import { SocietyLayout, useSociety } from './society';

const today = () => new Date().toLocaleDateString('en-CA');

export function MaintenancePage() {
  const { seesUpkeep } = useSociety();
  return <SocietyLayout allowed={seesUpkeep}><Maintenance /></SocietyLayout>;
}

function Maintenance() {
  const { base, managesUpkeep, worksJobs } = useSociety();
  const [tab, setTab] = useState<'jobs' | 'assets'>('jobs');
  const [adding, setAdding] = useState(false);
  const staff = useLoad<StaffMember[]>(managesUpkeep ? `${base}/staff` : '');
  const vendors = useLoad<Vendor[]>(managesUpkeep ? `${base}/vendors` : '');
  const assets = useLoad<Asset[]>(`${base}/assets`);
  const [status, setStatus] = useState('');
  const jobs = usePaged<Job>(`${base}/jobs${status ? `?status=${status}` : ''}`);
  const [error, setError] = useState<unknown>(null);
  const activeStaff = (staff.data ?? []).filter((s) => s.active);
  const activeVendors = (vendors.data ?? []).filter((v) => v.active);
  const refresh = () => { jobs.reload(); assets.reload(); };

  const People = () => (
    <>
      <Field label="Staff (optional)">
        <Select name="staffId"><option value="">Nobody</option>{activeStaff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
      </Field>
      <Field label="Vendor (optional)">
        <Select name="vendorId"><option value="">Nobody</option>{activeVendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select>
      </Field>
    </>
  );

  const move = async (j: Job, to: 'in_progress' | 'completed', costPaise?: number) => {
    try {
      await api(`${base}/jobs/${j.id}/status`, 'POST', { status: to, ...(costPaise !== undefined && { costPaise }) });
      refresh();
    } catch (e) { setError(e); }
  };
  const finish = (j: Job) => {
    const text = window.prompt('Cost in rupees (leave empty if none)', '');
    if (text === null) return;
    const rupees = Number(text);
    if (text.trim() && (!Number.isFinite(rupees) || rupees < 0)) return setError(new Error('Enter the cost as a number'));
    void move(j, 'completed', text.trim() ? Math.round(rupees * 100) : undefined);
  };

  return (
    <>
      <header>
        <div><h1>Maintenance</h1><p className="muted">Lifts, pumps, generators and everything else that needs regular service.</p></div>
        {managesUpkeep && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : tab === 'jobs' ? 'New job' : 'Add asset'}</button>}
      </header>
      <ErrorNote error={error} />
      <div className="filters">
        <Select aria-label="View" value={tab} onChange={(e) => { setTab(e.target.value as 'jobs' | 'assets'); setAdding(false); }}>
          <option value="jobs">Jobs</option>
          <option value="assets">Assets</option>
        </Select>
        {tab === 'jobs' && (
          <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); jobs.setOffset(0); }}>
            <option value="">All jobs</option>
            <option value="pending">Pending</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed (service history)</option>
          </Select>
        )}
      </div>

      {adding && tab === 'jobs' && (
        <div className="card narrow">
          <Form button="Create job" submit={async (d) => {
            await api(`${base}/jobs`, 'POST', {
              title: d.title, dueDate: d.dueDate, description: d.description || undefined,
              assetId: d.assetId || undefined, staffId: d.staffId || undefined, vendorId: d.vendorId || undefined,
            });
            setAdding(false); refresh();
          }}>
            <Field label="Title"><input name="title" required maxLength={160} /></Field>
            <Field label="Due date"><input name="dueDate" type="date" required defaultValue={today()} /></Field>
            <Field label="Asset (optional)">
              <Select name="assetId"><option value="">None</option>{(assets.data ?? []).filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
            </Field>
            <People />
            <Field label="Details (optional)"><textarea name="description" rows={2} maxLength={1000} /></Field>
          </Form>
        </div>
      )}
      {adding && tab === 'assets' && (
        <div className="card narrow">
          <Form button="Add asset" submit={async (d) => {
            await api(`${base}/assets`, 'POST', {
              name: d.name, category: d.category, location: d.location || undefined, notes: d.notes || undefined,
              repeatDays: d.repeatDays ? Number(d.repeatDays) : undefined, staffId: d.staffId || undefined, vendorId: d.vendorId || undefined,
            });
            setAdding(false); refresh();
          }}>
            <Field label="Name"><input name="name" required maxLength={120} placeholder="Tower A lift" /></Field>
            <Field label="Kind"><Select name="category">{Object.entries(ASSET_NAMES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <Field label="Location (optional)"><input name="location" maxLength={120} /></Field>
            <Field label="Service every … days (optional, makes a repeating job)"><input name="repeatDays" type="number" min={1} max={3650} /></Field>
            <People />
            <Field label="Notes (optional)"><textarea name="notes" rows={2} maxLength={500} /></Field>
          </Form>
        </div>
      )}

      {tab === 'jobs' ? (
        <Table list={jobs} empty="No jobs." columns={[
          ['Job', (j) => <span><strong>{j.title}</strong><small>{j.asset_name ?? 'No asset'}</small></span>],
          ['Due', (j) => <span>{formatDate(j.due_date)}{j.status !== 'completed' && j.due_date < today() && <small className="overdue">Overdue</small>}</span>],
          ['Assigned', (j) => <span>{j.staff_name ?? j.vendor_name ?? '—'}</span>],
          ['Status', (j) => <span><Badge value={j.status} />{j.completed_at && <small>{formatDateTime(j.completed_at)}</small>}</span>],
          ['Cost', (j) => <span>{j.cost_paise != null ? formatMoney(j.cost_paise) : '—'}</span>],
          ...(worksJobs ? [['', (j: Job) => (
            <span>
              {j.status === 'pending' && <button onClick={() => void move(j, 'in_progress')}>Start</button>}
              {j.status !== 'completed' && <button onClick={() => finish(j)}>Complete</button>}
            </span>
          )] as [string, (j: Job) => React.ReactNode]] : []),
        ]} />
      ) : (
        <div className="card">
          <ErrorNote error={assets.error} />
          {assets.data?.length === 0 && <p className="muted">No assets yet.</p>}
          {assets.data && assets.data.length > 0 && (
            <div className="scroll"><table>
              <thead><tr><th>Asset</th><th>Kind</th><th>Repeats</th><th>Next due</th><th>Responsible</th><th /></tr></thead>
              <tbody>
                {assets.data.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.name}</strong><small>{a.location}</small></td>
                    <td><span className="chip">{ASSET_NAMES[a.category]}</span></td>
                    <td>{a.repeat_days ? `Every ${a.repeat_days} days` : '—'}</td>
                    <td>{a.next_due ? formatDate(a.next_due) : '—'}</td>
                    <td>{a.staff_name ?? a.vendor_name ?? '—'}</td>
                    <td>{managesUpkeep && (
                      <ConfirmButton label={a.active ? 'Retire' : 'Restore'} confirm="Confirm" run={async () => {
                        await api(`${base}/assets/${a.id}`, 'PATCH', { active: !a.active }); assets.reload();
                      }} />
                    )}{!a.active && <Badge value="retired" />}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </div>
      )}
    </>
  );
}
