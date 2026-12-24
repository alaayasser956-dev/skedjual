import type { SupabaseClient } from "@supabase/supabase-js";
import { sendAppEmail } from "./send-app-email.server";
import { notifyTeamForBooking } from "./notify-team.server";
import { findLeadMeetings } from "./lead-meetings.server";
import { visitSummary } from "@/lib/salon";
import { loadVisitParts, partNames, staffShares } from "./visit.server";

/**
 * Server-only: send the confirmation (or reschedule confirmation) email for a
 * booking plus the owner/team/employee notifications. Callers MUST already have
 * proven the right to trigger it; this helper trusts its caller. With `clientOnly`
 * the business is not told, for changes it made itself to a whole class.
 */
export async function deliverBookingConfirmation(supabase: SupabaseClient<any, any, any>, bookingId: string, rescheduled: boolean, clientOnly = false) {
  if (!clientOnly) await notifyTeamForBooking(supabase, bookingId, rescheduled ? "updated" : "created");

  const { data: booking } = await supabase
    .from("bookings")
    .select("id, user_id, service_id, customer_name, customer_email, customer_phone, starts_at, duration_minutes, booking_code, confirmation_token, status, notes, staff_id, staff_name, location_id, location_name, location_address, class_session_id, visit_id")
    .eq("id", bookingId)
    .maybeSingle();
  if (!booking || !booking.customer_email) return { sent: false, reason: "not_found" };
  if (booking.status === "cancelled") return { sent: false, reason: "cancelled" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("business_name, brand_color, email, location_address, google_maps_url, features, timezone")
    .eq("id", booking.user_id)
    .maybeSingle();

  const features = (profile?.features ?? {}) as Record<string, boolean | undefined>;
  if (features.email_confirmations_enabled === false) {
    return { sent: false, reason: "disabled_by_admin" };
  }

  const { data: serviceRow } = booking.service_id
    ? await supabase.from("services").select("name, staff_members, has_duration, has_time").eq("id", booking.service_id).maybeSingle()
    : { data: null };
  // Studio class bookings have no service; name the class instead.
  const { data: classRow } = !serviceRow && booking.class_session_id
    ? await supabase.from("class_sessions").select("name, instructor_id").eq("id", booking.class_session_id).maybeSingle()
    : { data: null };
  const service = serviceRow ?? (classRow ? { name: classRow.name, staff_members: [], has_duration: true, has_time: true } : null);

  // A salon visit is one email with every service in it.
  const visit = await loadVisitParts(supabase, booking);

  const { data: location } = booking.location_id
    ? await supabase
        .from("locations")
        .select("name, address, maps_url")
        .eq("id", booking.location_id)
        .maybeSingle()
    : { data: null };

  const bookingLocationLabel = [
    location?.name ?? booking.location_name,
    location?.address ?? booking.location_address,
  ]
    .filter(Boolean)
    .join(" — ");

  const origin =
    process.env.PUBLIC_SITE_ORIGIN ||
    "https://skedjual.com";

  const start = new Date(visit?.[0].starts_at ?? booking.starts_at);
  // Show the time in the business's own time zone (the server runs in UTC).
  const timeZone = (profile as { timezone?: string | null } | null)?.timezone || "Africa/Cairo";
  const dateText = start.toLocaleDateString("en-US", {
    timeZone, weekday: "long", year: "numeric", month: "long", day: "numeric",
  });
  const timeText = start.toLocaleTimeString("en-US", {
    timeZone, hour: "numeric", minute: "2-digit",
  });

  const monthShort = start.toLocaleDateString("en-US", { month: "short", timeZone });
  const dayNumber = start.toLocaleDateString("en-US", { day: "numeric", timeZone });
  const weekdayShort = start.toLocaleDateString("en-US", { weekday: "short", timeZone });

  const ticketUrl = `${origin}/ticket?b=${booking.id}&t=${booking.confirmation_token ?? ""}`;
  const qrImageUrl = `${origin}/api/public/qr/${booking.id}?t=${booking.confirmation_token ?? ""}`;

  // Lead form meetings get no QR code; the business email is for regular bookings.
  const isLeadMeeting = (await findLeadMeetings(supabase, [booking])).has(booking.id);

  const result = await sendAppEmail({
    templateName: "booking-confirmation",
    recipientEmail: booking.customer_email,
    businessId: booking.user_id,
    idempotencyKey: rescheduled ? `booking-confirm-${booking.id}-${booking.starts_at}` : `booking-confirm-${booking.id}`,
    templateData: {
      businessName: profile?.business_name || "Skedjual",
      businessEmail: isLeadMeeting ? undefined : profile?.email || undefined,
      customerName: booking.customer_name,
      serviceName: visit ? partNames(visit) : service?.name || "your appointment",
      dateText,
      monthShort,
      dayNumber,
      weekdayShort,
      timeText: service?.has_time === false ? "" : timeText,
      durationMinutes: service?.has_duration === false ? undefined : visit ? visit.reduce((sum, p) => sum + p.duration_minutes, 0) : booking.duration_minutes,
      bookingCode: booking.booking_code,
      ticketUrl,
      qrImageUrl: isLeadMeeting ? undefined : qrImageUrl,
      brandColor: profile?.brand_color || "#111111",
      locationAddress: bookingLocationLabel || profile?.location_address || "",
      googleMapsUrl: location?.maps_url || profile?.google_maps_url || "",
      rescheduled,
    },
  });

  if (clientOnly) return { sent: result.success };

  const notifyData = {
    businessName: profile?.business_name || "your business",
    customerName: booking.customer_name,
    customerEmail: booking.customer_email,
    customerPhone: booking.customer_phone || "",
    serviceName: visit ? visitSummary(visit.map((p) => ({ name: p.name, staff: p.staff_name }))) : service?.name || "an appointment",
    dateText,
    timeText,
    bookingCode: booking.booking_code,
    notes: booking.notes || "",
    dashboardUrl: `${origin}/dashboard/bookings`,
    brandColor: profile?.brand_color || "#111111",
  };

  // Notify the business owner (best-effort — failure does not block customer email)
  if (profile?.email) {
    try {
      await sendAppEmail({
        templateName: "new-booking-notification",
        recipientEmail: profile.email,
        businessId: booking.user_id,
        idempotencyKey: `booking-notify-${booking.id}`,
        templateData: notifyData,
      });
    } catch {
      // ignore — owner notification is non-critical
    }
  }

  // In a visit, each person is told about their own services only.
  if (visit) {
    for (const share of await staffShares(supabase, booking.user_id, visit)) {
      if (share.email === profile?.email) continue;
      await sendAppEmail({
        templateName: "new-booking-notification",
        recipientEmail: share.email,
        businessId: booking.user_id,
        idempotencyKey: `booking-notify-staff-${booking.id}-${share.id}`,
        templateData: { ...notifyData, serviceName: partNames(share.parts), timeText: new Date(share.parts[0].starts_at).toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" }) },
      }).catch(() => { /* staff notification is non-critical */ });
    }
    return { sent: result.success };
  }

  // Notify the assigned employee, if they have an email on file
  const staffList = Array.isArray(service?.staff_members)
    ? (service.staff_members as Array<{ id?: string; email?: string | null }>)
    : [];
  const { data: instructor } = classRow?.instructor_id
    ? await supabase.from("employees").select("email").eq("id", classRow.instructor_id).eq("is_active", true).maybeSingle()
    : { data: null };
  const staffEmail = classRow ? instructor?.email : booking.staff_id
    ? staffList.find((m) => m?.id === booking.staff_id)?.email
    : null;
  // Instructors see contact details only if the studio allows it, in emails too.
  const { data: rules } = classRow && staffEmail ? await supabase.from("profiles").select("studio_rules").eq("id", booking.user_id).maybeSingle() : { data: null };
  const showsContacts = (rules?.studio_rules as { instructors_see_contacts?: boolean } | null)?.instructors_see_contacts === true;
  const staffData = classRow
    ? { ...notifyData, dashboardUrl: `${origin}/dashboard/studio`, ...(showsContacts ? {} : { customerEmail: "", customerPhone: "", notes: "" }) }
    : notifyData;
  if (staffEmail && staffEmail.includes("@") && staffEmail !== profile?.email) {
    try {
      await sendAppEmail({
        templateName: "new-booking-notification",
        recipientEmail: staffEmail,
        businessId: booking.user_id,
        idempotencyKey: `booking-notify-staff-${booking.id}`,
        templateData: staffData,
      });
    } catch {
      // ignore — staff notification is non-critical
    }
  }

  return { sent: result.success };
}
