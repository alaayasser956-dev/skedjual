import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BUSINESS_MODULES, FEATURE_KEYS } from "./admin-accounts";

/*
 * Everything a platform admin can do. Each action checks the admin role, uses the service client and
 * leaves a line in the activity log. Call them through `callServer`, because a refusal comes back as a value.
 */

const UserInput = z.object({ userId: z.string().uuid() });

const CreateAccountInput = z.object({
  email: z.string().email().max(320),
  password: z.string().min(8).max(128),
  businessName: z.string().min(1).max(200),
  fullName: z.string().max(200).optional().default(""),
  isAdmin: z.boolean().default(false),
  module: z.enum(BUSINESS_MODULES).default("standard"),
});

export const adminCreateAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => CreateAccountInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, recordActivity } = await import("./admin.server");
    const by = { id: context.userId, email: await requireAdmin(context.supabase, context.userId, context.claims) };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const makeAdmin = async (userId: string) => {
      const { error } = await supabaseAdmin.from("user_roles").upsert({ user_id: userId, role: "admin" }, { onConflict: "user_id,role", ignoreDuplicates: true });
      if (error) throw new Response(error.message, { status: 400 });
      await recordActivity(supabaseAdmin, by, "admin_added", { id: userId, name: data.email });
    };

    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { business_name: data.businessName, full_name: data.fullName },
    });
    if (error || !created.user) {
      const exists = /already been registered|already exists|email_exists/i.test(error?.message ?? "");
      if (exists && data.isAdmin) {
        const { data: prof } = await supabaseAdmin.from("profiles").select("id").ilike("email", data.email.replace(/[\\%_]/g, "\\$&")).maybeSingle();
        if (!prof) throw new Response("That email exists but its account could not be found.", { status: 400 });
        await makeAdmin(prof.id);
        return { id: prof.id, promoted: true };
      }
      throw new Response(exists ? "An account with this email already exists." : (error?.message ?? "Failed to create user"), { status: 400 });
    }

    // The sign-up trigger has already made the profile, waiting for approval.
    const id = created.user.id;
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({ approval_status: "approved", is_active: true, business_name: data.businessName, full_name: data.fullName || null, business_module: data.module })
      .eq("id", id);
    if (profileError) throw new Response(`The account was created but not approved: ${profileError.message}`, { status: 400 });
    if (data.isAdmin) await makeAdmin(id);
    else await recordActivity(supabaseAdmin, by, "account_created", { id, name: data.businessName });
    return { id, promoted: false };
  });

export const adminRevokeAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => UserInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, accountOf, recordActivity } = await import("./admin.server");
    const by = { id: context.userId, email: await requireAdmin(context.supabase, context.userId, context.claims) };
    if (data.userId === context.userId) throw new Response("You can't remove your own admin access. Ask another admin to do it.", { status: 400 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const account = await accountOf(supabaseAdmin, data.userId);
    const { error } = await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId).eq("role", "admin");
    if (error) throw new Response(error.message, { status: 400 });
    await recordActivity(supabaseAdmin, by, "admin_removed", { id: account.id, name: account.email });
    return { ok: true };
  });

export const adminSetApproval = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => UserInput.extend({ status: z.enum(["approved", "rejected"]) }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, accountOf, recordActivity } = await import("./admin.server");
    const by = { id: context.userId, email: await requireAdmin(context.supabase, context.userId, context.claims) };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const account = await accountOf(supabaseAdmin, data.userId);
    // Only the change itself sends an email, so a second click or a second admin can't send it again.
    const { data: changed, error } = await supabaseAdmin
      .from("profiles")
      .update({ approval_status: data.status })
      .eq("id", data.userId)
      .neq("approval_status", data.status)
      .select("id");
    if (error) throw new Response(error.message, { status: 400 });
    if (!changed?.length) return { emailed: true };
    await recordActivity(supabaseAdmin, by, data.status === "approved" ? "account_approved" : "account_rejected", account);
    const { sendAppEmail } = await import("./email/send-app-email.server");
    const result = await sendAppEmail({
      templateName: data.status === "approved" ? "account-approved" : "account-declined",
      recipientEmail: account.email,
      businessId: account.id,
      idempotencyKey: `account-${data.status}-${account.id}-${Date.now()}`,
      templateData: { businessName: account.business_name || "Your business", email: account.email },
    });
    return { emailed: result.success };
  });

export const adminSetAccountActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => UserInput.extend({ isActive: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, accountOf, recordActivity } = await import("./admin.server");
    const by = { id: context.userId, email: await requireAdmin(context.supabase, context.userId, context.claims) };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const account = await accountOf(supabaseAdmin, data.userId);
    const { error } = await supabaseAdmin.from("profiles").update({ is_active: data.isActive }).eq("id", data.userId);
    if (error) throw new Response(error.message, { status: 400 });
    await recordActivity(supabaseAdmin, by, data.isActive ? "account_activated" : "account_deactivated", account);
    return { ok: true };
  });

const OptionInput = UserInput.extend({
  option: z.discriminatedUnion("type", [
    z.object({ type: z.literal("feature"), key: z.enum(FEATURE_KEYS), on: z.boolean() }),
    z.object({ type: z.literal("lead_form"), on: z.boolean() }),
    z.object({ type: z.literal("module"), module: z.enum(BUSINESS_MODULES) }),
  ]),
});

/** What a business has: one feature switch, the lead form, or its module. */
export const adminSetOption = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => OptionInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, accountOf, recordActivity } = await import("./admin.server");
    const by = { id: context.userId, email: await requireAdmin(context.supabase, context.userId, context.claims) };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const account = await accountOf(supabaseAdmin, data.userId);
    const { option } = data;
    const change =
      option.type === "feature" ? { features: { ...((account.features ?? {}) as Record<string, boolean>), [option.key]: option.on } }
      : option.type === "lead_form" ? { lead_form_enabled: option.on }
      : { business_module: option.module };
    const { error } = await supabaseAdmin.from("profiles").update(change).eq("id", data.userId);
    if (error) throw new Response(error.message, { status: 400 });
    const detail = option.type === "module" ? option.module : `${option.type === "feature" ? option.key : "lead_form"}:${option.on ? "on" : "off"}`;
    await recordActivity(supabaseAdmin, by, option.type === "module" ? "module_changed" : "switch_changed", account, detail);
    return { ok: true };
  });

/** Deletes the business with its team and instructor logins, so no one is left with a login to nothing. */
export const adminDeleteAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => UserInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, accountOf, isAdminAccount, loginsOf, recordActivity } = await import("./admin.server");
    const by = { id: context.userId, email: await requireAdmin(context.supabase, context.userId, context.claims) };
    if (data.userId === context.userId) throw new Response("You can't delete your own account.", { status: 400 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const account = await accountOf(supabaseAdmin, data.userId);
    if (await isAdminAccount(supabaseAdmin, data.userId)) throw new Response("This account is an admin. Remove its admin access in Settings first.", { status: 400 });

    const logins = await loginsOf(supabaseAdmin, data.userId);
    let removed = 0;
    for (const login of logins) {
      // An admin who also helps in this business keeps their login.
      if (login === context.userId || (await isAdminAccount(supabaseAdmin, login))) continue;
      const { error } = await supabaseAdmin.auth.admin.deleteUser(login);
      if (error) throw new Response(`Could not delete one of its team logins (${error.message}). The business itself was not deleted; please try again.`, { status: 400 });
      removed++;
    }
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw new Response(error.message, { status: 400 });
    await recordActivity(supabaseAdmin, by, "account_deleted", account, removed ? `${removed} team ${removed === 1 ? "login" : "logins"} deleted too` : "");
    return { ok: true, removed };
  });

/** Returns a one-time sign-in token for another account. It is recorded first: no record, no access. */
export const adminImpersonateAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => UserInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, accountOf, recordActivity } = await import("./admin.server");
    const by = { id: context.userId, email: await requireAdmin(context.supabase, context.userId, context.claims) };
    if (data.userId === context.userId) throw new Response("That's your own account.", { status: 400 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const account = await accountOf(supabaseAdmin, data.userId);
    const { data: u, error: uErr } = await supabaseAdmin.auth.admin.getUserById(data.userId);
    if (uErr || !u.user?.email) throw new Response("Account not found", { status: 404 });
    if (!(await recordActivity(supabaseAdmin, by, "account_opened", account))) throw new Response("Could not record this access, so the account was not opened. Please try again.", { status: 500 });
    const { data: link, error } = await supabaseAdmin.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
    if (error || !link.properties?.hashed_token) throw new Response(error?.message ?? "Failed", { status: 400 });
    return { tokenHash: link.properties.hashed_token };
  });

/** The people who sign in to a business. */
export const adminListLogins = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => UserInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin } = await import("./admin.server");
    await requireAdmin(context.supabase, context.userId, context.claims);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [team, instructors] = await Promise.all([
      supabaseAdmin.from("team_members").select("member_id, email, full_name, access, invite_pending").eq("owner_id", data.userId).order("created_at"),
      supabaseAdmin.from("employees").select("member_id, name, email").eq("user_id", data.userId).not("member_id", "is", null).order("name"),
    ]);
    if (team.error || instructors.error) throw new Response("Could not load the team.", { status: 500 });
    return [
      ...(team.data ?? []).map((m) => ({
        id: m.member_id, name: m.full_name || m.email, email: m.email,
        role: m.invite_pending ? "Invited" : m.access === "full" ? "Full access" : "Limited access",
      })),
      ...(instructors.data ?? []).map((e) => ({ id: e.member_id as string, name: e.name, email: e.email ?? "", role: "Instructor" })),
    ];
  });

const EMAIL_WINDOW_DAYS = 7;

/** Emails of the last week that did not arrive, newest first, and how many did. */
export const adminEmailHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireAdmin } = await import("./admin.server");
    await requireAdmin(context.supabase, context.userId, context.claims);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - EMAIL_WINDOW_DAYS * 86_400_000).toISOString();
    const [sent, problems] = await Promise.all([
      supabaseAdmin.from("email_send_log").select("id", { count: "exact", head: true }).eq("status", "sent").gte("created_at", since),
      supabaseAdmin
        .from("email_send_log")
        .select("id, created_at, template_name, recipient_email, status, error_message, business_id", { count: "exact" })
        .not("status", "in", "(sent,pending)")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    if (sent.error || problems.error) throw new Response("Could not load email problems.", { status: 500 });
    return { sent: sent.count ?? 0, problemCount: problems.count ?? 0, problems: problems.data ?? [] };
  });
