import type { WorkingHours } from "@/lib/availability";

export interface StaffMember {
  id: string;
  name: string;
  email?: string | null;
  image_url?: string | null;
  has_own_schedule?: boolean;
  working_hours?: WorkingHours | null;
  is_active?: boolean;
}

export interface BusinessLocation {
  id: string;
  name: string;
  address: string | null;
  maps_url: string | null;
}

export interface ServiceCategory {
  id: string;
  name: string;
  description: string | null;
  location_ids: string[];
  sort_order: number;
  location_sort?: Record<string, number> | null;
}

export interface Service {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  has_duration: boolean;
  has_schedule?: boolean;
  has_time?: boolean;
  price_cents: number;
  is_active: boolean;
  slot_interval_minutes: number | null;
  slot_capacity: number | null;
  staff_members?: StaffMember[] | null;
  location_id: string | null;
  category_id: string | null;
  working_hours: WorkingHours;
}
