// We keep the database enum values "starter" | "pro" | "max" intact for
// backwards compatibility with existing subscription rows, but the product
// now ships with two effective tiers: Free (starter) and Pro.
// Any legacy "max" rows are treated as Pro in the UI.
export type TierKey = "starter" | "pro";

export interface Tier {
  key: TierKey;
  name: string;
  priceMonthly: number;
  tagline: string;
  bookingLimit: number; // per month, -1 = unlimited
  serviceLimit: number; // -1 = unlimited
  clientLimit: number; // recipients per email campaign, -1 = unlimited
  monthlyEmailLimit: number; // marketing emails per month, -1 = unlimited
  features: string[];
  highlights: string[];
  emailReminders: boolean;
  customerReminderConfirmation: boolean;
  customBranding: boolean;
  marketingEmails: boolean;
  prioritySupport: boolean;
  popular?: boolean;
}

export const TIERS: Record<TierKey, Tier> = {
  starter: {
    key: "starter",
    name: "Free",
    priceMonthly: 0,
    tagline: "Take your first bookings online — no credit card required.",
    bookingLimit: 30,
    serviceLimit: -1,
    clientLimit: 50,
    monthlyEmailLimit: 0,
    emailReminders: false,
    customerReminderConfirmation: false,
    customBranding: false,
    marketingEmails: false,
    prioritySupport: false,
    highlights: [
      "Up to 30 bookings / month",
      "Public booking page",
      "Email booking confirmations",
    ],
    features: [
      "Up to 30 bookings / month",
      "Unlimited services",
      "Branded public booking page",
      "Automated email confirmations",
      "Calendar dashboard",
      "Basic client list (up to 50)",
      "Standard support",
    ],
  },
  pro: {
    key: "pro",
    name: "Pro",
    priceMonthly: 29,
    tagline: "Unlimited bookings and email marketing to keep clients coming back.",
    bookingLimit: -1,
    serviceLimit: -1,
    clientLimit: -1,
    monthlyEmailLimit: 2000,
    emailReminders: true,
    customerReminderConfirmation: true,
    customBranding: true,
    marketingEmails: true,
    prioritySupport: true,
    popular: true,
    highlights: [
      "Unlimited bookings & services",
      "Send offers & discounts by email",
      "Automated reminders + branding",
    ],
    features: [
      "Unlimited bookings & services",
      "Unlimited client list",
      "Send offers & discount campaigns to clients",
      "Up to 2,000 marketing emails / month",
      "Automated email reminders",
      "Customer reminder confirmations",
      "Custom branding on emails",
      "Booking analytics",
      "Priority email support",
    ],
  },
};

export const TIER_ORDER: TierKey[] = ["starter", "pro"];

/** Map any DB tier value (including legacy "max") to a UI tier key. */
export function resolveTier(value: string | null | undefined): TierKey {
  if (value === "pro" || value === "max") return "pro";
  return "starter";
}

export function tierRank(t: TierKey): number {
  return TIER_ORDER.indexOf(t);
}

export function hasFeature(
  tier: TierKey,
  feature: keyof Pick<
    Tier,
    "emailReminders" | "customerReminderConfirmation" | "customBranding" | "marketingEmails" | "prioritySupport"
  >,
): boolean {
  return TIERS[tier][feature];
}
