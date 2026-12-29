// Shapes of the API's JSON. They mirror docs/api.md.

export type DocumentType =
  | "driver_license"
  | "insurance"
  | "vehicle_registration"
  | "permit"
  | "custom";

export type DocumentStatus = "valid" | "expiring_soon" | "expired";

export type ReminderStyle = "each" | "digest";

// What the user has seen or done in the getting-started journey (remembered by the server).
export interface Onboarding {
  tour_done?: boolean;
  checklist_dismissed?: boolean;
  settings_reviewed?: boolean;
}

// How much of the app the user has used so far (counted from their real data).
export interface OnboardingProgress {
  documents: number;
  vehicles: number;
  renewals: number;
  renewals_with_cost: number;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  timezone: string;
  reminder_style: ReminderStyle;
  report_emails: boolean;
  onboarding: Onboarding;
  created_at: string;
}

export interface Vehicle {
  id: string;
  nickname: string;
  plate_number: string;
  make: string | null;
  model: string | null;
  year: number | null;
  created_at: string;
  updated_at: string;
}

export interface VehicleInput {
  nickname: string;
  plate_number: string;
  make?: string | null;
  model?: string | null;
  year?: number | null;
}

export interface Doc {
  id: string;
  vehicle_id: string | null;
  type: DocumentType;
  custom_type_label: string | null;
  title: string;
  document_number: string | null;
  issue_date: string | null;
  expiry_date: string;
  reminder_offsets: number[];
  notes: string | null;
  created_at: string;
  updated_at: string;
  status: DocumentStatus;
  days_left: number;
}

export interface DocInput {
  vehicle_id?: string | null;
  type: DocumentType;
  custom_type_label?: string | null;
  title: string;
  document_number?: string | null;
  issue_date?: string | null;
  expiry_date: string;
  reminder_offsets?: number[];
  notes?: string | null;
}

export interface RenewInput {
  new_expiry: string;
  cost?: string | null;
  notes?: string | null;
}

export interface Renewal {
  id: string;
  previous_expiry: string;
  new_expiry: string;
  renewed_on: string;
  cost: string | null;
  notes: string | null;
}

export interface Dashboard {
  today: string;
  counts: { expired: number; expiring_soon: number; valid: number; total: number };
  expired: Doc[];
  expiring_soon: Doc[];
  valid: Doc[];
}

export interface RenewalChanges {
  // null clears the value; leaving a key out leaves it unchanged.
  cost?: string | null;
  notes?: string | null;
}

export interface MonthCost {
  month: number;
  total: string;
  renewals: number;
}

export interface CostBucket {
  label: string;
  total: string;
  renewals: number;
}

export interface VehicleCost extends CostBucket {
  vehicle_id: string | null;
}

export interface MissingCost {
  renewal_id: string;
  document_id: string;
  title: string;
  renewed_on: string;
}

export interface CostReport {
  year: number;
  currency: string;
  available_years: number[];
  totals: { total: string; previous_year_total: string; renewals: number; renewals_with_cost: number };
  by_month: MonthCost[];
  by_type: CostBucket[];
  by_vehicle: VehicleCost[];
  missing_cost: MissingCost[];
  missing_cost_count: number;
}

export interface Attachment {
  id: string;
  filename: string;
  size_bytes: number;
  created_at: string;
}
