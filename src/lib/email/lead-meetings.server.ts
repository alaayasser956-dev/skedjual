import type { SupabaseClient } from "@supabase/supabase-js";
import { LEAD_MEETING_NOTE } from "@/lib/booking-ticket";

/**
 * Server-only: which of these bookings were reserved through the lead form.
 * Lead form meetings never get a check-in QR code. The booking note is checked
 * too, so a meeting still counts after its lead has been deleted.
 */
export async function findLeadMeetings(
  supabase: SupabaseClient<any, any, any>,
  bookings: Array<{ id: string; notes: string | null }>,
): Promise<Set<string>> {
  const found = new Set(bookings.filter((b) => b.notes === LEAD_MEETING_NOTE).map((b) => b.id));
  const rest = bookings.filter((b) => !found.has(b.id)).map((b) => b.id);
  for (let i = 0; i < rest.length; i += 100) {
    const { data, error } = await supabase
      .from("lead_submissions")
      .select("booking_id")
      .in("booking_id", rest.slice(i, i + 100));
    if (error) console.error("lead meeting lookup failed", error.code);
    for (const row of data ?? []) if (row.booking_id) found.add(row.booking_id);
  }
  return found;
}
