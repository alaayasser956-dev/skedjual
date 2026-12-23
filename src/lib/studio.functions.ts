import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/* ---------------- Instructor logins (owner only) ---------------- */

const LoginInput = z.object({
  employeeId: z.string().uuid(),
  email: z.string().email().max(320).optional(),
  password: z.string().min(8).max(128).optional(),
});

export const studioSaveInstructorLogin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => LoginInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireStudioOwner } = await import("./studio.server");
    await requireStudioOwner(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: emp } = await supabaseAdmin
      .from("employees")
      .select("id, user_id, name, member_id")
      .eq("id", data.employeeId)
      .maybeSingle();
    if (!emp || emp.user_id !== context.userId) throw new Response("Instructor not found", { status: 404 });

    if (emp.member_id) {
      const patch: { email?: string; password?: string; email_confirm?: boolean } = {};
      if (data.email) { patch.email = data.email; patch.email_confirm = true; }
      if (data.password) patch.password = data.password;
      if (Object.keys(patch).length > 0) {
        const { error } = await supabaseAdmin.auth.admin.updateUserById(emp.member_id, patch);
        if (error) throw new Response(error.message, { status: 400 });
      }
      if (data.email) await supabaseAdmin.from("employees").update({ email: data.email }).eq("id", emp.id);
      return { ok: true, created: false };
    }

    if (!data.email || !data.password) throw new Response("Email and password are required", { status: 400 });
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: emp.name },
    });
    if (error || !created.user) throw new Response(error?.message ?? "Could not create this login", { status: 400 });
    const memberId = created.user.id;
    const { error: linkErr } = await supabaseAdmin
      .from("employees")
      .update({ member_id: memberId, email: data.email })
      .eq("id", emp.id);
    if (linkErr) {
      await supabaseAdmin.auth.admin.deleteUser(memberId);
      throw new Response(linkErr.message, { status: 400 });
    }
    // Instructors sign in against the studio, so keep their own profile out of the approval queue.
    await supabaseAdmin
      .from("profiles")
      .update({ approval_status: "approved", is_active: true, full_name: emp.name })
      .eq("id", memberId);
    return { ok: true, created: true };
  });

export const studioRemoveInstructorLogin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ employeeId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireStudioOwner } = await import("./studio.server");
    await requireStudioOwner(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: emp } = await supabaseAdmin
      .from("employees")
      .select("id, user_id, member_id")
      .eq("id", data.employeeId)
      .maybeSingle();
    if (!emp || emp.user_id !== context.userId) throw new Response("Instructor not found", { status: 404 });
    if (!emp.member_id) return { ok: true };
    await supabaseAdmin.from("employees").update({ member_id: null }).eq("id", emp.id);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(emp.member_id);
    if (error) throw new Response(error.message, { status: 400 });
    return { ok: true };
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
      supabaseAdmin.from("profiles").select("business_name, slug, studio_rules, currency").eq("id", link.user_id).maybeSingle(),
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
    const { data: pkgs } = clientIds.length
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
