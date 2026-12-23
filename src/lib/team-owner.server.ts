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

type Admin = Pick<SupabaseClient<Database>, "from">;

/** The caller is an approved owner and this login is on their team. */
export async function requireOwnMember(supabase: Admin, admin: Admin, ownerId: string, memberId: string) {
  await requireApprovedOwner(supabase, ownerId);
  const { data } = await admin.from("team_members").select("owner_id").eq("member_id", memberId).maybeSingle();
  if (!data || data.owner_id !== ownerId) throw new Response("Team account not found", { status: 404 });
}

/** The stored access for a login, after checking that the employee and locations belong to this business. */
export async function accessRow(admin: Admin, ownerId: string, data: {
  fullName: string;
  access: "full" | "custom";
  permissions: Record<string, boolean | undefined>;
  locationIds: string[];
  ownBookingsOnly: boolean;
  employeeId: string | null;
  bookingEmailsEnabled: boolean;
}) {
  const custom = data.access === "custom";
  const own = custom && data.ownBookingsOnly;
  if (own && !data.employeeId) throw new Response("Someone who sees only their own bookings must also take bookings.", { status: 400 });
  if (data.employeeId) {
    const { data: employee } = await admin.from("employees").select("user_id, member_id").eq("id", data.employeeId).maybeSingle();
    if (!employee || employee.user_id !== ownerId) throw new Response("Employee not found", { status: 404 });
    if (employee.member_id) throw new Response("This person already signs in as an instructor.", { status: 400 });
  }
  const locationIds = custom ? [...new Set(data.locationIds)] : [];
  if (locationIds.length > 0) {
    const { data: found } = await admin.from("locations").select("id").eq("user_id", ownerId).in("id", locationIds);
    if ((found ?? []).length !== locationIds.length) throw new Response("Location not found", { status: 404 });
  }
  return {
    full_name: data.fullName.trim() || null,
    access: data.access,
    permissions: custom ? data.permissions : {},
    location_ids: locationIds,
    own_bookings_only: own,
    employee_id: data.employeeId,
    booking_emails_enabled: data.bookingEmailsEnabled,
  };
}

/** Creates a login nobody knows the password of; the person chooses one through their invitation. */
export async function createLogin(admin: Pick<SupabaseClient<Database>, "from" | "auth">, email: string, name: string) {
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: `${crypto.randomUUID()}${crypto.randomUUID()}`,
    email_confirm: false,
    user_metadata: { full_name: name },
  });
  if (error || !created.user) {
    const taken = error?.code === "email_exists" || /already/i.test(error?.message ?? "");
    throw new Response(taken ? "This email already has a Skedjual account. Use a different one." : error?.message ?? "Could not create this account", { status: 400 });
  }
  // They sign in against the owner's business, so keep their own profile row out of the approval queue.
  await admin.from("profiles").update({ approval_status: "approved", is_active: true, full_name: name || null }).eq("id", created.user.id);
  return created.user.id;
}
