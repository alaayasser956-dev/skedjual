import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { sendAppEmail } from "@/lib/email/send-app-email.server";

type Admin = Pick<SupabaseClient<Database>, "from">;

/** Long enough to survive a weekend, short enough that a forgotten email is not a standing key. */
const VALID_DAYS = 7;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Who a login belongs to: someone on the team, or a Studio instructor. */
async function findPerson(admin: Admin, memberId: string) {
  const { data: member } = await admin.from("team_members").select("email, full_name, owner_id, invite_pending").eq("member_id", memberId).maybeSingle();
  if (member) return { email: member.email, name: member.full_name ?? "", ownerId: member.owner_id, pending: member.invite_pending };
  const { data: instructor } = await admin.from("employees").select("email, name, user_id, invite_pending").eq("member_id", memberId).maybeSingle();
  return instructor?.email ? { email: instructor.email, name: instructor.name, ownerId: instructor.user_id, pending: instructor.invite_pending } : null;
}

/** The person chose a password: their links stop working and they no longer count as invited. */
export async function markJoined(admin: Admin, memberId: string) {
  await admin.from("team_invites").delete().eq("member_id", memberId);
  await admin.from("team_members").update({ invite_pending: false }).eq("member_id", memberId);
  await admin.from("employees").update({ invite_pending: false }).eq("member_id", memberId);
}

/**
 * Makes a new link for choosing a password and optionally emails it. Only its hash is stored, and a
 * person has one link at a time. The link is returned so the owner can also send it on WhatsApp.
 */
export async function issueTeamLink(admin: Admin, ownerId: string, memberId: string, email: boolean) {
  const token = randomBytes(32).toString("hex");
  const { error } = await admin.from("team_invites").upsert({
    member_id: memberId, token_hash: hash(token), expires_at: new Date(Date.now() + VALID_DAYS * 86_400_000).toISOString(), created_at: new Date().toISOString(),
  });
  if (error) throw new Response("Could not create the link. Please try again.", { status: 500 });
  const link = `${process.env.PUBLIC_SITE_ORIGIN || "https://skedjual.com"}/join?t=${token}`;

  const [person, { data: business }] = await Promise.all([
    findPerson(admin, memberId),
    admin.from("profiles").select("business_name").eq("id", ownerId).maybeSingle(),
  ]);
  if (person?.pending) await admin.from("team_members").update({ invited_at: new Date().toISOString() }).eq("member_id", memberId);
  if (!email || !person) return { link, sent: false };
  const result = await sendAppEmail({
    templateName: "team-invite",
    recipientEmail: person.email,
    businessId: ownerId,
    idempotencyKey: `team-invite-${hash(token).slice(0, 24)}`,
    templateData: { businessName: business?.business_name || "Skedjual", name: person.name, email: person.email, link, joined: !person.pending, validDays: VALID_DAYS },
  });
  return { link, sent: result.success };
}

export async function findInvite(admin: Admin, token: string) {
  const { data: invite } = await admin.from("team_invites").select("member_id, expires_at").eq("token_hash", hash(token)).maybeSingle();
  if (!invite || Date.parse(invite.expires_at) <= Date.now()) return null;
  const person = await findPerson(admin, invite.member_id);
  if (!person) return null;
  const { data: business } = await admin.from("profiles").select("business_name").eq("id", person.ownerId).maybeSingle();
  return { memberId: invite.member_id, email: person.email, businessName: business?.business_name || "your team", joined: !person.pending };
}
