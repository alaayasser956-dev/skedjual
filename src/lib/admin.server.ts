import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Db = SupabaseClient<Database>;

/** The signed-in platform admin's email, or a refusal. */
export async function requireAdmin(supabase: Db, userId: string, claims: { email?: unknown }): Promise<string> {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
  if (!data) throw new Response("Forbidden: admin only", { status: 403 });
  return typeof claims.email === "string" ? claims.email : "";
}

export async function isAdminAccount(admin: Db, userId: string): Promise<boolean> {
  const { data, error } = await admin.from("user_roles").select("id").eq("user_id", userId).eq("role", "admin").maybeSingle();
  if (error) throw new Response("Could not check this account. Please try again.", { status: 500 });
  return !!data;
}

export async function accountOf(admin: Db, userId: string) {
  const { data } = await admin
    .from("profiles")
    .select("id, email, business_name, full_name, approval_status, is_active, features, business_module, lead_form_enabled")
    .eq("id", userId)
    .maybeSingle();
  if (!data) throw new Response("Account not found", { status: 404 });
  return { ...data, name: data.business_name || data.full_name || data.email };
}

/** Writes one line to the activity log. Returns false when it could not be saved. */
export async function recordActivity(
  admin: Db,
  by: { id: string; email: string },
  action: string,
  target: { id: string; name: string } | null,
  detail = "",
): Promise<boolean> {
  const { error } = await admin.from("admin_activity").insert({
    admin_id: by.id, admin_email: by.email, action, target_id: target?.id ?? null, target_name: target?.name ?? "", detail,
  });
  if (error) console.error("Could not record admin activity", { action, code: error.code });
  return !error;
}

/** Team and instructor logins of a business. They only make sense while the business exists. */
export async function loginsOf(admin: Db, ownerId: string): Promise<string[]> {
  const [team, instructors] = await Promise.all([
    admin.from("team_members").select("member_id").eq("owner_id", ownerId),
    admin.from("employees").select("member_id").eq("user_id", ownerId).not("member_id", "is", null),
  ]);
  if (team.error || instructors.error) throw new Response("Could not load this business's logins. Nothing was deleted.", { status: 500 });
  const ids = [...(team.data ?? []), ...(instructors.data ?? [])].map((r) => r.member_id).filter((id): id is string => !!id && id !== ownerId);
  return [...new Set(ids)];
}
