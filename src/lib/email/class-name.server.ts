import type { SupabaseClient } from "@supabase/supabase-js";

/** The name of the Studio class a booking is for: class bookings have no service to name in emails. */
export async function className(supabase: SupabaseClient<any, any, any>, sessionId: string | null | undefined): Promise<string | undefined> {
  if (!sessionId) return undefined;
  const { data } = await supabase.from("class_sessions").select("name").eq("id", sessionId).maybeSingle();
  return data?.name;
}
