import { useState } from 'react';
import { api } from '../api';
import type { ParkingOverview } from '../types';
import { ConfirmButton, ErrorNote, Field, Form, Select, useLoad } from '../ui';
import { SocietyLayout, useSociety } from './society';

export function ParkingPage() {
  const { seesParking } = useSociety();
  return <SocietyLayout allowed={seesParking}><Parking /></SocietyLayout>;
}

function Parking() {
  const { base, isAdmin } = useSociety();
  const data = useLoad<ParkingOverview>(`${base}/parking`);
  const [error, setError] = useState<unknown>(null);
  const setVehicle = async (slotId: string, vehicleId: string) => {
    try { await api(`${base}/parking/${slotId}/vehicle`, 'POST', vehicleId ? { vehicleId } : {}); setError(null); data.reload(); } catch (e) { setError(e); }
  };
  const d = data.data;
  return (
    <>
      <header><div><h1>Parking</h1><p className="muted">Each flat's slots and the vehicle parked in them, and the slots kept for visitors.</p></div></header>
      <ErrorNote error={error ?? data.error} />
      <h2>Flat slots</h2>
      <div className="card">
        {d?.slots.length === 0 && <p className="muted">No parking slots yet. Add them from a flat's page under Property.</p>}
        {!!d?.slots.length && (
          <div className="scroll"><table>
            <thead><tr><th>Slot</th><th>Flat</th><th>Vehicle</th></tr></thead>
            <tbody>
              {d.slots.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.number}</strong></td>
                  <td>{s.tower} {s.flat_number}</td>
                  <td>
                    {isAdmin ? (
                      <Select aria-label={`Vehicle in ${s.number}`} value={s.vehicle_id ?? ''} onChange={(e) => void setVehicle(s.id, e.target.value)}>
                        <option value="">Empty</option>
                        {d.vehicles.filter((v) => v.flat_id === s.flat_id).map((v) => <option key={v.id} value={v.id}>{v.number}</option>)}
                      </Select>
                    ) : (s.vehicle_number ?? 'Empty')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      <h2>Visitor slots</h2>
      <div className="card narrow">
        {d?.visitorSlots.length === 0 && <p className="muted">No visitor slots.</p>}
        <ul className="activity">
          {d?.visitorSlots.map((s) => (
            <li key={s.id}>
              <span><strong>{s.number}</strong> <small>{s.visitor_name ? `In use by ${s.visitor_name}` : 'Free'}</small></span>
              {isAdmin && !s.visitor_id && (
                <span><ConfirmButton label="Remove" confirm="Confirm removal" run={async () => { await api(`${base}/visitor-slots/${s.id}`, 'DELETE'); data.reload(); }} /></span>
              )}
            </li>
          ))}
        </ul>
        {isAdmin && (
          <Form button="Add visitor slot" submit={async (x, form) => { await api(`${base}/visitor-slots`, 'POST', { number: x.number }); form.reset(); data.reload(); }}>
            <Field label="Slot number"><input name="number" required maxLength={20} placeholder="V-1" /></Field>
          </Form>
        )}
      </div>
    </>
  );
}
