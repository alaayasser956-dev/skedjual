import { createFileRoute } from "@tanstack/react-router";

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
          .select("id, user_id, confirmation_token, status, starts_at, class_session_id")
          .eq("id", bookingId)
          .maybeSingle();

        if (error || !booking || booking.confirmation_token !== token) {
          return Response.json({ ok: false, error: "not_found" }, { status: 404 });
        }
        if (booking.status === "cancelled") {
          return Response.json({ ok: true, alreadyCancelled: true });
        }
        if (new Date(booking.starts_at).getTime() <= Date.now()) {
          return Response.json({ ok: false, error: "too_late" }, { status: 400 });
        }

        // Studio classes: respect the studio's cancellation cut-off.
        if (booking.class_session_id) {
          const { data: rules } = await supabaseAdmin
            .from("profiles")
            .select("studio_rules")
            .eq("id", booking.user_id)
            .maybeSingle();
          const raw = (rules?.studio_rules ?? {}) as { cancel_cutoff_hours?: unknown };
          const cutoffHours = Number(raw.cancel_cutoff_hours) || 0;
          if (new Date(booking.starts_at).getTime() - cutoffHours * 3600_000 <= Date.now()) {
            return Response.json({ ok: false, error: "too_late", cutoffHours }, { status: 400 });
          }
        }

        const { error: updErr } = await supabaseAdmin
          .from("bookings")
          .update({ status: "cancelled" })
          .eq("id", bookingId);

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
