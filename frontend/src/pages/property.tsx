import { Building2, DoorClosed, DoorOpen, Download, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api';
import {
  RELATION_NAMES, VEHICLE_NAMES, type FlatDetail, type FlatRow, type Occupancy, type PropertySummary, type Tower,
} from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, formatDate, Form, Person, Stat, Table, useLoad, usePaged } from '../ui';
import { FlatBilling } from './billing';
import { SocietyLayout, useSociety } from './society';

const TEMPLATE = `data:text/csv;charset=utf-8,${encodeURIComponent(
  'tower,flat,floor,type,area_sqft,owner_name,owner_email,owner_phone\nA,101,1,2BHK,950,Sample Owner,owner@example.com,\n',
)}`;

export function PropertyPage() {
  const { seesMembers, base } = useSociety();
  return (
    <SocietyLayout allowed={seesMembers}>
      <Property key={base} />
    </SocietyLayout>
  );
}

function Property() {
  const { base, path, isAdmin } = useSociety();
  const summary = useLoad<PropertySummary>(`${base}/property-summary`);
  const towers = useLoad<Tower[]>(`${base}/towers`);
  const [towerId, setTowerId] = useState('');
  const [search, setSearch] = useState('');
  const [panel, setPanel] = useState<'' | 'flat' | 'tower' | 'import'>('');
  const [notice, setNotice] = useState('');
  const query = new URLSearchParams({ ...(towerId && { towerId }), ...(search && { search }) }).toString();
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
            <button onClick={toggle('tower')}>Towers</button>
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
          <Stat icon={<Users size={20} />} label="People living or owning" value={summary.data.residents} />
        </div>
      )}
      {notice && <div className="note success">{notice}</div>}

      {panel === 'tower' && (
        <div className="card narrow">
          <h2>Towers</h2>
          <ul className="activity">
            {towers.data?.map((t) => (
              <li key={t.id}>
                <strong>{t.name}</strong>
                <span>
                  <ConfirmButton
                    label="Delete"
                    confirm="Confirm delete"
                    run={async () => {
                      await api(`${base}/towers/${t.id}`, 'DELETE');
                      towers.reload();
                    }}
                  />
                </span>
              </li>
            ))}
          </ul>
          <Form
            button="Add tower"
            submit={async (d, form) => {
              await api(`${base}/towers`, 'POST', { name: d.name });
              form.reset();
              towers.reload();
            }}
          >
            <Field label="Tower name"><input name="name" required maxLength={60} /></Field>
          </Form>
        </div>
      )}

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
                <select name="towerId" required>
                  {towers.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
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
        <select aria-label="Tower" value={towerId} onChange={(e) => { setTowerId(e.target.value); flats.setOffset(0); }}>
          <option value="">All towers</option>
          {towers.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>
      <Table
        list={flats}
        empty={search || towerId ? 'No flats match.' : 'No flats yet. Add them one by one or import a spreadsheet.'}
        columns={[
          ['Flat', (f) => <Link to={`${path}/property/${f.id}`}>{f.tower}-{f.number}</Link>],
          ['Type', (f) => f.type ?? '—'],
          ['Area', (f) => (f.area_sqft ? `${f.area_sqft} sq ft` : '—')],
          ['People', (f) => f.residents],
          ['Status', (f) => <Badge value={f.occupied ? 'occupied' : 'vacant'} />],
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
          <p className="muted">{[f.type, f.area_sqft && `${f.area_sqft} sq ft`, f.floor !== null && `floor ${f.floor}`].filter(Boolean).join(' · ')}</p>
        </div>
        {isAdmin && f.occupancies.length === 0 && f.vehicles.length === 0 && (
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
                <select name="relation">
                  {Object.entries(RELATION_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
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
            <select name="kind">
              {Object.entries(VEHICLE_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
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

function MyFlats() {
  const { base } = useSociety();
  const flats = useLoad<(FlatDetail & { relation: Occupancy['relation'] })[]>(`${base}/my-flats`);
  return (
    <>
      <header><h1>My flat</h1></header>
      <ErrorNote error={flats.error} />
      {!flats.data && !flats.error && <p className="muted">Loading…</p>}
      {flats.data?.length === 0 && <div className="card narrow"><p>No flat is linked to your email address.</p></div>}
      {flats.data?.map((f) => {
        const holder = f.relation !== 'family';
        const columns = [...personColumns];
        if (holder) {
          columns.push(['', (o) => o.relation === 'family' && (
            <ConfirmButton
              label="Remove"
              confirm="Confirm removal"
              run={async () => {
                await api(`${base}/my-flats/${f.id}/family/${o.id}`, 'DELETE');
                flats.reload();
              }}
            />
          )]);
        }
        return (
          <section key={f.id}>
            <h2>Flat {f.tower}-{f.number} <span className="chip">{RELATION_NAMES[f.relation]}</span></h2>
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
                      flats.reload();
                    }}
                  >
                    <Field label="Name"><input name="name" required maxLength={120} /></Field>
                    <Field label="Phone (optional)"><input name="phone" type="tel" /></Field>
                  </Form>
                </div>
              </>
            )}
            {holder && <FlatBilling flatId={f.id} />}
            <h2>Vehicles</h2>
            <Vehicles flat={f} canEdit={holder} url={`${base}/my-flats/${f.id}/vehicles`} reload={flats.reload} />
          </section>
        );
      })}
    </>
  );
}
