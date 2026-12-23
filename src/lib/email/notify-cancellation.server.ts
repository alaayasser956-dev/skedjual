import { sendAppEmail } from "@/lib/email/send-app-email.server";
import { className } from "./class-name.server";
import { notifyTeamBookingEvent } from "./notify-team.server";
import { loadVisitParts, partNames, partStaff, staffShares } from "./visit.server";

/**
 * Server-only: notify the business owner and the assigned employee that a
 * booking was cancelled. Best-effort — never throws.
 */
export async function notifyBookingCancelled(
  supabase: any,
  bookingId: string,
  cancelledBy: "the client" | "the business" = "the client",
) {
  try {
    const { data: booking } = await supabase
      .from("bookings")
      .select(
        "id, user_id, service_id, class_session_id, customer_name, customer_email, customer_phone, starts_at, booking_code, staff_id, staff_name, location_id, location_name, visit_id",
      )
      .eq("id", bookingId)
      .maybeSingle();
    if (!booking) return;

    const [{ data: profile }, { data: service }] = await Promise.all([
      supabase
        .from("profiles")
        .select("business_name, brand_color, email, timezone")
        .eq("id", booking.user_id)
        .maybeSingle(),
      booking.service_id
        ? supabase
            .from("services")
            .select("name, staff_members, has_time, has_schedule, location_id")
            .eq("id", booking.service_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    let locationName: string = booking.location_name ?? "";
    if (!locationName && booking.location_id) {
      const { data: loc } = await supabase
        .from("locations")
        .select("name")
        .eq("id", booking.location_id)
        .maybeSingle();
      locationName = loc?.name ?? "";
    }

    const origin = process.env.PUBLIC_SITE_ORIGIN || "https://skedjual.com";
    const visit = await loadVisitParts(supabase, booking, "cancelled");
    const start = new Date(visit?.[0].starts_at ?? booking.starts_at);
    // Show the time in the business's own time zone (the server runs in UTC).
    const timeZone = profile?.timezone || "Africa/Cairo";
    const dateText = start.toLocaleDateString("en-US", {
      timeZone, weekday: "long", year: "numeric", month: "long", day: "numeric",
    });
    const timeText = start.toLocaleTimeString("en-US", {
      timeZone, hour: "numeric", minute: "2-digit",
    });

    const templateData = {
      businessName: profile?.business_name || "your business",
      customerName: booking.customer_name,
      customerEmail: booking.customer_email,
      customerPhone: booking.customer_phone || "",
      serviceName: visit ? partNames(visit) : service?.name || (await className(supabase, booking.class_session_id)) || "an appointment",
      staffName: visit ? partStaff(visit) : booking.staff_name || "",
      locationName,
      dateText: service?.has_schedule === false ? "" : dateText,
      timeText: service?.has_time === false || service?.has_schedule === false ? "" : timeText,
      bookingCode: booking.booking_code,
      cancelledBy,
      dashboardUrl: `${origin}/dashboard/bookings`,
      brandColor: profile?.brand_color || "#111111",
    };

    const recipients: string[] = [];
    if (profile?.email) recipients.push(profile.email);

    const staffList = Array.isArray(service?.staff_members)
      ? (service.staff_members as Array<{ id?: string; email?: string | null }>)
      : [];
    // In a visit, each person is told about their own services only.
    const shares = visit ? await staffShares(supabase, booking.user_id, visit) : [];
    const shareData = (parts: NonNullable<typeof visit>) => ({
      ...templateData, serviceName: partNames(parts), staffName: partStaff(parts),
      timeText: new Date(parts[0].starts_at).toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" }),
    });
    const staffEmail = booking.staff_id && !visit
      ? staffList.find((m) => m?.id === booking.staff_id)?.email
      : null;
    if (staffEmail && staffEmail.includes("@")) recipients.push(staffEmail);
    recipients.push(...shares.map((s) => s.email));

    const unique = [...new Set(recipients.map((e) => e.trim().toLowerCase()))];
    await notifyTeamBookingEvent(supabase, {
      ownerId: booking.user_id,
      locationId: booking.location_id ?? service?.location_id ?? null,
      staffId: booking.staff_id ?? null,
      parts: visit ?? undefined,
      timeZone,
      bookingId: booking.id,
      kind: "cancelled",
      templateData,
      alreadyNotified: unique,
    });
    const owner = profile?.email?.trim().toLowerCase();
    for (const to of unique) {
      const share = to === owner ? undefined : shares.find((s) => s.email.trim().toLowerCase() === to);
      try {
        await sendAppEmail({
          templateName: "booking-cancelled-notification",
          recipientEmail: to,
          businessId: booking.user_id,
          idempotencyKey: `booking-cancel-notify-${booking.id}-${to}`,
          templateData: share ? shareData(share.parts) : templateData,
        });
      } catch {
        // non-critical
      }
    }
  } catch {
    // non-critical
  }
}
