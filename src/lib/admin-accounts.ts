import type { Database } from "@/integrations/supabase/types";

/** One account with its numbers, from the `admin_account_summary` database function. */
export type AdminAccount = Database["public"]["Functions"]["admin_account_summary"]["Returns"][number];

export const BUSINESS_MODULES = ["standard", "salon", "studios"] as const;
export type BusinessModule = (typeof BUSINESS_MODULES)[number];
export const MODULE_LABELS: Record<BusinessModule, string> = { standard: "Standard Skedjual", salon: "Skedjual Salon", studios: "Skedjual Studios" };
export const MODULE_HINTS: Record<BusinessModule, string> = {
  standard: "One service per booking.",
  salon: "Clients book several services in one visit, with a calendar per person.",
  studios: "Runs on classes instead of services.",
};

export const FEATURE_KEYS = [
  "bookings_enabled", "services_enabled", "clients_enabled", "qr_enabled", "multi_location_enabled",
  "send_email_enabled", "send_message_enabled", "email_confirmations_enabled", "email_reminders_enabled",
  "studio_packages_enabled", "studio_logins_enabled", "studio_commission_enabled", "studio_rooms_enabled",
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

/** One change to what a business has. */
export type AccountOption =
  | { type: "feature"; key: FeatureKey; on: boolean }
  | { type: "lead_form"; on: boolean }
  | { type: "module"; module: BusinessModule };

/**
 * What a business can use. The database and the email code enforce these, except the two "Send" buttons,
 * which only open the owner's own email or WhatsApp app.
 */
export const FEATURE_GROUPS: { title: string; studioOnly?: boolean; items: { key: FeatureKey; label: string; hint: string }[] }[] = [
  {
    title: "Dashboard",
    items: [
      { key: "bookings_enabled", label: "Bookings", hint: "Add and manage bookings. The public booking page stays open." },
      { key: "clients_enabled", label: "Clients", hint: "See and edit the client list." },
      { key: "services_enabled", label: "Services", hint: "Change services, locations and categories." },
      { key: "multi_location_enabled", label: "Multiple locations", hint: "Add more than one location." },
      { key: "qr_enabled", label: "QR check-in", hint: "Check clients in by scanning their ticket." },
    ],
  },
  {
    title: "Messages",
    items: [
      { key: "email_confirmations_enabled", label: "Email confirmations", hint: "Email clients when they book." },
      { key: "email_reminders_enabled", label: "Email reminders", hint: "Email clients before their booking." },
      { key: "send_email_enabled", label: "Send email button", hint: "Shown on each client." },
      { key: "send_message_enabled", label: "Send WhatsApp button", hint: "Shown on each client." },
    ],
  },
  {
    title: "Studio",
    studioOnly: true,
    items: [
      { key: "studio_packages_enabled", label: "Packages", hint: "Sell packages and count sessions. Off hides them and keeps what clients have." },
      { key: "studio_logins_enabled", label: "Instructor accounts", hint: "Instructors sign in to see their own classes and clients." },
      { key: "studio_commission_enabled", label: "Commission", hint: "Pay rates, instructor pay and the Earnings page." },
      { key: "studio_rooms_enabled", label: "Rooms", hint: "Give classes a room that limits their spots." },
    ],
  },
];

const DAY = 86_400_000;
export const QUIET_DAYS = 14;

/** Team logins belong to a business, and an admin's own login is not one unless it is used as one. */
export function isBusiness(a: AdminAccount): boolean {
  return a.business_id === null && !(a.is_admin && a.service_count === 0 && a.booking_count === 0);
}

export const accountName = (a: Pick<AdminAccount, "business_name" | "full_name" | "email">) => a.business_name || a.full_name || a.email;

export type AccountState = "pending" | "active" | "off" | "rejected";
export function accountState(a: Pick<AdminAccount, "approval_status" | "is_active">): AccountState {
  if (a.approval_status === "pending") return "pending";
  if (a.approval_status !== "approved") return "rejected";
  return a.is_active ? "active" : "off";
}
export const STATE_LABELS: Record<AccountState, string> = { pending: "To approve", active: "Active", off: "Deactivated", rejected: "Rejected" };

/** Why an active business may need a call, or null when it is doing fine. */
export function attentionReason(a: AdminAccount, now: number): string | null {
  if (accountState(a) !== "active") return null;
  // Studios sell classes, which are not services.
  if (a.service_count === 0 && a.business_module !== "studios") return "No services yet";
  if (a.booking_count === 0 || !a.last_booking_at) return "No bookings yet";
  const days = Math.floor((now - Date.parse(a.last_booking_at)) / DAY);
  return days >= QUIET_DAYS ? `No new bookings for ${days} days` : null;
}

const FEATURE_LABELS = Object.fromEntries(FEATURE_GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.label])));

/** An activity line in words, without the account's name. */
export function describeActivity(action: string, detail: string): string {
  if (action === "switch_changed") {
    const [key, state] = detail.split(":");
    return `Turned ${state === "on" ? "on" : "off"} ${key === "lead_form" ? "Lead form" : FEATURE_LABELS[key] ?? key}`;
  }
  if (action === "module_changed") return `Switched to ${MODULE_LABELS[detail as BusinessModule] ?? MODULE_LABELS.standard}`;
  const words: Record<string, string> = {
    account_created: "Created the account", account_approved: "Approved the account", account_rejected: "Rejected the request",
    account_activated: "Activated the account", account_deactivated: "Deactivated the account", account_deleted: "Deleted the account",
    account_opened: "Opened the account", admin_added: "Gave admin access", admin_removed: "Removed admin access",
  };
  return [words[action] ?? action, detail].filter(Boolean).join(". ");
}

const EMAIL_LABELS: Record<string, string> = {
  "booking-confirmation": "Booking confirmation", "booking-reminder": "Booking reminder", "new-booking-notification": "New booking alert",
  "booking-cancelled": "Cancellation", "booking-cancelled-notification": "Cancellation alert", "contact-message": "Contact message",
  "studio-access-link": "My classes link", "lead-submission": "Lead form alert", "team-invite": "Team invitation",
  "account-approved": "Account approved", "account-declined": "Request declined", system: "Returned email",
};
export const emailLabel = (template: string) => EMAIL_LABELS[template] ?? template;

export function emailProblem(status: string): string {
  if (status === "suppressed") return "Not sent: this address bounced or unsubscribed before";
  if (status === "bounced") return "Bounced: the address doesn't accept email";
  if (status === "complained") return "The recipient marked it as spam";
  return "Could not be sent";
}
