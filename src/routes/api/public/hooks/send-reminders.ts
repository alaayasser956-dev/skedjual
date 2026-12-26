import { createFileRoute } from "@tanstack/react-router";
import { canSendAutomaticReminder } from "@/lib/account-security";
import { bookingWhen } from "@/lib/email/when";

/**
 * Cron endpoint: scans for upcoming confirmed bookings and enqueues
 * reminder emails based on each business's configured
 * `profiles.reminder_hours_before` (1–12). Idempotent — sets
 * `reminder_sent_at` so each booking is reminded only once.
 *
 * Strategy: pull all non-cancelled, not-yet-reminded bookings starting
 * within the next ~13 hours, then for each one check whether
 * `starts_at - reminder_hours_before` falls within roughly the last
 * cron-tick window (we give a ~70 minute lookback so an hourly cron
 * never misses one, and the per-booking reminder_sent_at guard
 * prevents duplicates).
 */
export const Route = createFileRoute("/api/public/hooks/send-reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // A public project key is not a scheduler credential.
        const providedSecret = request.headers.get("x-cron-secret");
        if (!providedSecret) return Response.json({ error: "unauthorized" }, { status: 401 });
        const { supabaseAdmin: supabase } = await import("@/integrations/supabase/client.server");
        const { data: credential, error: credentialError } = await supabase
          .from("reminder_scheduler_credentials")
          .select("secret")
          .eq("id", true)
          .single();
        if (credentialError || !credential || providedSecret !== credential.secret) {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }
        const { sendAppEmail } = await import("@/lib/email/send-app-email.server");

        const now = Date.now();
        // widest user-configurable window is 12h; pull bookings up to 13h out
        const fromIso = new Date(now).toISOString();
        const toIso = new Date(now + 13 * 60 * 60 * 1000).toISOString();

        const { data: bookings, error } = await supabase
          .from("bookings")
          .select(
            "id, user_id, service_id, class_session_id, customer_name, customer_email, starts_at, booking_code, confirmation_token, status, notes, reminder_sent_at, visit_id"
          )
          .gte("starts_at", fromIso)
          .lt("starts_at", toIso)
          .neq("status", "cancelled")
          .is("reminder_sent_at", null);

        if (error) return Response.json({ error: error.message }, { status: 500 });
        if (!bookings || bookings.length === 0) {
          return Response.json({ processed: 0, sent: 0 });
        }

        const userIds = [...new Set(bookings.map((b) => b.user_id))];
        const serviceIds = [...new Set(bookings.map((b) => b.service_id).filter(Boolean))];
        const classIds = [...new Set(bookings.map((b) => b.class_session_id).filter(Boolean))];
        const [profileResult, serviceResult, classResult] = await Promise.all([
          supabase
            .from("profiles")
            .select("id, business_name, email, brand_color, reminder_hours_before, features, approval_status, is_active, timezone")
            .in("id", userIds),
          supabase.from("services").select("id, name, has_time, has_schedule").in("id", serviceIds as string[]),
          supabase.from("class_sessions").select("id, name").in("id", classIds as string[]),
        ]);
        if (profileResult.error || serviceResult.error || classResult.error) {
          return Response.json({ error: "Could not load reminder eligibility" }, { status: 500 });
        }
        const profileMap = new Map((profileResult.data ?? []).map((p) => [p.id, p]));
        // Studio class bookings have no service; the class is named instead.
        const serviceMap = new Map<string, { name: string; has_time?: boolean; has_schedule?: boolean }>([...(serviceResult.data ?? []), ...(classResult.data ?? [])].map((s) => [s.id, s]));

        const { findLeadMeetings } = await import("@/lib/email/lead-meetings.server");
        const leadMeetings = await findLeadMeetings(supabase, bookings);

        const { loadVisitParts, partNames } = await import("@/lib/email/visit.server");

        const origin = process.env.PUBLIC_SITE_ORIGIN || "https://skedjual.com";

        // pg_cron calls this every 5 minutes. Send once the reminder time is at
        // most 2 minutes away, so emails go out on time (never >2 min early,
        // at most ~5 min late).
        const TICK_LOOKBACK_MS = 2 * 60 * 1000;

        let sent = 0;
        let considered = 0;
        for (const b of bookings) {
          if (!b.customer_email) continue;
          const profile = profileMap.get(b.user_id);
          if (!canSendAutomaticReminder(profile ? { ...profile, features: profile.features as Record<string, unknown> | null } : undefined)) continue;
          const hoursBefore = profile?.reminder_hours_before ?? 12;
          const startMs = new Date(b.starts_at).getTime();
          const targetMs = startMs - hoursBefore * 60 * 60 * 1000;
          // Fire once the reminder time has been reached (or is within the next
          // tick). Bookings whose reminder time already passed still get one —
          // `reminder_sent_at` keeps it to a single send per booking.
          if (now < targetMs - TICK_LOOKBACK_MS) {
            continue;
          }
          // A salon visit gets one reminder, for its first service.
          const visit = await loadVisitParts(supabase, b);
          if (visit && visit[0].id !== b.id) continue;
          const service = serviceMap.get(b.service_id ?? b.class_session_id ?? "");
          // Nothing to be reminded of when the service has no date.
          if (service?.has_schedule === false) continue;
          considered++;

          const start = new Date(b.starts_at);
          // Show the time in the business's own time zone (the server runs in UTC).
          const timeZone = profile?.timezone || "Africa/Cairo";
          const { dateText, timeText } = bookingWhen(start, timeZone, service);

          const result = await sendAppEmail({
            templateName: "booking-reminder",
            recipientEmail: b.customer_email,
            businessId: b.user_id,
            idempotencyKey: `booking-reminder-${b.id}`,
            templateData: {
              businessName: profile?.business_name || "Skedjual",
              businessEmail: leadMeetings.has(b.id) ? undefined : profile?.email || undefined,
              customerName: b.customer_name,
              serviceName: visit ? partNames(visit) : service?.name || "your appointment",
              dateText,
              timeText,
              bookingCode: b.booking_code,
              ticketUrl: `${origin}/ticket?b=${b.id}&t=${b.confirmation_token ?? ""}`,
              qrImageUrl: leadMeetings.has(b.id) ? undefined : `${origin}/api/public/qr/${b.id}?t=${b.confirmation_token ?? ""}`,
              brandColor: profile?.brand_color || "#111111",
            },
          });

          if (result.success) {
            sent++;
            await supabase
              .from("bookings")
              .update({ reminder_sent_at: new Date().toISOString() })
              .in("id", visit ? visit.map((p) => p.id) : [b.id]);
          }
        }

        return Response.json({ processed: bookings.length, considered, sent });
      },
    },
  },
});
