import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const InputSchema = z.object({ bookingId: z.string().uuid() });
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
 * The caller (dashboard user) must own the booking. Uses service-role internally
 * after verifying ownership against the booking's user_id.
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
      .select("id, user_id, service_id, customer_name, customer_email, starts_at, booking_code, confirmation_token, status, notes")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (!booking || !booking.customer_email) return { sent: false, reason: "not_found" };
    if (booking.user_id !== context.userId) return { sent: false, reason: "forbidden" };
    if (booking.status === "cancelled") return { sent: false, reason: "cancelled" };

    const { data: profile } = await supabase
      .from("profiles")
      .select("business_name, email, brand_color, approval_status, is_active, timezone")
      .eq("id", booking.user_id)
      .maybeSingle();

    const { data: subscription } = await supabase
      .from("subscriptions")
      .select("tier, status, current_period_end")
      .eq("user_id", booking.user_id)
      .maybeSingle();
    const { hasReminderEntitlement } = await import("@/lib/account-security");
    if (!hasReminderEntitlement(profile, subscription, Date.now())) return { sent: false, reason: "upgrade_required" };

    const { data: service } = await supabase
      .from("services")
      .select("name")
      .eq("id", booking.service_id)
      .maybeSingle();

    const origin = process.env.PUBLIC_SITE_ORIGIN || "https://skedjual.com";
    const start = new Date(booking.starts_at);
    // Show the time in the business's own time zone (the server runs in UTC).
    const timeZone = (profile as { timezone?: string | null } | null)?.timezone || "Africa/Cairo";
    const dateText = start.toLocaleDateString("en-US", {
      timeZone, weekday: "long", year: "numeric", month: "long", day: "numeric",
    });
    const timeText = start.toLocaleTimeString("en-US", {
      timeZone, hour: "numeric", minute: "2-digit",
    });

    const { findLeadMeetings } = await import("@/lib/email/lead-meetings.server");
    const isLeadMeeting = (await findLeadMeetings(supabase, [booking])).has(booking.id);

    const result = await sendAppEmail({
      templateName: "booking-reminder",
      recipientEmail: booking.customer_email,
      idempotencyKey: `booking-reminder-${booking.id}-manual`,
      templateData: {
        businessName: profile?.business_name || "Skedjual",
        businessEmail: isLeadMeeting ? undefined : profile?.email || undefined,
        customerName: booking.customer_name,
        serviceName: service?.name || "your appointment",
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
        .eq("id", booking.id);
    }

    return { sent: result.success, reason: result.success ? undefined : (result.reason ?? "send_failed") };
  });


/**
 * Authenticated server function: send cancellation email to the customer.
 * Caller must own the booking.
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
      .select("id, user_id, service_id, customer_name, customer_email, starts_at, booking_code, status, notes, location_id")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (!booking) return { sent: false, reason: "not_found" };
    if (booking.status !== "cancelled") return { sent: false, reason: "not_cancelled" };
    const { data: accessibleBooking } = await context.supabase.from("bookings").select("id").eq("id", booking.id).maybeSingle();
    if (!accessibleBooking) return { sent: false, reason: "forbidden" };
    if (booking.user_id !== context.userId) {
      const { data: member } = await context.supabase.from("team_members").select("owner_id, email, access, permissions, location_ids").eq("member_id", context.userId).maybeSingle();
      const { canReceiveBookingEmail } = await import("./team-notification-policy");
      if (!member || member.owner_id !== booking.user_id || !canReceiveBookingEmail({ ...member, permissions: member.permissions as { bookings?: boolean }, booking_emails_enabled: true }, booking.location_id)) return { sent: false, reason: "forbidden" };
    }
    const { notifyBookingCancelled } = await import("@/lib/email/notify-cancellation.server");
    await notifyBookingCancelled(supabase, booking.id, "the business");
    if (!booking.customer_email) return { sent: false, reason: "no_customer_email" };

    const { data: profile } = await supabase
      .from("profiles")
      .select("business_name, email, brand_color, slug, timezone")
      .eq("id", booking.user_id)
      .maybeSingle();

    const { data: service } = await supabase
      .from("services")
      .select("name")
      .eq("id", booking.service_id)
      .maybeSingle();

    const origin = process.env.PUBLIC_SITE_ORIGIN || "https://skedjual.com";
    const start = new Date(booking.starts_at);
    // Show the time in the business's own time zone (the server runs in UTC).
    const timeZone = (profile as { timezone?: string | null } | null)?.timezone || "Africa/Cairo";
    const dateText = start.toLocaleDateString("en-US", {
      timeZone, weekday: "long", year: "numeric", month: "long", day: "numeric",
    });
    const timeText = start.toLocaleTimeString("en-US", {
      timeZone, hour: "numeric", minute: "2-digit",
    });

    const { findLeadMeetings } = await import("@/lib/email/lead-meetings.server");
    const isLeadMeeting = (await findLeadMeetings(supabase, [booking])).has(booking.id);

    const result = await sendAppEmail({
      templateName: "booking-cancelled",
      recipientEmail: booking.customer_email,
      idempotencyKey: `booking-cancelled-${booking.id}`,
      templateData: {
        businessName: profile?.business_name || "Skedjual",
        businessEmail: isLeadMeeting ? undefined : profile?.email || undefined,
        customerName: booking.customer_name,
        serviceName: service?.name || "your appointment",
        dateText,
        timeText,
        bookingCode: booking.booking_code,
        brandColor: profile?.brand_color || "#111111",
        rebookUrl: profile?.slug ? `${origin}/book/${profile.slug}` : undefined,
      },
    });

    return { sent: result.success };
  });



