import type { SupabaseClient } from "@supabase/supabase-js";
import { sendAppEmail } from "./send-app-email.server";
import { className } from "./class-name.server";
import { findLeadMeetings } from "./lead-meetings.server";
import { loadVisitParts, partNames } from "./visit.server";

/**
 * Server-only: tell the client their booking was cancelled. Callers MUST already have proven the
 * right to trigger it; this helper trusts its caller.
 */
export async function deliverBookingCancellation(supabase: SupabaseClient<any, any, any>, bookingId: string) {
  const { data: booking } = await supabase
    .from("bookings")
    .select("id, user_id, service_id, class_session_id, customer_name, customer_email, starts_at, booking_code, notes, visit_id")
    .eq("id", bookingId)
    .maybeSingle();
  if (!booking?.customer_email) return { sent: false, reason: "no_customer_email" };

  const [{ data: profile }, { data: service }, classTitle, leadMeetings, visit] = await Promise.all([
    supabase.from("profiles").select("business_name, email, brand_color, slug, timezone").eq("id", booking.user_id).maybeSingle(),
    booking.service_id ? supabase.from("services").select("name").eq("id", booking.service_id).maybeSingle() : Promise.resolve({ data: null }),
    className(supabase, booking.class_session_id),
    findLeadMeetings(supabase, [booking]),
    loadVisitParts(supabase, booking, "cancelled"),
  ]);
  const isLeadMeeting = leadMeetings.has(booking.id);
  const origin = process.env.PUBLIC_SITE_ORIGIN || "https://skedjual.com";
  const start = new Date(visit?.[0].starts_at ?? booking.starts_at);
  // Show the time in the business's own time zone (the server runs in UTC).
  const timeZone = profile?.timezone || "Africa/Cairo";

  const result = await sendAppEmail({
    templateName: "booking-cancelled",
    recipientEmail: booking.customer_email,
    businessId: booking.user_id,
    idempotencyKey: `booking-cancelled-${booking.id}`,
    templateData: {
      businessName: profile?.business_name || "Skedjual",
      businessEmail: isLeadMeeting ? undefined : profile?.email || undefined,
      customerName: booking.customer_name,
      serviceName: visit ? partNames(visit) : service?.name || classTitle || "your appointment",
      dateText: start.toLocaleDateString("en-US", { timeZone, weekday: "long", year: "numeric", month: "long", day: "numeric" }),
      timeText: start.toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" }),
      bookingCode: booking.booking_code,
      brandColor: profile?.brand_color || "#111111",
      rebookUrl: profile?.slug ? `${origin}/book/${profile.slug}` : undefined,
    },
  });
  return { sent: result.success };
}
