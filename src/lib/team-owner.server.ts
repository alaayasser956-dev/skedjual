import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { isApprovedOwner } from "./account-security";

export async function requireApprovedOwner(supabase: Pick<SupabaseClient<Database>, "from">, userId: string) {
  const [profile, membership, instructor] = await Promise.all([
    supabase.from("profiles").select("approval_status, is_active").eq("id", userId).maybeSingle(),
    supabase.from("team_members").select("id").eq("member_id", userId).maybeSingle(),
    // Studio instructor logins are staff, never owners.
    supabase.from("employees").select("id").eq("member_id", userId).maybeSingle(),
  ]);
  if (profile.error || membership.error || instructor.error || !isApprovedOwner(profile.data, membership.data !== null || instructor.data !== null)) {
    throw new Response("Only an approved, active business owner can manage team accounts.", { status: 403 });
  }
}
