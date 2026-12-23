export function isApprovedOwner(profile: { approval_status: string; is_active: boolean } | null, hasMembership: boolean): boolean {
  return profile?.approval_status === "approved" && profile.is_active === true && !hasMembership;
}

type ReminderAccount = { approval_status: string; is_active: boolean; features: Record<string, unknown> | null } | null | undefined;

/** Reminders by hand: any approved, active business whose "Email reminders" switch the platform admin left on. */
export function canSendReminder(profile: ReminderAccount): boolean {
  if (!profile || profile.approval_status !== "approved" || !profile.is_active) return false;
  return profile.features?.["email_reminders_enabled"] !== false;
}

/** Automatic reminders also respect the owner's own choice in Settings. */
export function canSendAutomaticReminder(profile: ReminderAccount): boolean {
  return canSendReminder(profile) && profile?.features?.["reminders_off_by_owner"] !== true;
}
