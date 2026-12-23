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

const AccessInput = z.object({
  fullName: z.string().max(200).default(""),
  access: z.enum(["full", "custom"]),
  permissions: Permissions.default({}),
  locationIds: z.array(z.string().uuid()).max(200).default([]),
  ownBookingsOnly: z.boolean().default(false),
  /** The person clients book with, when this login belongs to one. */
  employeeId: z.string().uuid().nullable().default(null),
  bookingEmailsEnabled: z.boolean().default(false),
});
const MemberInput = z.object({ memberId: z.string().uuid() });

/** Creates the login without a password and emails the person a link to choose their own. */
export const teamInviteMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => AccessInput.extend({ email: z.string().trim().toLowerCase().email().max(320) }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireApprovedOwner, accessRow } = await import("./team-owner.server");
    await requireApprovedOwner(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const row = await accessRow(supabaseAdmin, context.userId, data);

    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      // Nobody knows this one; the invitation replaces it.
      password: `${crypto.randomUUID()}${crypto.randomUUID()}`,
      email_confirm: false,
      user_metadata: { full_name: data.fullName },
    });
    if (error || !created.user) {
      const taken = error?.code === "email_exists" || /already/i.test(error?.message ?? "");
      throw new Response(taken ? "This email already has a Skedjual account. Use a different one." : error?.message ?? "Could not create this account", { status: 400 });
    }
    const memberId = created.user.id;

    const { error: insertError } = await supabaseAdmin.from("team_members").insert({
      ...row, owner_id: context.userId, member_id: memberId, email: data.email, invite_pending: true, invited_at: new Date().toISOString(),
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

    const { issueTeamLink } = await import("./team-invite.server");
    return { memberId, ...(await issueTeamLink(supabaseAdmin, context.userId, memberId, true)) };
  });

export const teamUpdateMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => AccessInput.merge(MemberInput).parse(data))
  .handler(async ({ data, context }) => {
    const { requireOwnMember, accessRow } = await import("./team-owner.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await requireOwnMember(context.supabase, supabaseAdmin, context.userId, data.memberId);
    const row = await accessRow(supabaseAdmin, context.userId, data);
    const { error } = await supabaseAdmin.from("team_members").update(row).eq("member_id", data.memberId).eq("owner_id", context.userId);
    if (error) throw new Response(error.message, { status: 400 });
    return { ok: true };
  });

/** A fresh link to choose a password: the invitation again, or a reset for someone who already joined. Earlier links stop working. */
export const teamSendLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => MemberInput.extend({ email: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    const { requireOwnMember } = await import("./team-owner.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await requireOwnMember(context.supabase, supabaseAdmin, context.userId, data.memberId);
    const { issueTeamLink } = await import("./team-invite.server");
    return issueTeamLink(supabaseAdmin, context.userId, data.memberId, data.email);
  });

export const teamDeleteMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => MemberInput.parse(data))
  .handler(async ({ data, context }) => {
    const { requireOwnMember } = await import("./team-owner.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await requireOwnMember(context.supabase, supabaseAdmin, context.userId, data.memberId);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.memberId);
    if (error) throw new Response(error.message, { status: 400 });
    return { ok: true };
  });

/* ---------- the invited person's side: no session, only the secret link ---------- */

const TokenInput = z.object({ token: z.string().min(32).max(128) });

export const teamReadInvite = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => TokenInput.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { findInvite } = await import("./team-invite.server");
    const invite = await findInvite(supabaseAdmin, data.token);
    return invite ? { valid: true as const, email: invite.email, businessName: invite.businessName, joined: invite.joined } : { valid: false as const };
  });

export const teamAcceptInvite = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => TokenInput.extend({ password: z.string().min(8).max(128) }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { findInvite } = await import("./team-invite.server");
    const invite = await findInvite(supabaseAdmin, data.token);
    if (!invite) return { ok: false as const, reason: "This link has expired or was already used. Ask for a new one." };
    const { error } = await supabaseAdmin.auth.admin.updateUserById(invite.memberId, { password: data.password, email_confirm: true });
    if (error) return { ok: false as const, reason: error.message };
    await supabaseAdmin.from("team_invites").delete().eq("member_id", invite.memberId);
    await supabaseAdmin.from("team_members").update({ invite_pending: false }).eq("member_id", invite.memberId);
    return { ok: true as const, email: invite.email };
  });

/** A person who joined by resetting their password instead of opening the invitation. */
export const teamMarkJoined = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("team_invites").delete().eq("member_id", context.userId);
    await supabaseAdmin.from("team_members").update({ invite_pending: false }).eq("member_id", context.userId);
    return { ok: true };
  });
