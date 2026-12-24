import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getCancelState, type BookingTicket } from "@/lib/booking-ticket";

const Schema = z.object({ bookingId: z.string().uuid(), token: z.string().min(16).max(128) });
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Public endpoint: details for the customer's ticket page. The caller must
 * present the booking's secret confirmation token, as for cancellation. It is a
 * POST so the token stays out of request logs.
 */
export const Route = createFileRoute("/api/public/bookings/ticket")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = Schema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return reply({ error: "not_found" }, 404);
        const { bookingId, token } = parsed.data;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: booking, error } = await supabaseAdmin
          .from("bookings")
          .select("id, user_id, visit_id, service_id, class_session_id, confirmation_token, status, starts_at, duration_minutes, staff_name, booking_code, notes, location_id, location_name, location_address")
          .eq("id", bookingId)
          .maybeSingle();
        if (error) return reply({ error: "unavailable" }, 500);
        if (!booking || booking.confirmation_token !== token) return reply({ error: "not_found" }, 404);

        const { findLeadMeetings } = await import("@/lib/email/lead-meetings.server");
        const { loadVisitParts, partNames, partStaff } = await import("@/lib/email/visit.server");
        const [profileRes, serviceRes, classRes, locationRes, leadMeetings, visit] = await Promise.all([
          supabaseAdmin
            .from("profiles")
            .select("business_name, email, logo_url, timezone, location_address, google_maps_url, studio_rules")
            .eq("id", booking.user_id)
            .maybeSingle(),
          booking.service_id
            ? supabaseAdmin.from("services").select("name, has_schedule, has_time, has_duration").eq("id", booking.service_id).maybeSingle()
            : null,
          booking.class_session_id
            ? supabaseAdmin.from("class_sessions").select("name").eq("id", booking.class_session_id).maybeSingle()
            : null,
          booking.location_id
            ? supabaseAdmin.from("locations").select("name, address, maps_url").eq("id", booking.location_id).maybeSingle()
            : null,
          findLeadMeetings(supabaseAdmin, [booking]),
          loadVisitParts(supabaseAdmin, booking),
        ]);
        if (profileRes.error || serviceRes?.error || classRes?.error || locationRes?.error) {
          return reply({ error: "unavailable" }, 500);
        }
        const profile = profileRes.data;
        const service = serviceRes?.data;
        const location = locationRes?.data;

        // A salon visit is one ticket: open while any of its services is.
        const status = visit?.find((p) => p.status === "pending" || p.status === "confirmed")?.status ?? visit?.[0].status ?? booking.status;
        const startsAt = visit?.[0].starts_at ?? booking.starts_at;
        const start = new Date(startsAt);
        const timeZone = profile?.timezone || "Africa/Cairo";
        const hasSchedule = service?.has_schedule !== false;
        const rules = (profile?.studio_rules ?? {}) as { cancel_cutoff_hours?: unknown };
        const isLeadMeeting = leadMeetings.has(booking.id);

        // Older bookings keep a maps link in the address field; never show it as text.
        const savedAddress = location?.address || booking.location_address || "";
        const isLink = /^https?:\/\//i.test(savedAddress);
        const address = isLink ? "" : savedAddress;
        const place = [location?.name ?? booking.location_name, address].filter(Boolean).join(", ") || profile?.location_address || "";
        const savedMapsUrl = location?.maps_url || (isLink ? savedAddress : "") || (booking.location_id ? "" : profile?.google_maps_url) || "";
        const mapsUrl = /^https?:\/\//i.test(savedMapsUrl)
          ? savedMapsUrl
          : place
            ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`
            : null;

        const ticket: BookingTicket = {
          status,
          serviceName: visit ? partNames(visit) : service?.name || classRes?.data?.name || "Your appointment",
          dateText: hasSchedule
            ? start.toLocaleDateString("en-US", { timeZone, weekday: "long", year: "numeric", month: "long", day: "numeric" })
            : "",
          timeText: hasSchedule && service?.has_time !== false
            ? start.toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" })
            : "",
          durationMinutes: service?.has_duration === false ? null : visit ? visit.reduce((sum, p) => sum + p.duration_minutes, 0) : booking.duration_minutes,
          staffName: visit ? partStaff(visit) || null : booking.staff_name,
          location: place || null,
          mapsUrl,
          bookingCode: booking.booking_code,
          businessName: profile?.business_name || "Skedjual",
          businessEmail: isLeadMeeting ? null : profile?.email || null,
          logoUrl: profile?.logo_url || null,
          showQr: !isLeadMeeting,
          cancel: getCancelState(
            {
              status,
              startsAt,
              hasSchedule,
              cutoffHours: booking.class_session_id ? Number(rules.cancel_cutoff_hours) || 0 : 0,
            },
            Date.now(),
          ),
        };
        return reply({ ticket });
      },
    },
  },
});
