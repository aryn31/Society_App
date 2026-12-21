import { CircleCheck, Circle } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api';
import type { Plan, PlatformSociety } from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, Form, formatDate, formatMoney, Select, Table, useLoad } from '../ui';
import { PlatformLayout } from './platform';

const PERIOD_NAMES = { monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' };

export function PlanSelect({ optional = false, current }: { optional?: boolean; current?: string }) {
  const plans = useLoad<Plan[]>('/platform/plans').data?.filter((p) => p.active) ?? [];
  return (
    <Field label={optional ? 'Plan (optional)' : 'Plan'}>
      <Select name="planId" required={!optional} key={plans.length} defaultValue={current ?? ''}>
        <option value="">{plans.length ? 'Choose a plan' : 'No plans yet'}</option>
        {plans.map((p) => (
          <option key={p.id} value={p.id}>{p.name} · {PERIOD_NAMES[p.period]} · {formatMoney(p.price_paise)}</option>
        ))}
      </Select>
    </Field>
  );
}

export function PlansPage() {
  const plans = useLoad<Plan[]>('/platform/plans');
  return (
    <PlatformLayout>
      <header><h1>Plans</h1></header>
      <div className="card narrow">
        <h2>Add a plan</h2>
        <Form
          button="Add plan"
          submit={async (d, form) => {
            await api('/platform/plans', 'POST', {
              name: d.name,
              period: d.period,
              pricePaise: Math.round(Number(d.price) * 100),
            });
            form.reset();
            plans.reload();
          }}
        >
          <Field label="Name"><input name="name" required maxLength={80} /></Field>
          <Field label="Billed">
            <Select name="period">
              {Object.entries(PERIOD_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
          </Field>
          <Field label="Price (₹)"><input name="price" type="number" min="0" step="0.01" max="20000000" required /></Field>
        </Form>
      </div>
      <Table
        list={{ rows: plans.data, more: false, offset: 0, setOffset: () => {}, error: plans.error, reload: plans.reload }}
        empty="No plans yet."
        columns={[
          ['Plan', (p) => <strong>{p.name}</strong>],
          ['Billed', (p) => PERIOD_NAMES[p.period]],
          ['Price', (p) => formatMoney(p.price_paise)],
          ['Status', (p) => <Badge value={p.active ? 'active' : 'retired'} />],
          ['', (p) => (
            <ConfirmButton
              label={p.active ? 'Retire' : 'Offer again'}
              confirm="Confirm"
              run={async () => {
                await api(`/platform/plans/${p.id}`, 'PATCH', { active: !p.active });
                plans.reload();
              }}
            />
          )],
        ]}
      />
    </PlatformLayout>
  );
}

const STEPS: [keyof PlatformSociety['progress'], string][] = [
  ['planChosen', 'Plan chosen'],
  ['adminJoined', 'Admin has accepted the invitation'],
  ['profileCompleted', 'Rules or emergency contacts added'],
  ['flatsAdded', 'Flats added'],
  ['residentsAdded', 'Residents added'],
];

export function PlatformSocietyPage() {
  const { societyId } = useParams();
  const base = `/platform/societies/${societyId}`;
  const society = useLoad<PlatformSociety>(base);
  const [saved, setSaved] = useState(false);
  const s = society.data;
  return (
    <PlatformLayout>
      <p><Link to="/platform/societies">← All societies</Link></p>
      <ErrorNote error={society.error} />
      {!s && !society.error && <p className="muted">Loading…</p>}
      {s && (
        <>
          <header>
            <div><h1>{s.name}</h1><p className="muted">{s.address}</p></div>
            <Badge value={s.status} />
          </header>
          <div className="columns">
            <section className="card">
              <h2>Setup progress</h2>
              <ul className="steps">
                {STEPS.map(([key, label]) => (
                  <li key={key} className={s.progress[key] ? 'done' : ''}>
                    {s.progress[key] ? <CircleCheck size={18} aria-label="Done" /> : <Circle size={18} aria-label="Not done" />}
                    {label}
                  </li>
                ))}
              </ul>
              {s.status === 'setup' && (
                <ConfirmButton
                  label="Mark active"
                  confirm="Confirm: mark active"
                  run={async () => {
                    await api(`${base}/activate`, 'POST');
                    society.reload();
                  }}
                />
              )}
            </section>
            <section className="card">
              <h2>Subscription</h2>
              {s.subscription ? (
                <dl>
                  <dt>Plan</dt><dd>{s.subscription.name} ({PERIOD_NAMES[s.subscription.period]})</dd>
                  <dt>Price</dt><dd>{formatMoney(s.subscription.price_paise)}</dd>
                  <dt>Started</dt><dd>{formatDate(s.subscription.starts_on)}</dd>
                  <dt>Renews</dt><dd>{formatDate(s.subscription.ends_on)}</dd>
                </dl>
              ) : <p className="muted">No plan yet.</p>}
              {s.subscriptionBilling && (
                <>
                  <h2 className="spaced">Payments</h2>
                  <p>
                    Paid {formatMoney(s.subscriptionBilling.paid_paise)}
                    {s.subscriptionBilling.due_paise > 0 ? `, ${formatMoney(s.subscriptionBilling.due_paise)} still due` : ', nothing due'}.
                  </p>
                  <ul className="activity">
                    {s.subscriptionBilling.payments.map((p) => (
                      <li key={p.id}><span>{formatMoney(p.amount_paise)}<small>{p.reference ?? p.note ?? ''}</small></span><time>{formatDate(p.received_on)}</time></li>
                    ))}
                  </ul>
                  <Form button="Record payment" submit={async (d, form) => {
                    await api(`${base}/subscription-payments`, 'POST', {
                      amountPaise: Math.round(Number(d.amount) * 100), receivedOn: d.receivedOn || undefined, reference: d.reference || undefined,
                    });
                    form.reset();
                    society.reload();
                  }}>
                    <Field label="Amount received (₹)"><input name="amount" type="number" min="0.01" step="0.01" required /></Field>
                    <Field label="Received on (today if empty)"><input name="receivedOn" type="date" /></Field>
                    <Field label="Reference (optional)"><input name="reference" maxLength={80} /></Field>
                  </Form>
                  <p>
                    <ConfirmButton label="Renew for another period" confirm="Confirm renewal" run={async () => {
                      await api(`${base}/renew`, 'POST', {});
                      society.reload();
                    }} />
                  </p>
                </>
              )}
              <h2 className="spaced">{s.subscription ? 'Change plan or start date' : 'Start a plan'}</h2>
              {saved && <div className="note success">Plan saved.</div>}
              <Form
                button="Save plan"
                submit={async (d) => {
                  setSaved(false);
                  await api(`${base}/subscription`, 'POST', { planId: d.planId, startsOn: d.startsOn || undefined });
                  setSaved(true);
                  society.reload();
                }}
              >
                <PlanSelect />
                <Field label="Starts on (today if empty)"><input name="startsOn" type="date" /></Field>
              </Form>
            </section>
          </div>
        </>
      )}
    </PlatformLayout>
  );
}
