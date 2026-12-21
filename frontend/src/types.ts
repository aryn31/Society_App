export type Role = 'society_admin' | 'treasurer' | 'committee' | 'resident' | 'guard' | 'staff';

export const ROLE_NAMES: Record<Role, string> = {
  society_admin: 'Society admin',
  treasurer: 'Treasurer',
  committee: 'Committee member',
  resident: 'Resident',
  guard: 'Security guard',
  staff: 'Staff',
};

export interface Me {
  id: string;
  email: string;
  name: string;
  platformOwner: boolean;
  societies: { id: string; name: string; status: string; roles: Role[] }[];
}

export interface Society {
  id: string;
  name: string;
  address: string;
  registration_details: string | null;
  status: string;
  created_at: string;
  group_id?: string | null;
  rules: string | null;
  emergency_contacts: { name: string; phone: string }[];
}

export type Relation = 'owner' | 'tenant' | 'family';

export const RELATION_NAMES: Record<Relation, string> = { owner: 'Owner', tenant: 'Tenant', family: 'Family' };
export const VEHICLE_NAMES = { car: 'Car', two_wheeler: 'Two-wheeler', other: 'Other' };

export interface Plan {
  id: string;
  name: string;
  period: 'monthly' | 'quarterly' | 'yearly';
  price_paise: number;
  active: boolean;
}

export interface PlatformSociety {
  id: string;
  name: string;
  address: string;
  registration_details: string | null;
  status: string;
  created_at: string;
  progress: Record<'adminJoined' | 'profileCompleted' | 'flatsAdded' | 'residentsAdded' | 'planChosen', boolean>;
  subscription: (Pick<Plan, 'name' | 'period' | 'price_paise'> & { plan_id: string; starts_on: string; ends_on: string }) | null;
}

export interface PropertySummary {
  towers: number;
  flats: number;
  occupied: number;
  vacant: number;
  rented: number;
  residents: number;
}

export interface Tower {
  id: string;
  name: string;
  flats: number;
  occupied: number;
}

export type Living = 'owner' | 'rented' | null;
export const LIVING_NAMES = { owner: 'Owner-occupied', rented: 'Rented (tenant)' };

export interface FlatRow {
  id: string;
  tower: string;
  number: string;
  floor: number | null;
  type: string | null;
  area_sqft: number | null;
  residents: number;
  occupied: boolean;
  living: Living;
}

export interface Occupancy {
  id: string;
  relation: Relation;
  name: string;
  email: string | null;
  phone: string | null;
  lives_here: boolean;
  moved_in: string;
  moved_out: string | null;
}

export interface FlatDetail extends Omit<FlatRow, 'residents' | 'occupied'> {
  occupancies: Occupancy[];
  vehicles: { id: string; number: string; kind: keyof typeof VEHICLE_NAMES }[];
}

export interface JoinRequest {
  id: string;
  name: string;
  email: string;
  flat: string;
  relation: Relation;
  created_at: string;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  since: string;
}

export interface Invitation {
  id: string;
  name: string;
  email: string;
  role: Role;
  expires_at: string;
}

export interface AuditEntry {
  id: string;
  action: string;
  actor_name: string | null;
  detail: Record<string, unknown>;
  created_at: string;
}

export interface VehicleRow {
  id: string;
  number: string;
  kind: keyof typeof VEHICLE_NAMES;
  flat_id: string;
  flat_number: string;
  tower: string;
}

export interface LookupResult {
  people: {
    id: string; name: string; relation: Relation; phone: string | null; email: string | null;
    lives_here: boolean; flat_id: string; number: string; tower: string;
  }[];
  vehicles: VehicleRow[];
}

export type BookingStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface Booking {
  id: string;
  title: string;
  event_date: string;
  start_time: string;
  end_time: string;
  guests: number | null;
  note: string | null;
  status: BookingStatus;
  booked_by: string | null;
}

export const BLACKLIST_NAMES = { resident: 'Resident', visitor: 'Visitor', vendor: 'Vendor / staff', other: 'Other' };

export interface BlacklistEntry {
  id: string;
  kind: keyof typeof BLACKLIST_NAMES;
  name: string;
  phone: string | null;
  flat_label: string | null;
  vehicle_number: string | null;
  reason: string;
  created_at: string;
  lifted_at: string | null;
  lift_note: string | null;
  added_by: string | null;
}

export interface SocietyGroup {
  id: string;
  name: string;
  societies: { id: string; name: string; status: string }[];
}
