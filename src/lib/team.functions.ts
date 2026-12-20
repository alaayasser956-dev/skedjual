import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Permissions = z.object({
  overview: z.boolean().optional(),
  bookings: z.boolean().optional(),
  clients: z.boolean().optional(),
  services: z.boolean().optional(),
  scan: z.boolean().optional(),
});

const CreateInput = z.object({
  email: z.string().email().max(320),
  password: z.string().min(8).max(128),
  fullName: z.string().max(200).optional().default(""),
  access: z.enum(["full", "custom"]).default("full"),
  permissions: Permissions.default({}),
  locationIds: z.array(z.string().uuid()).default([]),
  bookingEmailsEnabled: z.boolean().default(false),
});

export const teamCreateMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => CreateInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireApprovedOwner } = await import("./team-owner.server");
    await requireApprovedOwner(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.fullName },
    });
    if (error || !created.user) {
      throw new Response(error?.message ?? "Could not create this account", { status: 400 });
    }
    const memberId = created.user.id;

    const { error: insertError } = await supabaseAdmin.from("team_members").insert({
      owner_id: context.userId,
      member_id: memberId,
      email: data.email,
      full_name: data.fullName || null,
      access: data.access,
      permissions: data.access === "full" ? {} : data.permissions,
      location_ids: data.access === "full" ? [] : data.locationIds,
      booking_emails_enabled: data.bookingEmailsEnabled,
    });
    if (insertError) {
      await supabaseAdmin.auth.admin.deleteUser(memberId);
      throw new Response(insertError.message, { status: 400 });
    }

    // Team accounts sign in against the owner's business, so keep their own
    // profile row out of the approval queue.
    await supabaseAdmin
      .from("profiles")
      .update({ approval_status: "approved", is_active: true, full_name: data.fullName || null })
      .eq("id", memberId);

    return { id: memberId, email: data.email };
  });

const UpdateInput = z.object({
  memberId: z.string().uuid(),
  fullName: z.string().max(200).optional(),
  access: z.enum(["full", "custom"]),
  permissions: Permissions.default({}),
  locationIds: z.array(z.string().uuid()).default([]),
  password: z.string().min(8).max(128).optional(),
  bookingEmailsEnabled: z.boolean().optional(),
});

export const teamUpdateMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => UpdateInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireApprovedOwner } = await import("./team-owner.server");
    await requireApprovedOwner(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: row } = await supabaseAdmin
      .from("team_members")
      .select("id, owner_id")
      .eq("member_id", data.memberId)
      .maybeSingle();
    if (!row || row.owner_id !== context.userId) {
      throw new Response("Team account not found", { status: 404 });
    }

    const { error } = await supabaseAdmin
      .from("team_members")
      .update({
        full_name: data.fullName ?? null,
        access: data.access,
        permissions: data.access === "full" ? {} : data.permissions,
        location_ids: data.access === "full" ? [] : data.locationIds,
        ...(data.bookingEmailsEnabled !== undefined ? { booking_emails_enabled: data.bookingEmailsEnabled } : {}),
      })
      .eq("member_id", data.memberId)
      .eq("owner_id", context.userId);
    if (error) throw new Response(error.message, { status: 400 });

    if (data.password) {
      const { error: pwError } = await supabaseAdmin.auth.admin.updateUserById(data.memberId, {
        password: data.password,
      });
      if (pwError) throw new Response(pwError.message, { status: 400 });
    }

    return { ok: true };
  });

const DeleteInput = z.object({ memberId: z.string().uuid() });

export const teamDeleteMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => DeleteInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireApprovedOwner } = await import("./team-owner.server");
    await requireApprovedOwner(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: row } = await supabaseAdmin
      .from("team_members")
      .select("id, owner_id")
      .eq("member_id", data.memberId)
      .maybeSingle();
    if (!row || row.owner_id !== context.userId) {
      throw new Response("Team account not found", { status: 404 });
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.memberId);
    if (error) throw new Response(error.message, { status: 400 });
    return { ok: true };
  });
