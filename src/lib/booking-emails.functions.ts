import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { bookingWhen } from "@/lib/email/when";

const InputSchema = z.object({ bookingId: z.string().uuid() });
/** The owner, or a team member with the bookings section who can read this booking in their own session. */
async function canContactClient(context: { supabase: SupabaseClient<Database>; userId: string }, booking: { id: string; user_id: string }): Promise<boolean> {
  const { data: readable } = await context.supabase.from("bookings").select("id").eq("id", booking.id).maybeSingle();
  if (!readable) return false;
  if (booking.user_id === context.userId) return true;
  const { data: member } = await context.supabase.from("team_members").select("owner_id, access, permissions").eq("member_id", context.userId).maybeSingle();
  const { canManageBookings } = await import("./team-notification-policy");
  return !!member && member.owner_id === booking.user_id && canManageBookings({ access: member.access, permissions: member.permissions as { bookings?: boolean } });
}

const PublicInputSchema = InputSchema.extend({ confirmationToken: z.string().min(16).max(128) });

/**
 * Public server function: send the confirmation email for a booking that was
 * just created from the public booking page. The caller must present the
 * booking's secret confirmation token (only the customer's browser knows it),
 * and the booking must be fresh, so a guessed or old booking id cannot be used
 * to trigger emails.
 */
export const sendBookingConfirmation = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => PublicInputSchema.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin: supabase } = await import("@/integrations/supabase/client.server");
    const { data: booking } = await supabase
      .from("bookings")
      .select("id, confirmation_token, created_at")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (
      !booking ||
      booking.confirmation_token !== data.confirmationToken ||
      Date.now() - Date.parse(booking.created_at) > 30 * 60 * 1000
    ) {
      return { sent: false, reason: "not_found" };
    }
    const { deliverBookingConfirmation } = await import("@/lib/email/booking-confirmation.server");
    return deliverBookingConfirmation(supabase, data.bookingId, false);
  });

/**
 * Authenticated server function: notify the customer and team that a booking was
 * rescheduled. The caller must be able to access the booking through their own
 * (row-level-secured) session.
 */
export const sendBookingRescheduleConfirmation = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => InputSchema.parse(data))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { data: accessible } = await context.supabase.from("bookings").select("id").eq("id", data.bookingId).maybeSingle();
    if (!accessible) return { sent: false, reason: "forbidden" };
    const { supabaseAdmin: supabase } = await import("@/integrations/supabase/client.server");
    const { deliverBookingConfirmation } = await import("@/lib/email/booking-confirmation.server");
    return deliverBookingConfirmation(supabase, data.bookingId, true);
  });

/**
 * Authenticated server function: send a manual booking reminder.
 * The caller must own the booking or be a team member who works with bookings and
 * can read this one. Uses service-role internally after that check.
 */
export const sendBookingReminder = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => InputSchema.parse(data))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { createClient } = await import("@supabase/supabase-js");
    const { sendAppEmail } = await import("@/lib/email/send-app-email.server");

    const supabaseUrl = process.env.SUPABASE_URL ?? import.meta.env.VITE_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) return { sent: false, reason: "missing_env" };

    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: booking } = await supabase
      .from("bookings")
      .select("id, user_id, service_id, class_session_id, customer_name, customer_email, starts_at, booking_code, confirmation_token, status, notes, visit_id")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (!booking || !booking.customer_email) return { sent: false, reason: "not_found" };
    if (!(await canContactClient(context, booking))) return { sent: false, reason: "forbidden" };
    if (booking.status === "cancelled") return { sent: false, reason: "cancelled" };

    const { data: profile } = await supabase
      .from("profiles")
      .select("business_name, email, brand_color, approval_status, is_active, features, timezone")
      .eq("id", booking.user_id)
      .maybeSingle();

    const { canSendReminder } = await import("@/lib/account-security");
    if (!canSendReminder(profile)) return { sent: false, reason: "turned_off" };

    const { data: service } = booking.service_id
      ? await supabase.from("services").select("name, has_time, has_schedule").eq("id", booking.service_id).maybeSingle()
      : { data: null };

    const origin = process.env.PUBLIC_SITE_ORIGIN || "https://skedjual.com";
    const { loadVisitParts, partNames } = await import("@/lib/email/visit.server");
    const visit = await loadVisitParts(supabase, booking);
    const start = new Date(visit?.[0].starts_at ?? booking.starts_at);
    // Show the time in the business's own time zone (the server runs in UTC).
    const timeZone = (profile as { timezone?: string | null } | null)?.timezone || "Africa/Cairo";
    const { dateText, timeText } = bookingWhen(start, timeZone, service);

    const { findLeadMeetings } = await import("@/lib/email/lead-meetings.server");
    const { className } = await import("@/lib/email/class-name.server");
    const isLeadMeeting = (await findLeadMeetings(supabase, [booking])).has(booking.id);

    const result = await sendAppEmail({
      templateName: "booking-reminder",
      recipientEmail: booking.customer_email,
      businessId: booking.user_id,
      idempotencyKey: `booking-reminder-${booking.id}-manual`,
      templateData: {
        businessName: profile?.business_name || "Skedjual",
        businessEmail: isLeadMeeting ? undefined : profile?.email || undefined,
        customerName: booking.customer_name,
        serviceName: visit ? partNames(visit) : service?.name || (await className(supabase, booking.class_session_id)) || "your appointment",
        dateText,
        timeText,
        bookingCode: booking.booking_code,
        ticketUrl: `${origin}/ticket?b=${booking.id}&t=${booking.confirmation_token ?? ""}`,
        qrImageUrl: isLeadMeeting ? undefined : `${origin}/api/public/qr/${booking.id}?t=${booking.confirmation_token ?? ""}`,
        brandColor: profile?.brand_color || "#111111",
      },
    });

    if (result.success) {
      await supabase
        .from("bookings")
        .update({ reminder_sent_at: new Date().toISOString() })
        .in("id", visit ? visit.map((p) => p.id) : [booking.id]);
    }

    return { sent: result.success, reason: result.success ? undefined : (result.reason ?? "send_failed") };
  });


/**
 * Authenticated server function: send cancellation email to the customer.
 * Same access rule as the reminder.
 */
export const sendBookingCancellation = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => InputSchema.parse(data))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { createClient } = await import("@supabase/supabase-js");
    const { sendAppEmail } = await import("@/lib/email/send-app-email.server");

    const supabaseUrl = process.env.SUPABASE_URL ?? import.meta.env.VITE_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) return { sent: false, reason: "missing_env" };

    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: booking } = await supabase
      .from("bookings")
      .select("id, user_id, status")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (!booking) return { sent: false, reason: "not_found" };
    if (booking.status !== "cancelled") return { sent: false, reason: "not_cancelled" };
    if (!(await canContactClient(context, booking))) return { sent: false, reason: "forbidden" };
    const { notifyBookingCancelled } = await import("@/lib/email/notify-cancellation.server");
    await notifyBookingCancelled(supabase, booking.id, "the business");
    const { deliverBookingCancellation } = await import("@/lib/email/booking-cancelled.server");
    return deliverBookingCancellation(supabase, booking.id);
  });
