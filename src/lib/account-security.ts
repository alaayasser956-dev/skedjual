import { hasFeature, resolveTier } from "./tiers";

export function isApprovedOwner(profile: { approval_status: string; is_active: boolean } | null, hasMembership: boolean): boolean {
  return profile?.approval_status === "approved" && profile.is_active === true && !hasMembership;
}

/** Approved, active business on a paid plan that includes email reminders. */
export function hasReminderEntitlement(
  profile: { approval_status: string; is_active: boolean } | null | undefined,
  subscription: { tier: string; status: string; current_period_end: string | null } | null | undefined,
  now: number,
): boolean {
  if (!profile || profile.approval_status !== "approved" || !profile.is_active) return false;
  if (!subscription || !["active", "trialing"].includes(subscription.status)) return false;
  if (subscription.current_period_end && Date.parse(subscription.current_period_end) <= now) return false;
  return hasFeature(resolveTier(subscription.tier), "emailReminders");
}

export function canSendAutomaticReminder(
  profile: { approval_status: string; is_active: boolean; features: Record<string, unknown> | null } | undefined,
  subscription: { tier: string; status: string; current_period_end: string | null } | undefined,
  now: number,
): boolean {
  // Automatic reminders follow the account's "Email reminders" switch (admin
  // or business settings), not the paid plan: any approved, active account
  // gets them unless the switch is turned off.
  void subscription; void now;
  if (!profile || profile.approval_status !== "approved" || !profile.is_active) return false;
  return profile.features?.["email_reminders_enabled"] !== false;
}
