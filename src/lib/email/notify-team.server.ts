import type { SupabaseClient } from "@supabase/supabase-js";
import { canReceiveBookingEmail, type NotificationMember } from "@/lib/team-notification-policy";
import { className } from "./class-name.server";
import { sendAppEmail } from "./send-app-email.server";
import { visitSummary } from "@/lib/salon";
import { loadVisitParts, partNames, type VisitPart } from "./visit.server";

/** Each opted-in member receives their own expected booking event notification. */
export async function notifyTeamBookingEvent(
  supabase: SupabaseClient,
  event: {
    ownerId: string;
    locationId: string | null;
    staffId: string | null;
    bookingId: string;
    kind: "created" | "cancelled" | "updated";
    revision?: string;
    templateData: Record<string, unknown>;
    alreadyNotified?: string[];
    /** The services of a salon visit: someone who only sees their own bookings is told about their own part. */
    parts?: VisitPart[];
    timeZone?: string;
  },
) {
  try {
    const { data, error } = await supabase.from("team_members")
      .select("email, access, permissions, location_ids, booking_emails_enabled, own_bookings_only, employee_id")
      .eq("owner_id", event.ownerId).eq("booking_emails_enabled", true).eq("invite_pending", false);
    if (error) { console.error("Could not load team notification preferences", error.code); return; }
    const notified = new Set((event.alreadyNotified ?? []).map((email) => email.trim().toLowerCase()));
    const eligible = ((data ?? []) as NotificationMember[]).flatMap((member) => {
      const email = member.email.trim().toLowerCase();
      const parts = event.parts?.filter((p) => canReceiveBookingEmail(member, event.locationId, p.staff_id));
      if (!(parts ? parts.length > 0 : canReceiveBookingEmail(member, event.locationId, event.staffId)) || notified.has(email)) return [];
      notified.add(email);
      return [{ member, own: parts && parts.length < event.parts!.length ? parts : null }];
    });
    await Promise.all(eligible.map(async ({ member, own }) => {
      await sendAppEmail({
        templateName: event.kind === "cancelled" ? "booking-cancelled-notification" : "new-booking-notification",
        recipientEmail: member.email,
        businessId: event.ownerId,
        idempotencyKey: `team-${event.kind}-${event.bookingId}-${event.revision ?? "initial"}-${member.email.trim().toLowerCase()}`,
        templateData: {
          ...event.templateData,
          ...(own ? { serviceName: partNames(own), ...("staffName" in event.templateData ? { staffName: own[0].staff_name ?? "" } : {}), timeText: new Date(own[0].starts_at).toLocaleTimeString("en-US", { timeZone: event.timeZone, hour: "numeric", minute: "2-digit" }) } : {}),
          updated: event.kind === "updated",
        },
      });
    }));
  } catch (error) {
    console.error("Team booking notification failed", error instanceof Error ? error.message : "unknown error");
  }
}

export async function notifyTeamForBooking(supabase: SupabaseClient, bookingId: string, kind: "created" | "updated") {
  const { data: booking } = await supabase.from("bookings")
    .select("id, user_id, service_id, class_session_id, staff_id, location_id, location_name, customer_name, customer_email, customer_phone, starts_at, updated_at, booking_code, notes, status, visit_id")
    .eq("id", bookingId).maybeSingle();
  if (!booking || booking.status === "cancelled") return;
  const [{ data: profile }, { data: service }] = await Promise.all([
    supabase.from("profiles").select("business_name, brand_color, timezone").eq("id", booking.user_id).maybeSingle(),
    booking.service_id ? supabase.from("services").select("name, has_time, has_schedule, location_id").eq("id", booking.service_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const visit = await loadVisitParts(supabase, booking);
  const start = new Date(visit?.[0].starts_at ?? booking.starts_at);
  const timeZone = profile?.timezone || "Africa/Cairo";
  await notifyTeamBookingEvent(supabase, {
    ownerId: booking.user_id, locationId: booking.location_id ?? service?.location_id ?? null, staffId: booking.staff_id,
    parts: visit ?? undefined, timeZone, bookingId, kind, revision: kind === "updated" ? booking.updated_at : undefined,
    templateData: {
      businessName: profile?.business_name || "your business", customerName: booking.customer_name,
      customerEmail: booking.customer_email || "", customerPhone: booking.customer_phone || "",
      serviceName: visit ? visitSummary(visit.map((p) => ({ name: p.name, staff: p.staff_name }))) : service?.name || (await className(supabase, booking.class_session_id)) || "an appointment", bookingCode: booking.booking_code, notes: booking.notes || "",
      dateText: service?.has_schedule === false ? "" : start.toLocaleDateString("en-US", { timeZone, weekday: "long", year: "numeric", month: "long", day: "numeric" }),
      timeText: service?.has_time === false || service?.has_schedule === false ? "" : start.toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" }),
      dashboardUrl: `${process.env.PUBLIC_SITE_ORIGIN || "https://skedjual.com"}/dashboard/bookings`,
      brandColor: profile?.brand_color || "#111111",
    },
  });
}