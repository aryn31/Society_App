import { Building2, DoorClosed, DoorOpen, Download, Home, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api';
import {
  LIVING_NAMES, RELATION_NAMES, VEHICLE_NAMES, type FlatDetail, type FlatHelper, type FlatRow, type Occupancy, type PropertySummary, type Tower,
} from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, Form, formatDate, Person, Select, Stat, Table, useLoad, usePaged } from '../ui';
import { FlatBilling } from './billing';
import { PropertyTabs } from './sections';
import { SocietyLayout, useSociety } from './society';

const TEMPLATE = `data:text/csv;charset=utf-8,${encodeURIComponent(
  'tower,flat,floor,type,area_sqft,owner_name,owner_email,owner_phone\nA,101,1,2BHK,950,Sample Owner,owner@example.com,\n',
)}`;

export function PropertyPage() {
  const { seesMembers, base } = useSociety();
  return (
    <SocietyLayout allowed={seesMembers}>
      <PropertyTabs />
      <Property key={base} />
    </SocietyLayout>
  );
}

function Property() {
  const { base, path, isAdmin } = useSociety();
  const navigate = useNavigate();
  const summary = useLoad<PropertySummary>(`${base}/property-summary`);
  const towers = useLoad<Tower[]>(`${base}/towers`);
  const [towerId, setTowerId] = useState('');
  const [living, setLiving] = useState('');
  const [search, setSearch] = useState('');
  const [panel, setPanel] = useState<'' | 'flat' | 'import'>('');
  const [notice, setNotice] = useState('');
  const query = new URLSearchParams({ ...(towerId && { towerId }), ...(living && { living }), ...(search && { search }) }).toString();
  const flats = usePaged<FlatRow>(`${base}/flats${query ? `?${query}` : ''}`);

  const changed = (message: string) => {
    setNotice(message);
    setPanel('');
    flats.setOffset(0);
    flats.reload();
    towers.reload();
    summary.reload();
  };
  const toggle = (next: typeof panel) => () => {
    setNotice('');
    setPanel(panel === next ? '' : next);
  };

  return (
    <>
      <header>
        <h1>Property</h1>
        {isAdmin && (
          <div className="actions">
            <button onClick={() => navigate(`${path}/towers`)}>Towers</button>
            <button onClick={toggle('import')}>Import spreadsheet</button>
            <button className="primary" onClick={toggle('flat')}>Add flat</button>
          </div>
        )}
      </header>
      {summary.data && (
        <div className="stats">
          <Stat icon={<Building2 size={20} />} label="Flats" value={summary.data.flats} />
          <Stat icon={<DoorClosed size={20} />} label="Occupied" value={summary.data.occupied} />
          <Stat icon={<DoorOpen size={20} />} label="Vacant" value={summary.data.vacant} />
          <Stat icon={<Home size={20} />} label="Rented out" value={summary.data.rented} />
          <Stat icon={<Users size={20} />} label="People living or owning" value={summary.data.residents} />
        </div>
      )}
      {notice && <div className="note success">{notice}</div>}

      {panel === 'flat' && (
        <div className="card narrow">
          <h2>Add a flat</h2>
          {towers.data?.length === 0 ? <p>Add a tower first.</p> : (
            <Form
              button="Save flat"
              submit={async (d) => {
                await api(`${base}/flats`, 'POST', {
                  towerId: d.towerId,
                  number: d.number,
                  floor: d.floor ? Number(d.floor) : undefined,
                  type: d.type || undefined,
                  areaSqft: d.areaSqft ? Number(d.areaSqft) : undefined,
                });
                changed(`Flat ${d.number} added.`);
              }}
            >
              <Field label="Tower">
                <Select name="towerId" required>
                  {towers.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
              </Field>
              <Field label="Flat number"><input name="number" required maxLength={20} /></Field>
              <Field label="Floor (optional)"><input name="floor" type="number" min={-5} max={200} /></Field>
              <Field label="Type, such as 2BHK (optional)"><input name="type" maxLength={30} /></Field>
              <Field label="Area in sq ft (optional)"><input name="areaSqft" type="number" min={1} max={100000} /></Field>
            </Form>
          )}
        </div>
      )}

      {panel === 'import' && (
        <div className="card narrow">
          <h2>Import flats and owners</h2>
          <p className="muted">
            CSV or Excel, one flat per row. Only <strong>tower</strong> and <strong>flat</strong> are required.
            If any row has a problem, nothing is saved.
          </p>
          <p><a href={TEMPLATE} download="flats-template.csv"><Download size={14} aria-hidden="true" /> Download a template</a></p>
          <Form
            button="Import"
            submit={async (_, form) => {
              const result = await api<{ flats: number; towers: number; owners: number }>(
                `${base}/property-import`, 'POST', new FormData(form),
              );
              changed(`Imported. Flats: ${result.flats}. New towers: ${result.towers}. Owners: ${result.owners}.`);
            }}
          >
            <Field label="File"><input name="file" type="file" accept=".csv,.xlsx" required /></Field>
          </Form>
        </div>
      )}

      <div className="filters">
        <input aria-label="Search flats" placeholder="Search flat (A-101) or resident" value={search}
          onChange={(e) => { setSearch(e.target.value); flats.setOffset(0); }} />
        <Select aria-label="Tower" value={towerId} onChange={(e) => { setTowerId(e.target.value); flats.setOffset(0); }}>
          <option value="">All towers</option>
          {towers.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        <Select aria-label="Owner or tenant" value={living} onChange={(e) => { setLiving(e.target.value); flats.setOffset(0); }}>
          <option value="">Owner and rented</option>
          <option value="owner">Owner-occupied</option>
          <option value="rented">Rented (tenant)</option>
          <option value="vacant">Vacant</option>
        </Select>
      </div>
      <Table
        list={flats}
        empty={search || towerId || living ? 'No flats match.' : 'No flats yet. Add them one by one or import a spreadsheet.'}
        columns={[
          ['Flat', (f) => <Link to={`${path}/property/${f.id}`}>{f.tower}-{f.number}</Link>],
          ['Type', (f) => f.type ?? '—'],
          ['Area', (f) => (f.area_sqft ? `${f.area_sqft} sq ft` : '—')],
          ['People', (f) => f.residents],
          ['Lives here', (f) => <Badge value={f.living ?? 'vacant'} />],
        ]}
      />
    </>
  );
}

export function FlatPage() {
  const { seesMembers, base } = useSociety();
  const { flatId } = useParams();
  return (
    <SocietyLayout allowed={seesMembers}>
      <Flat key={`${base}/${flatId}`} />
    </SocietyLayout>
  );
}

const personColumns: [string, (o: Occupancy) => React.ReactNode][] = [
  ['Name', (o) => <Person name={o.name} sub={o.email ?? o.phone ?? undefined} />],
  ['Relation', (o) => <span className="chip">{RELATION_NAMES[o.relation]}{o.lives_here ? '' : ' · lives elsewhere'}</span>],
  ['Since', (o) => formatDate(o.moved_in)],
];

const fixedList = <T,>(rows: T[]) => ({ rows, more: false, offset: 0, setOffset: () => {}, error: null, reload: () => {} });

function Flat() {
  const { base, path, isAdmin } = useSociety();
  const { flatId } = useParams();
  const navigate = useNavigate();
  const flat = useLoad<FlatDetail>(`${base}/flats/${flatId}`);
  const [notice, setNotice] = useState('');
  const f = flat.data;
  if (!f) return <>{flat.error ? <ErrorNote error={flat.error} /> : <p className="muted">Loading…</p>}</>;
  const current = f.occupancies.filter((o) => !o.moved_out);
  const past = f.occupancies.filter((o) => o.moved_out);

  const columns = [...personColumns];
  if (isAdmin) {
    columns.push(['', (o) => (
      <span className="actions">
        {o.email && (
          <ConfirmButton
            label="Invite"
            confirm="Send invitation"
            run={async () => {
              const { emailSent } = await api<{ emailSent: boolean }>(`${base}/residents/${o.id}/invite`, 'POST');
              setNotice(emailSent ? `Invitation sent to ${o.email}.` : 'Saved, but the email could not be sent.');
            }}
          />
        )}
        <ConfirmButton
          label="Move out"
          confirm="Confirm move-out"
          run={async () => {
            await api(`${base}/residents/${o.id}/move-out`, 'POST', {});
            flat.reload();
          }}
        />
      </span>
    )]);
  }

  return (
    <>
      <p><Link to={`${path}/property`}>← All flats</Link></p>
      <header>
        <div>
          <h1>Flat {f.tower}-{f.number}</h1>
          {f.living && <p><span className="chip">{LIVING_NAMES[f.living]}</span></p>}
          <p className="muted">{[f.type, f.area_sqft && `${f.area_sqft} sq ft`, f.floor !== null && `floor ${f.floor}`].filter(Boolean).join(' · ')}</p>
        </div>
        {isAdmin && f.occupancies.length === 0 && f.vehicles.length === 0 && f.parking_slots.length === 0 && (
          <ConfirmButton
            label="Delete flat"
            confirm="Confirm delete"
            run={async () => {
              await api(`${base}/flats/${f.id}`, 'DELETE');
              navigate(`${path}/property`);
            }}
          />
        )}
      </header>
      {notice && <div className="note success">{notice}</div>}
      <h2>People</h2>
      <Table list={fixedList(current)} empty="Nobody is recorded for this flat." columns={columns} />

      {isAdmin && (
        <>
          <h2>Add a person</h2>
          <div className="card narrow">
            <Form
              button="Add person"
              submit={async (d, form) => {
                await api(`${base}/flats/${f.id}/residents`, 'POST', {
                  name: d.name,
                  relation: d.relation,
                  email: d.email || undefined,
                  phone: d.phone || undefined,
                  livesHere: d.livesHere === 'on',
                  movedIn: d.movedIn || undefined,
                });
                form.reset();
                flat.reload();
              }}
            >
              <Field label="Name"><input name="name" required maxLength={120} /></Field>
              <Field label="Relation">
                <Select name="relation">
                  {Object.entries(RELATION_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
              </Field>
              <Field label="Email (needed to invite them)"><input name="email" type="email" /></Field>
              <Field label="Phone (optional)"><input name="phone" type="tel" /></Field>
              <Field label="Moved in (today if empty)"><input name="movedIn" type="date" /></Field>
              <label className="check"><input name="livesHere" type="checkbox" defaultChecked />Lives in this flat</label>
            </Form>
          </div>
        </>
      )}

      <h2>Vehicles</h2>
      <Vehicles
        flat={f}
        canEdit={isAdmin}
        url={`${base}/flats/${f.id}/vehicles`}
        reload={flat.reload}
      />

      <h2>Parking</h2>
      <ParkingSlots flat={f} canEdit={isAdmin} url={`${base}/flats/${f.id}/parking-slots`} reload={flat.reload} />

      {past.length > 0 && (
        <>
          <h2>Moved out</h2>
          <Table list={fixedList(past)} empty="" columns={[...personColumns, ['Left', (o) => formatDate(o.moved_out!)]]} />
        </>
      )}
    </>
  );
}

function Vehicles({ flat, canEdit, url, reload }: { flat: FlatDetail; canEdit: boolean; url: string; reload: () => void }) {
  return (
    <div className="card narrow">
      {flat.vehicles.length === 0 && <p className="muted">No vehicles.</p>}
      <ul className="activity">
        {flat.vehicles.map((v) => (
          <li key={v.id}>
            <span><strong>{v.number}</strong><small>{VEHICLE_NAMES[v.kind]}</small></span>
            {canEdit && (
              <span>
                <ConfirmButton label="Remove" confirm="Confirm removal" run={async () => { await api(`${url}/${v.id}`, 'DELETE'); reload(); }} />
              </span>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <Form
          button="Add vehicle"
          submit={async (d, form) => {
            await api(url, 'POST', { number: d.number, kind: d.kind });
            form.reset();
            reload();
          }}
        >
          <Field label="Registration number"><input name="number" required maxLength={20} /></Field>
          <Field label="Kind">
            <Select name="kind">
              {Object.entries(VEHICLE_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
          </Field>
        </Form>
      )}
    </div>
  );
}

function ParkingSlots({ flat, canEdit, url, reload, assignUrl }: { flat: FlatDetail; canEdit: boolean; url: string; reload: () => void; assignUrl?: string }) {
  const [pickError, setPickError] = useState<unknown>(null);
  return (
    <div className="card narrow">
      <ErrorNote error={pickError} />
      {flat.parking_slots.length === 0 && <p className="muted">No parking slot.</p>}
      <ul className="activity">
        {flat.parking_slots.map((s) => (
          <li key={s.id}>
            <span><strong>{s.number}</strong></span>
            {assignUrl && (
              <Select aria-label={`Vehicle in ${s.number}`} value={s.vehicle_id ?? ''} onChange={async (e) => {
                try { await api(`${assignUrl}/${s.id}/vehicle`, 'POST', e.target.value ? { vehicleId: e.target.value } : {}); setPickError(null); reload(); } catch (x) { setPickError(x); }
              }}>
                <option value="">Empty</option>
                {flat.vehicles.map((v) => <option key={v.id} value={v.id}>{v.number}</option>)}
              </Select>
            )}
            {canEdit && (
              <span>
                <ConfirmButton label="Remove" confirm="Confirm removal" run={async () => { await api(`${url}/${s.id}`, 'DELETE'); reload(); }} />
              </span>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <Form
          button="Add parking slot"
          submit={async (d, form) => {
            await api(url, 'POST', { number: d.number });
            form.reset();
            reload();
          }}
        >
          <Field label="Slot number"><input name="number" required maxLength={20} placeholder="P-14" /></Field>
        </Form>
      )}
    </div>
  );
}

export function MyFlatPage() {
  const { mayHaveFlat, base } = useSociety();
  return (
    <SocietyLayout allowed={mayHaveFlat}>
      <MyFlats key={base} />
    </SocietyLayout>
  );
}

type MyFlat = FlatDetail & { relation: Occupancy['relation']; helpers: FlatHelper[] };

function MyFlats() {
  const { base } = useSociety();
  const flats = useLoad<MyFlat[]>(`${base}/my-flats`);
  const [params, setParams] = useSearchParams();
  const list = flats.data ?? [];
  // The person picks a card, even with a single flat; the choice lives in the address so Back works.
  const chosen = list.find((f) => f.id === params.get('flat'));
  const open = (id: string | null) => setParams(id ? { flat: id } : {});
  return (
    <>
      <header>
        <h1>{list.length > 1 ? 'My flats' : 'My flat'}</h1>
        {chosen && <button onClick={() => open(null)}>{list.length > 1 ? 'All my flats' : 'Back'}</button>}
      </header>
      <ErrorNote error={flats.error} />
      {!flats.data && !flats.error && <p className="muted">Loading…</p>}
      {flats.data?.length === 0 && <div className="card narrow"><p>No flat is linked to your email address.</p></div>}
      {list.length > 0 && !chosen && (
        <>
          <p className="muted">{list.length > 1 ? `You have ${list.length} flats. Choose one to see its details.` : 'Choose your flat to see its details.'}</p>
          <div className="card-grid">
            {list.map((f) => (
              <button key={f.id} type="button" className="card flat-card" onClick={() => open(f.id)} aria-label={`Open flat ${f.tower}-${f.number}`}>
                <Home size={20} aria-hidden="true" />
                <strong>Flat {f.tower}-{f.number}</strong>
                <span className="chip">{RELATION_NAMES[f.relation]}</span>
                <small>
                  {f.occupancies.length} {f.occupancies.length === 1 ? 'person' : 'people'} · {f.vehicles.length} {f.vehicles.length === 1 ? 'vehicle' : 'vehicles'} · {f.parking_slots.length} parking
                </small>
              </button>
            ))}
          </div>
        </>
      )}
      {chosen && <MyFlatDetail f={chosen} base={base} reload={flats.reload} />}
    </>
  );
}

function MyFlatDetail({ f, base, reload }: { f: MyFlat; base: string; reload: () => void }) {
  const holder = f.relation !== 'family';
  const columns = [...personColumns];
  if (holder) {
    columns.push(['', (o) => o.relation === 'family' && (
      <ConfirmButton
        label="Remove"
        confirm="Confirm removal"
        run={async () => {
          await api(`${base}/my-flats/${f.id}/family/${o.id}`, 'DELETE');
          reload();
        }}
      />
    )]);
  }
  const [params, setParams] = useSearchParams();
  const tabs = [
    ['people', `People (${f.occupancies.length})`],
    ...(holder ? [['bills', 'Bills']] : []),
    ['staff', `Staff (${f.helpers.length})`],
    ['vehicles', `Vehicles and parking (${f.vehicles.length})`],
  ] as const;
  const wanted = params.get('tab');
  const tab = tabs.some(([id]) => id === wanted) ? wanted : 'people';
  const pick = (id: string) => setParams({ flat: f.id, tab: id }, { replace: true });
  return (
    <section>
      <h2>Flat {f.tower}-{f.number} <span className="chip">{RELATION_NAMES[f.relation]}</span></h2>
      <div className="tabs" role="tablist" aria-label="Flat details">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : undefined} onClick={() => pick(id)}>{label}</button>
        ))}
      </div>
      {tab === 'people' && (
        <>
          <Table list={fixedList(f.occupancies)} empty="" columns={columns} />
          {holder && (
            <>
              <h2>Add a family member</h2>
              <div className="card narrow">
                <Form
                  button="Add family member"
                  submit={async (d, form) => {
                    await api(`${base}/my-flats/${f.id}/family`, 'POST', { name: d.name, phone: d.phone || undefined });
                    form.reset();
                    reload();
                  }}
                >
                  <Field label="Name"><input name="name" required maxLength={120} /></Field>
                  <Field label="Phone (optional)"><input name="phone" type="tel" /></Field>
                </Form>
              </div>
            </>
          )}
        </>
      )}
      {tab === 'bills' && <FlatBilling flatId={f.id} />}
      {tab === 'staff' && <Helpers flat={f} base={base} canEdit={holder} reload={reload} />}
      {tab === 'vehicles' && (
        <>
          <h2>Vehicles</h2>
          <Vehicles flat={f} canEdit={holder} url={`${base}/my-flats/${f.id}/vehicles`} reload={reload} />
          <h2>Parking</h2>
          <ParkingSlots flat={f} canEdit={false} url="" reload={reload} assignUrl={`${base}/my-parking`} />
        </>
      )}
    </section>
  );
}

function Helpers({ flat, base, canEdit, reload }: { flat: MyFlat; base: string; canEdit: boolean; reload: () => void }) {
  const [adding, setAdding] = useState(false);
  const url = `${base}/my-flats/${flat.id}/helpers`;
  return (
    <>
      <h2>Staff who work in this flat</h2>
      {flat.helpers.length === 0 && <p className="muted">No one added yet.</p>}
      <div className="card-grid contact-grid">
        {flat.helpers.map((h) => (
          <div className="card" key={h.id}>
            <strong>{h.name}</strong>
            <span className="chip">{h.job_title}</span>
            {h.phone && <small><a href={`tel:${h.phone.replace(/[^+\d]/g, '')}`}>{h.phone}</a></small>}
            {(h.work_days || h.work_start) && <small>{[h.work_days, h.work_start && h.work_end ? `${h.work_start.slice(0, 5)} to ${h.work_end.slice(0, 5)}` : ''].filter(Boolean).join(' · ')}</small>}
            {canEdit && <ConfirmButton label="Remove" confirm="Confirm removal" run={async () => { await api(`${url}/${h.id}`, 'DELETE'); reload(); }} />}
          </div>
        ))}
      </div>
      {canEdit && (
        <p className="actions"><button onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add staff'}</button></p>
      )}
      {canEdit && adding && (
        <div className="card narrow">
          <Form button="Add" submit={async (d, form) => {
            await api(url, 'POST', {
              name: d.name, jobTitle: d.jobTitle, phone: d.phone || undefined, workDays: d.workDays || undefined,
              workStart: d.workStart || undefined, workEnd: d.workEnd || undefined,
            });
            form.reset(); setAdding(false); reload();
          }}>
            <Field label="Name"><input name="name" required maxLength={120} /></Field>
            <Field label="Work"><input name="jobTitle" required maxLength={60} placeholder="Maid, cook, driver…" list="helper-jobs" /></Field>
            <datalist id="helper-jobs"><option value="Maid" /><option value="Cook" /><option value="Driver" /><option value="Nanny" /><option value="Caretaker" /><option value="Gardener" /></datalist>
            <Field label="Phone (optional)"><input name="phone" type="tel" /></Field>
            <Field label="Days (optional)"><input name="workDays" maxLength={60} placeholder="Mon-Sat" /></Field>
            <Field label="From (optional)"><input name="workStart" type="time" /></Field>
            <Field label="To (optional)"><input name="workEnd" type="time" /></Field>
          </Form>
        </div>
      )}
    </>
  );
}
