import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/* ---------------- Instructor logins (owner only) ---------------- */

const EmployeeInput = z.object({ employeeId: z.string().uuid() });

/** Creates the instructor's login without a password and emails them a link to choose their own. */
export const studioInviteInstructor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => EmployeeInput.extend({ email: z.string().trim().toLowerCase().email().max(320) }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireOwnInstructor } = await import("./studio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const instructor = await requireOwnInstructor(context.supabase, supabaseAdmin, context.userId, data.employeeId, true);
    if (instructor.member_id) throw new Response("This instructor already has a login.", { status: 400 });
    const { data: team } = await supabaseAdmin.from("team_members").select("id").eq("employee_id", instructor.id).maybeSingle();
    if (team) throw new Response("This person already signs in with another role.", { status: 400 });

    const { createLogin } = await import("./team-owner.server");
    const memberId = await createLogin(supabaseAdmin, data.email, instructor.name);
    const { error } = await supabaseAdmin.from("employees").update({ member_id: memberId, email: data.email, invite_pending: true }).eq("id", instructor.id);
    if (error) {
      await supabaseAdmin.auth.admin.deleteUser(memberId);
      throw new Response(error.message, { status: 400 });
    }
    const { issueTeamLink } = await import("./team-invite.server");
    return issueTeamLink(supabaseAdmin, context.userId, memberId, true);
  });

/** The invitation again, or a new password link for someone who already joined. Earlier links stop working. */
export const studioSendInstructorLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => EmployeeInput.extend({ email: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireOwnInstructor } = await import("./studio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const instructor = await requireOwnInstructor(context.supabase, supabaseAdmin, context.userId, data.employeeId, true);
    if (!instructor.member_id) throw new Response("This instructor has no login yet.", { status: 400 });
    const { issueTeamLink } = await import("./team-invite.server");
    return issueTeamLink(supabaseAdmin, context.userId, instructor.member_id, data.email);
  });

export const studioRemoveInstructorLogin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => EmployeeInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireOwnInstructor } = await import("./studio.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const instructor = await requireOwnInstructor(context.supabase, supabaseAdmin, context.userId, data.employeeId, false);
    if (!instructor.member_id) return { ok: true };
    await supabaseAdmin.from("employees").update({ member_id: null, invite_pending: false }).eq("id", instructor.id);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(instructor.member_id);
    if (error) throw new Response(error.message, { status: 400 });
    return { ok: true };
  });

/* ---------------- Class changes: tell everyone booked ---------------- */

const SessionInput = z.object({ sessionId: z.string().uuid() });

/** Cancels the class with the caller's own access, then emails the clients who were booked. */
export const studioCancelClass = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => SessionInput.parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Read first: afterwards, people who had cancelled earlier look the same.
    const { data: booked } = await supabaseAdmin.from("bookings").select("id").eq("class_session_id", data.sessionId).neq("status", "cancelled");
    const { error } = await context.supabase.rpc("studio_cancel_session", { p_session_id: data.sessionId });
    if (error) throw new Response(error.message, { status: 400 });
    const { deliverBookingCancellation } = await import("@/lib/email/booking-cancelled.server");
    const results = await Promise.allSettled((booked ?? []).map((b) => deliverBookingCancellation(supabaseAdmin, b.id)));
    return { emailed: results.filter((r) => r.status === "fulfilled" && r.value.sent).length };
  });

/** Emails the clients of a class the business just moved. Call it right after saving the new time. */
export const studioNotifyClassMoved = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => SessionInput.parse(data))
  .handler(async ({ data, context }) => {
    const { data: session } = await context.supabase.from("class_sessions").select("id, user_id, starts_at, status, updated_at").eq("id", data.sessionId).maybeSingle();
    const { data: staff } = session ? await context.supabase.rpc("is_studio_staff", { _owner: session.user_id }) : { data: false };
    if (!session || !staff) throw new Response("not_allowed", { status: 403 });
    const now = Date.now();
    if (session.status !== "scheduled" || Date.parse(session.starts_at) < now || now - Date.parse(session.updated_at) > 10 * 60_000) return { emailed: 0 };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: booked } = await supabaseAdmin.from("bookings").select("id").eq("class_session_id", session.id).neq("status", "cancelled");
    const { deliverBookingConfirmation } = await import("@/lib/email/booking-confirmation.server");
    const results = await Promise.allSettled((booked ?? []).map((b) => deliverBookingConfirmation(supabaseAdmin, b.id, true, true)));
    return { emailed: results.filter((r) => r.status === "fulfilled" && r.value.sent).length };
  });

/* ---------------- Customer "My classes" (public, email-verified) ---------------- */

const LinkRequest = z.object({
  businessId: z.string().uuid(),
  email: z.string().trim().toLowerCase().email().max(320),
});

export const requestStudioCustomerLink = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => LinkRequest.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: biz } = await supabaseAdmin
      .from("profiles")
      .select("id, business_name, brand_color, business_module, approval_status, is_active, slug")
      .eq("id", data.businessId)
      .maybeSingle();
    // Same answer whether or not we know the email, so addresses can't be probed.
    const generic = { ok: true as const };
    if (!biz || biz.business_module !== "studios" || biz.approval_status !== "approved" || !biz.is_active) return generic;

    const [{ count: bookingCount }, { count: clientCount }] = await Promise.all([
      supabaseAdmin.from("bookings").select("id", { count: "exact", head: true }).eq("user_id", biz.id).ilike("customer_email", data.email),
      supabaseAdmin.from("imported_clients").select("id", { count: "exact", head: true }).eq("user_id", biz.id).ilike("email", data.email),
    ]);
    if (!bookingCount && !clientCount) return generic;

    const { randomToken, sha256Hex } = await import("./studio.server");
    const token = randomToken();
    await supabaseAdmin.from("studio_customer_links").insert({
      user_id: biz.id,
      email: data.email,
      token_hash: await sha256Hex(token),
      expires_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
    });
    const origin = process.env.PUBLIC_SITE_ORIGIN || "https://skedjual.com";
    const link = `${origin}/my-classes?b=${biz.id}&t=${token}`;
    const { sendAppEmail } = await import("./email/send-app-email.server");
    await sendAppEmail({
      templateName: "studio-access-link",
      recipientEmail: data.email,
      businessId: biz.id,
      templateData: { businessName: biz.business_name ?? "your studio", link, brandColor: biz.brand_color ?? "#111111" },
    });
    return generic;
  });

export interface CustomerClassBooking {
  id: string;
  confirmation_token: string;
  class_session_id: string;
  class_name: string;
  instructor_name: string | null;
  starts_at: string;
  duration_minutes: number;
  attendance: string | null;
  status: string;
}

export interface CustomerPackageSummary {
  id: string;
  name: string;
  sessions_total: number | null;
  sessions_remaining: number | null;
  expires_at: string | null;
  purchased_at: string;
}

export const getStudioCustomerView = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ businessId: z.string().uuid(), token: z.string().min(32).max(128) }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sha256Hex } = await import("./studio.server");
    const { data: link } = await supabaseAdmin
      .from("studio_customer_links")
      .select("email, user_id, expires_at")
      .eq("token_hash", await sha256Hex(data.token))
      .maybeSingle();
    if (!link || link.user_id !== data.businessId || Date.parse(link.expires_at) < Date.now()) {
      return { ok: false as const, reason: "expired" as const };
    }
    const email = link.email.toLowerCase();
    const since = new Date(Date.now() - 6 * 3600_000).toISOString();

    const [{ data: biz }, { data: bookings }, { data: clients }] = await Promise.all([
      supabaseAdmin.from("profiles").select("business_name, slug, studio_rules, currency, features").eq("id", link.user_id).maybeSingle(),
      supabaseAdmin
        .from("bookings")
        .select("id, confirmation_token, class_session_id, starts_at, duration_minutes, attendance, status, staff_name")
        .eq("user_id", link.user_id)
        .ilike("customer_email", email)
        .not("class_session_id", "is", null)
        .neq("status", "cancelled")
        .gte("starts_at", since)
        .order("starts_at")
        .limit(100),
      supabaseAdmin.from("imported_clients").select("id").eq("user_id", link.user_id).ilike("email", email),
    ]);

    const sessionIds = [...new Set((bookings ?? []).map((b) => b.class_session_id).filter((v): v is string => !!v))];
    const { data: sessions } = sessionIds.length
      ? await supabaseAdmin.from("class_sessions").select("id, name").in("id", sessionIds)
      : { data: [] as { id: string; name: string }[] };
    const names = new Map((sessions ?? []).map((s) => [s.id, s.name]));

    const clientIds = (clients ?? []).map((c) => c.id);
    const packagesOn = (biz?.features as Record<string, unknown> | null)?.studio_packages_enabled !== false;
    const { data: pkgs } = clientIds.length && packagesOn
      ? await supabaseAdmin
          .from("customer_packages")
          .select("id, name, sessions_total, sessions_remaining, expires_at, purchased_at, status")
          .eq("user_id", link.user_id)
          .in("client_id", clientIds)
          .eq("status", "active")
          .order("purchased_at", { ascending: false })
      : { data: [] };

    const rules = (biz?.studio_rules ?? {}) as { cancel_cutoff_hours?: number };
    return {
      ok: true as const,
      email,
      businessName: biz?.business_name ?? "Studio",
      slug: biz?.slug ?? null,
      currency: biz?.currency ?? "USD",
      showPackages: packagesOn,
      cancelCutoffHours: Number(rules.cancel_cutoff_hours) || 0,
      bookings: (bookings ?? []).map((b): CustomerClassBooking => ({
        id: b.id,
        confirmation_token: b.confirmation_token,
        class_session_id: b.class_session_id as string,
        class_name: names.get(b.class_session_id as string) ?? "Class",
        instructor_name: b.staff_name,
        starts_at: b.starts_at,
        duration_minutes: b.duration_minutes,
        attendance: b.attendance,
        status: b.status,
      })),
      packages: ((pkgs ?? []) as Array<CustomerPackageSummary & { status: string }>)
        .filter((p) => !p.expires_at || Date.parse(p.expires_at) >= Date.now())
        .map(({ status: _s, ...p }) => p),
    };
  });
