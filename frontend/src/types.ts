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
  groups: { id: string; name: string; societies: { id: string; name: string; status: string }[] }[];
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
  subscriptionBilling: {
    paid_paise: number;
    due_paise: number;
    payments: { id: string; amount_paise: number; received_on: string; reference: string | null; note: string | null }[];
  } | null;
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
  parking_slots: { id: string; number: string; vehicle_id: string | null }[];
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
  society_name?: string | null;
}

export interface VehicleRow {
  id: string;
  number: string;
  kind: keyof typeof VEHICLE_NAMES;
  flat_id: string;
  flat_number: string;
  tower: string;
  blacklisted?: boolean;
}

export interface LookupResult {
  people: {
    id: string; name: string; relation: Relation; phone: string | null; email: string | null;
    lives_here: boolean; flat_id: string; number: string; tower: string; blacklisted: boolean;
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
  facility_id: string | null;
  facility_name: string | null;
}

export interface Facility {
  id: string; name: string; description: string | null; open_time: string; close_time: string; max_hours: number | null; active: boolean;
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
  managers: { id: string; name: string; email: string }[];
  societies: { id: string; name: string; status: string }[];
}

export interface GroupOverview {
  id: string;
  name: string;
  societies: { id: string; name: string; address: string; status: string; towers: number; flats: number; occupied: number; residents: number }[];
}

export type ComplaintStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type ComplaintPriority = 'low' | 'medium' | 'high';
export const COMPLAINT_CATEGORIES = {
  plumbing: 'Plumbing', electrical: 'Electrical', lift: 'Lift', cleaning: 'Cleaning', security: 'Security',
  parking: 'Parking', noise: 'Noise', water: 'Water', other: 'Other',
};
export const STATUS_NAMES: Record<ComplaintStatus, string> = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' };

export interface ComplaintRow {
  id: string;
  number: string;
  category: keyof typeof COMPLAINT_CATEGORIES;
  priority: ComplaintPriority;
  title: string;
  status: ComplaintStatus;
  raised_by: string | null;
  assignee: string | null;
  created_at: string;
  rating: number | null;
}

export interface ComplaintDetail extends ComplaintRow {
  description: string;
  resolution_note: string | null;
  can_manage: boolean;
  can_work: boolean;
  is_owner: boolean;
  events: { id: string; actor: string | null; kind: string; body: string; internal: boolean; created_at: string }[];
}

export type NoticeKind = 'notice' | 'circular' | 'water' | 'power';
export const NOTICE_NAMES: Record<NoticeKind, string> = { notice: 'Notice', circular: 'Circular', water: 'Water update', power: 'Power update' };

export interface NoticeRow {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  audience: 'all' | 'tower' | 'role' | 'flat';
  targets: string[];
  posted_by: string | null;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface SocietyDashboard {
  flats: PropertySummary;
  month: { period: string; billedPaise: number; collectedPaise: number; pendingPaise: number };
  trend: { period: string; billedPaise: number; collectedPaise: number }[];
  complaints: { open: number; in_progress: number; resolved_this_month: number };
  upcomingBookings: { id: string; title: string; event_date: string; start_time: string; end_time: string }[];
  recentNotices: { id: string; kind: NoticeKind; title: string; created_at: string }[];
  pendingJoinRequests: number;
  attention: { bookingsPending: number; billsOverdue: number; jobsOverdue: number };
  status: string;
  subscription: { plan: string; ends_on: string } | null;
}

export interface PlatformDashboard {
  societies: { total: number; byStatus: Record<string, number> };
  registeredResidents: number;
  pendingPayments: { count: number; paise: number };
  revenueTrend: { month: string; paise: number }[];
  renewalsDue: { id: string; name: string; ends_on: string; days_left: number }[];
  recentSocieties: { id: string; name: string; status: string; created_at: string }[];
}

export const ASSET_NAMES: Record<string, string> = {
  lift: 'Lift', generator: 'Generator', water_pump: 'Water pump', electrical: 'Electrical', plumbing: 'Plumbing', cctv: 'CCTV',
  fire_safety: 'Fire safety', cleaning: 'Cleaning', garden: 'Garden', clubhouse: 'Clubhouse', hostel: 'Hostel', common_area: 'Common areas', other: 'Other',
};
export const EXPENSE_NAMES: Record<string, string> = {
  salaries: 'Salaries', repairs: 'Repairs', utilities: 'Utilities', security: 'Security', cleaning: 'Cleaning',
  garden: 'Garden', insurance: 'Insurance', events: 'Events', admin: 'Admin', other: 'Other',
};

export interface Asset {
  id: string; name: string; category: string; location: string | null; notes: string | null; repeat_days: number | null;
  active: boolean; staff_id: string | null; vendor_id: string | null; staff_name: string | null; vendor_name: string | null; next_due: string | null;
}
export interface Job {
  id: string; title: string; description: string | null; due_date: string; status: 'pending' | 'in_progress' | 'completed';
  cost_paise: number | null; completed_at: string | null; asset_id: string | null; asset_name: string | null;
  staff_id: string | null; staff_name: string | null; vendor_id: string | null; vendor_name: string | null;
}
export interface StaffMember {
  id: string; name: string; phone: string | null; job_title: string; duty_start: string | null; duty_end: string | null; duty_days: string | null; active: boolean;
}
export interface Vendor {
  id: string; name: string; phone: string | null; service: string; active: boolean; due_paise: number; jobs_done: number; contract_ends: string | null;
}
export interface VendorDetail extends Omit<Vendor, 'due_paise' | 'jobs_done' | 'contract_ends'> {
  duePaise: number;
  contracts: { id: string; title: string; starts_on: string; ends_on: string; amount_paise: number | null }[];
  history: { id: string; title: string; completed_at: string; cost_paise: number | null }[];
}
export interface Expense {
  id: string; category: string; description: string; amount_paise: number; expense_date: string; status: 'due' | 'paid';
  paid_on: string | null; reference: string | null; vendor_id: string | null; vendor_name: string | null;
}
export interface AccountsReport {
  from: string; to: string;
  rows: { month: string; incomePaise: number; expensePaise: number; netPaise: number }[];
  totals: { incomePaise: number; expensePaise: number; netPaise: number };
  expenseByCategory: { category: string; paise: number }[];
  vendorDues: { vendorId: string; vendor: string; duePaise: number; since: string }[];
  vendorPayments: { vendorId: string; vendor: string; paidPaise: number }[];
}

export type VisitorStatus = 'expected' | 'waiting' | 'approved' | 'denied' | 'inside' | 'left' | 'cancelled';
export const VISITOR_KINDS = { guest: 'Guest', delivery: 'Delivery', cab: 'Cab', service: 'Service', other: 'Other' } as const;
export interface Visitor {
  id: string; flat_id: string; flat_number: string; tower_name: string; name: string; phone: string | null;
  kind: keyof typeof VISITOR_KINDS; vehicle_number: string | null; purpose: string | null; status: VisitorStatus;
  expected_on: string | null; entered_at: string | null; left_at: string | null; created_at: string; code?: string | null;
  slot_id?: string | null; slot_number?: string | null;
}

export interface ParkingOverview {
  slots: { id: string; number: string; flat_id: string; flat_number: string; tower: string; vehicle_id: string | null; vehicle_number: string | null }[];
  vehicles: { id: string; flat_id: string; number: string; kind: string }[];
  visitorSlots: { id: string; number: string; visitor_id: string | null; visitor_name: string | null }[];
}

export interface SocietyEvent {
  id: string; title: string; description: string | null; location: string | null; starts_at: string; ends_at: string | null;
  capacity: number | null; cancelled_at: string | null; seats_taken: number; my_guests: number | null;
}
export interface Poll {
  id: string; question: string; description: string | null; closes_at: string; closed_at: string | null; open: boolean;
  total_votes: number | null;
  my_votes: { flat_id: string; flat: string; option_id: string | null }[];
  options: { id: string; label: string; votes: number | null }[];
}

export const DOC_CATEGORIES = { rules: 'Rules', minutes: 'Meeting minutes', financial: 'Financial', forms: 'Forms', legal: 'Legal', other: 'Other' } as const;
export interface SocietyDocument {
  id: string; title: string; category: keyof typeof DOC_CATEGORIES; url: string; description: string | null;
  committee_only: boolean; created_at: string; archived_at: string | null;
}
export const LISTING_KINDS = { sale: 'For sale', rent: 'For rent', wanted: 'Wanted', service: 'Service', free: 'Free' } as const;
export interface Listing {
  id: string; kind: keyof typeof LISTING_KINDS; title: string; description: string | null; price_paise: number | null;
  contact_phone: string | null; status: 'active' | 'closed' | 'removed'; created_at: string; expires_at: string;
  posted_by_name: string; flat_number: string; tower: string; is_mine: boolean;
}

export interface SupportTicket {
  id: string; number: number; subject: string; status: 'open' | 'closed'; created_at: string; last_message_at: string;
  society_id: string; society_name: string;
}
export interface SupportThread extends SupportTicket {
  messages: { id: string; body: string; from_platform: boolean; created_at: string; author: string }[];
}

export interface LostFoundItem {
  id: string; kind: 'lost' | 'found'; title: string; description: string | null; place: string | null; happened_on: string;
  contact_phone: string | null; status: 'open' | 'resolved'; resolved_note: string | null; created_at: string;
  reported_by_name: string; is_mine: boolean;
}

export const CONTACT_CATEGORIES = {
  security: 'Security', ambulance: 'Ambulance', fire: 'Fire brigade', police: 'Police', medical: 'Hospital and doctors',
  maintenance: 'Maintenance', management: 'Society management', utilities: 'Electricity, water and gas', other: 'Other',
} as const;
export interface EmergencyContact { id: string; category: keyof typeof CONTACT_CATEGORIES; name: string; phone: string; note: string | null }

export interface GroupAdmins {
  societyId: string; society: string;
  admins: { id: string; name: string; email: string; since: string }[];
  pending: { id: string; email: string; name: string; expires_at: string }[];
}

export interface DeskVisitor extends Visitor {
  waiting_minutes?: number; unanswered?: boolean; flat_phones?: { name: string; phone: string }[];
}
export interface GuardDesk {
  waiting: DeskVisitor[]; approved: DeskVisitor[]; denied: DeskVisitor[]; inside: DeskVisitor[]; expected_today: DeskVisitor[];
}
