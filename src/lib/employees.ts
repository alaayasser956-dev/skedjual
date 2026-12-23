import { supabase } from "@/lib/data-client";
import type { WorkingHours } from "@/lib/availability";

export interface Employee {
  id: string;
  name: string;
  email: string | null;
  image_url: string | null;
  has_own_schedule: boolean;
  working_hours: WorkingHours | null;
  is_active: boolean;
  /** Set when this is a Studios instructor with their own login. */
  member_id?: string | null;
  invite_pending?: boolean;
}

/** Shape stored on services.staff_members (a snapshot read by booking + emails). */
export const toStaffSnapshot = (e: Employee) => ({
  id: e.id,
  name: e.name,
  email: e.email,
  image_url: e.image_url,
  has_own_schedule: e.has_own_schedule,
  working_hours: e.has_own_schedule ? e.working_hours : null,
  is_active: e.is_active,
});

export async function fetchEmployees(bizId: string): Promise<Employee[]> {
  const { data } = await supabase
    .from("employees")
    .select("id, name, email, image_url, has_own_schedule, working_hours, is_active, member_id, invite_pending")
    .eq("user_id", bizId)
    .order("name");
  return (data ?? []) as unknown as Employee[];
}

type StaffArr = Array<ReturnType<typeof toStaffSnapshot>>;

async function rewriteServices(bizId: string, fn: (arr: StaffArr) => StaffArr | null) {
  const { data } = await supabase.from("services").select("id, staff_members").eq("user_id", bizId);
  for (const s of data ?? []) {
    const arr = (Array.isArray(s.staff_members) ? s.staff_members : []) as StaffArr;
    const next = fn(arr);
    if (next) await supabase.from("services").update({ staff_members: JSON.parse(JSON.stringify(next)) }).eq("id", s.id);
  }
}

/** Push an edited employee's details into every service that lists them. */
export const syncEmployeeIntoServices = (bizId: string, e: Employee) =>
  rewriteServices(bizId, (arr) =>
    arr.some((m) => m.id === e.id) ? arr.map((m) => (m.id === e.id ? toStaffSnapshot(e) : m)) : null,
  );

export const removeEmployeeFromServices = (bizId: string, id: string) =>
  rewriteServices(bizId, (arr) => (arr.some((m) => m.id === id) ? arr.filter((m) => m.id !== id) : null));
