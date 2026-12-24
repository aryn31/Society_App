import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { RELATION_NAMES, VEHICLE_NAMES, type FlatDetail, type LookupResult, type Occupancy, type Tower, type VehicleRow } from '../types';
import { Badge, ConfirmButton, ErrorNote, Field, Form, Select, Table, useLoad, usePaged } from '../ui';
import { PropertyTabs } from './sections';
import { SocietyLayout, useSociety } from './society';

// --- Towers: their own page in the menu ----------------------------------------

export function TowersPage() {
  const { seesMembers } = useSociety();
  return <SocietyLayout allowed={seesMembers}><PropertyTabs /><Towers /></SocietyLayout>;
}

function Towers() {
  const { base, path, isAdmin } = useSociety();
  const towers = useLoad<Tower[]>(`${base}/towers`);
  const list = {
    rows: towers.data, more: false, offset: 0, setOffset: () => {}, error: towers.error, reload: towers.reload,
  };
  return (
    <>
      <header><h1>Towers</h1></header>
      {isAdmin && (
        <div className="card narrow">
          <h2>Add a tower</h2>
          <Form button="Add tower" submit={async (d, form) => {
            await api(`${base}/towers`, 'POST', { name: d.name });
            form.reset();
            towers.reload();
          }}>
            <Field label="Tower name"><input name="name" required maxLength={60} /></Field>
          </Form>
        </div>
      )}
      <Table
        list={list}
        empty="No towers yet. Add the first one above."
        columns={[
          ['Tower', (t) => <strong>{t.name}</strong>],
          ['Flats', (t) => <Link to={`${path}/property`}>{t.flats}</Link>],
          ['Occupied', (t) => t.occupied],
          ['Vacant', (t) => t.flats - t.occupied],
          ...(isAdmin ? [['', (t: Tower) => (
            <ConfirmButton label="Delete" confirm="Confirm delete" run={async () => {
              await api(`${base}/towers/${t.id}`, 'DELETE');
              towers.reload();
            }} />
          )] as [string, (t: Tower) => React.ReactNode]] : []),
        ]}
      />
    </>
  );
}

// --- Vehicles: register and manage ----------------------------------------------

export function VehiclesPage() {
  const { mayHaveFlat, seesLookup } = useSociety();
  return <SocietyLayout allowed={mayHaveFlat || seesLookup}><VehicleManagement /></SocietyLayout>;
}

function VehicleManagement() {
  const { seesLookup, isAdmin, base } = useSociety();
  return (
    <>
      <header><h1>Vehicle management</h1></header>
      {seesLookup ? <AllVehicles key={base} /> : <MyVehicles key={base} />}
      {isAdmin && <p className="muted">To register a vehicle for a flat, open the flat in Property.</p>}
    </>
  );
}

function AllVehicles() {
  const { base, path } = useSociety();
  const [search, setSearch] = useState('');
  const list = usePaged<VehicleRow>(`${base}/vehicles${search ? `?search=${encodeURIComponent(search)}` : ''}`);
  return (
    <>
      <div className="filters">
        <input aria-label="Search vehicles" placeholder="Search by registration number or flat (A-101)" value={search}
          onChange={(e) => { setSearch(e.target.value); list.setOffset(0); }} />
      </div>
      <Table
        list={list}
        empty={search ? 'No vehicles match.' : 'No vehicles are registered yet.'}
        columns={[
          ['Registration', (v) => <strong>{v.number}</strong>],
          ['Kind', (v) => VEHICLE_NAMES[v.kind]],
          ['Flat', (v) => <Link to={`${path}/property/${v.flat_id}`}>{v.tower}-{v.flat_number}</Link>],
        ]}
      />
    </>
  );
}

function MyVehicles() {
  const { base } = useSociety();
  const flats = useLoad<(FlatDetail & { relation: Occupancy['relation'] })[]>(`${base}/my-flats`);
  return (
    <>
      <ErrorNote error={flats.error} />
      {!flats.data && !flats.error && <p className="muted">Loading…</p>}
      {flats.data?.length === 0 && <div className="card narrow"><p>No flat is linked to your email address.</p></div>}
      {flats.data?.map((f) => {
        const holder = f.relation !== 'family';
        return (
          <section key={f.id}>
            <h2>Flat {f.tower}-{f.number} <span className="chip">{RELATION_NAMES[f.relation]}</span></h2>
            <div className="card narrow">
              {f.vehicles.length === 0 && <p className="muted">No vehicles registered.</p>}
              <ul className="activity">
                {f.vehicles.map((v) => (
                  <li key={v.id}>
                    <span><strong>{v.number}</strong><small>{VEHICLE_NAMES[v.kind]}</small></span>
                    {holder && <span><ConfirmButton label="Remove" confirm="Confirm removal" run={async () => {
                      await api(`${base}/my-flats/${f.id}/vehicles/${v.id}`, 'DELETE');
                      flats.reload();
                    }} /></span>}
                  </li>
                ))}
              </ul>
              {holder ? (
                <Form button="Register vehicle" submit={async (d, form) => {
                  await api(`${base}/my-flats/${f.id}/vehicles`, 'POST', { number: d.number, kind: d.kind });
                  form.reset();
                  flats.reload();
                }}>
                  <Field label="Registration number"><input name="number" required maxLength={20} /></Field>
                  <Field label="Kind">
                    <Select name="kind">
                      {Object.entries(VEHICLE_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </Select>
                  </Field>
                </Form>
              ) : <p className="muted">Only the owner or tenant can register vehicles.</p>}
            </div>
          </section>
        );
      })}
    </>
  );
}

// --- Directory: who is this? -------------------------------------------------------

export function LookupPage() {
  const { seesLookup } = useSociety();
  return <SocietyLayout allowed={seesLookup}><Lookup /></SocietyLayout>;
}

function Lookup() {
  const { base, path, seesMembers } = useSociety();
  const [term, setTerm] = useState('');
  const [search, setSearch] = useState('');
  const result = useLoad<LookupResult>(`${base}/lookup?search=${encodeURIComponent(search)}&limit=50`);
  const found = search.length > 0 ? result.data : undefined;
  return (
    <>
      <header><div><h1>Directory</h1><p className="muted">Find out who someone is: search by name, phone, flat or vehicle number.</p></div></header>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); setSearch(term.trim()); }}>
        <input aria-label="Search" autoFocus placeholder="Name, phone, A-101 or MH12AB1234" value={term} onChange={(e) => setTerm(e.target.value)} />
        <button className="primary">Search</button>
      </form>
      <ErrorNote error={search ? result.error : null} />
      {search && !found && !result.error && <p className="muted">Searching…</p>}
      {found && (
        <>
          <h2>People</h2>
          <div className="card">
            {found.people.length === 0 && <p className="muted">Nobody matches.</p>}
            <ul className="activity">
              {found.people.map((p) => (
                <li key={p.id}>
                  <span>
                    <strong>{p.name} {p.blacklisted && <Badge value="blacklisted" />}</strong>
                    <small>{RELATION_NAMES[p.relation]}{p.lives_here ? '' : ' · lives elsewhere'}{p.phone ? ` · ${p.phone}` : ''}</small>
                  </span>
                  <span>{seesMembers ? <Link to={`${path}/property/${p.flat_id}`}>{p.tower}-{p.number}</Link> : <strong>{p.tower}-{p.number}</strong>}</span>
                </li>
              ))}
            </ul>
          </div>
          <h2>Vehicles</h2>
          <div className="card">
            {found.vehicles.length === 0 && <p className="muted">No vehicle matches.</p>}
            <ul className="activity">
              {found.vehicles.map((v) => (
                <li key={v.id}>
                  <span><strong>{v.number} {v.blacklisted && <Badge value="blacklisted" />}</strong><small>{VEHICLE_NAMES[v.kind]}</small></span>
                  <strong>{v.tower}-{v.flat_number}</strong>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </>
  );
}
