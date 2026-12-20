import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function requireAdmin(supabase: any, userId: string) {
  const { data } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  if (!data) throw new Response("Forbidden: admin only", { status: 403 });
}



const CreateAccountInput = z.object({
  email: z.string().email().max(320),
  password: z.string().min(8).max(128),
  businessName: z.string().min(1).max(200),
  fullName: z.string().max(200).optional().default(""),
  approve: z.boolean().default(true),
  isAdmin: z.boolean().default(false),
  module: z.enum(["standard", "studios"]).default("standard"),
});

export const adminCreateAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => CreateAccountInput.parse(data))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { business_name: data.businessName, full_name: data.fullName },
    });
    if (error || !created.user) {
      const exists = /already been registered|already exists|email_exists/i.test(error?.message ?? "");
      if (exists && data.isAdmin) {
        const { data: prof } = await supabaseAdmin.from("profiles").select("id").ilike("email", data.email).maybeSingle();
        if (!prof) throw new Response("That email exists but its account could not be found.", { status: 400 });
        const { error: rErr } = await supabaseAdmin.from("user_roles").upsert({ user_id: prof.id, role: "admin" }, { onConflict: "user_id,role", ignoreDuplicates: true });
        if (rErr) throw new Response(rErr.message, { status: 400 });
        return { id: prof.id, email: data.email, promoted: true };
      }
      throw new Response(exists ? "An account with this email already exists." : (error?.message ?? "Failed to create user"), { status: 400 });
    }

    const uid = created.user.id;

    // handle_new_user trigger may have created the profile. Wait briefly and update fields.
    await supabaseAdmin
      .from("profiles")
      .update({
        approval_status: data.approve ? "approved" : "pending",
        is_active: true,
        business_name: data.businessName,
        full_name: data.fullName || null,
        business_module: data.module,
      })
      .eq("id", uid);

    if (data.isAdmin) {
      const { error: rErr } = await supabaseAdmin.from("user_roles").upsert({ user_id: uid, role: "admin" }, { onConflict: "user_id,role", ignoreDuplicates: true });
      if (rErr) throw new Response(rErr.message, { status: 400 });
    }

    return { id: uid, email: data.email, promoted: false };
  });

const ToggleAdminInput = z.object({
  userId: z.string().uuid(),
  makeAdmin: z.boolean(),
});

export const adminToggleAdminRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => ToggleAdminInput.parse(data))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.makeAdmin) {
      await supabaseAdmin.from("user_roles").insert({ user_id: data.userId, role: "admin" });
    } else {
      await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId).eq("role", "admin");
    }
    return { ok: true };
  });

const SetActiveInput = z.object({ userId: z.string().uuid(), isActive: z.boolean() });

export const adminSetAccountActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => SetActiveInput.parse(data))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("profiles").update({ is_active: data.isActive }).eq("id", data.userId);
    if (error) throw new Response(error.message, { status: 400 });
    if (!data.isActive) {
      try { await supabaseAdmin.auth.admin.signOut(data.userId, "global"); } catch { /* ignore */ }
    }
    return { ok: true };
  });

const DeleteAccountInput = z.object({ userId: z.string().uuid() });

export const adminDeleteAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => DeleteAccountInput.parse(data))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    if (data.userId === context.userId) {
      throw new Response("You cannot delete your own account.", { status: 400 });
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw new Response(error.message, { status: 400 });
    return { ok: true };
  });

const ImpersonateInput = z.object({ userId: z.string().uuid() });

/** Platform admins only: returns a one-time sign-in token for another account. */
export const adminImpersonateAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => ImpersonateInput.parse(data))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    if (data.userId === context.userId) throw new Response("That's your own account.", { status: 400 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: u, error: uErr } = await supabaseAdmin.auth.admin.getUserById(data.userId);
    if (uErr || !u.user?.email) throw new Response("Account not found", { status: 404 });
    const { data: link, error } = await supabaseAdmin.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
    if (error || !link.properties?.hashed_token) throw new Response(error?.message ?? "Failed", { status: 400 });
    return { tokenHash: link.properties.hashed_token, email: u.user.email };
  });
