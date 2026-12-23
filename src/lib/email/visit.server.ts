import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { joinNames } from "@/lib/salon";

export interface VisitPart {
  id: string;
  name: string;
  starts_at: string;
  duration_minutes: number;
  status: Database["public"]["Enums"]["booking_status"];
  staff_id: string | null;
  staff_name: string | null;
}

/**
 * Every service of a salon visit, in order, or null for a booking that is not part of one. Emails and tickets
 * are sent once per visit: services cancelled on their own are left out, unless the whole visit was cancelled
 * or the cancelled ones were asked for.
 */
export async function loadVisitParts(
  supabase: SupabaseClient<any, any, any>,
  booking: { user_id: string; visit_id?: string | null },
  want: "live" | "cancelled" = "live",
): Promise<VisitPart[] | null> {
  if (!booking.visit_id) return null;
  const { data } = await supabase
    .from("bookings")
    .select("id, service_id, starts_at, duration_minutes, status, staff_id, staff_name")
    .eq("visit_id", booking.visit_id)
    .eq("user_id", booking.user_id)
    .order("starts_at").order("id");
  if (!data?.length) return null;
  const chosen = data.filter((r) => (r.status === "cancelled") === (want === "cancelled"));
  const rows = chosen.length ? chosen : data;
  const ids = [...new Set(rows.flatMap((r) => r.service_id ?? []))];
  const { data: services } = await supabase.from("services").select("id, name").eq("user_id", booking.user_id).in("id", ids);
  const names = new Map((services ?? []).map((s) => [s.id as string, s.name as string]));
  return rows.map(({ service_id, ...r }) => ({ ...r, name: names.get(service_id) ?? "Service" }));
}

export const partNames = (parts: { name: string }[]) => joinNames(parts.map((p) => p.name));

/** Everyone who works on these services, each named once. */
export const partStaff = (parts: { staff_name: string | null }[]) => joinNames([...new Set(parts.flatMap((p) => p.staff_name ?? []))]);

/** The people doing these services who have an email, each with only their own services. */
export async function staffShares(supabase: SupabaseClient<any, any, any>, ownerId: string, parts: VisitPart[]): Promise<{ id: string; email: string; parts: VisitPart[] }[]> {
  const ids = [...new Set(parts.flatMap((p) => p.staff_id ?? []))];
  if (!ids.length) return [];
  const { data } = await supabase.from("employees").select("id, email").eq("user_id", ownerId).eq("is_active", true).in("id", ids);
  return (data ?? []).flatMap((e) => (e.email?.includes("@") ? [{ id: e.id, email: e.email, parts: parts.filter((p) => p.staff_id === e.id) }] : []));
}
