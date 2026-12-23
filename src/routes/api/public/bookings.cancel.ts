import { createFileRoute } from "@tanstack/react-router";
import { getCancelState } from "@/lib/booking-ticket";

/**
 * Public endpoint: customer-side booking cancellation.
 * Validates the confirmation token against the booking id, then sets status to "cancelled".
 * Idempotent — calling on an already-cancelled booking returns ok.
 */
export const Route = createFileRoute("/api/public/bookings/cancel")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: { bookingId?: string; token?: string };
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
        }
        const bookingId = (body.bookingId || "").trim();
        const token = (body.token || "").trim();
        if (!bookingId || !token) {
          return Response.json({ ok: false, error: "missing_params" }, { status: 400 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const { data: booking, error } = await supabaseAdmin
          .from("bookings")
          .select("id, user_id, confirmation_token, status, starts_at, service_id, class_session_id, visit_id")
          .eq("id", bookingId)
          .maybeSingle();

        if (error || !booking || booking.confirmation_token !== token) {
          return Response.json({ ok: false, error: "not_found" }, { status: 404 });
        }
        // A salon visit is cancelled as a whole.
        const { loadVisitParts } = await import("@/lib/email/visit.server");
        const visit = await loadVisitParts(supabaseAdmin, booking);
        const status = visit?.find((p) => p.status === "pending" || p.status === "confirmed")?.status ?? visit?.[0].status ?? booking.status;
        if (status === "cancelled") {
          return Response.json({ ok: true, alreadyCancelled: true });
        }

        // Studio classes: respect the studio's cancellation cut-off.
        let cutoffHours = 0;
        if (booking.class_session_id) {
          const { data: rules } = await supabaseAdmin
            .from("profiles")
            .select("studio_rules")
            .eq("id", booking.user_id)
            .maybeSingle();
          const raw = (rules?.studio_rules ?? {}) as { cancel_cutoff_hours?: unknown };
          cutoffHours = Number(raw.cancel_cutoff_hours) || 0;
        }
        const { data: service } = booking.service_id
          ? await supabaseAdmin.from("services").select("has_schedule").eq("id", booking.service_id).maybeSingle()
          : { data: null };
        const cancel = getCancelState(
          { status, startsAt: visit?.[0].starts_at ?? booking.starts_at, hasSchedule: service?.has_schedule !== false, cutoffHours },
          Date.now(),
        );
        if (!cancel.allowed) {
          return Response.json({ ok: false, error: cancel.reason, cutoffHours: cancel.cutoffHours }, { status: 400 });
        }

        const { error: updErr } = await supabaseAdmin
          .from("bookings")
          .update({ status: "cancelled" })
          .in("id", visit ? visit.filter((p) => p.status !== "completed").map((p) => p.id) : [bookingId]);

        if (updErr) {
          return Response.json({ ok: false, error: "update_failed" }, { status: 500 });
        }
        const { notifyBookingCancelled } = await import("@/lib/email/notify-cancellation.server");
        await notifyBookingCancelled(supabaseAdmin, bookingId, "the client");

        return Response.json({ ok: true });
      },
    },
  },
});
