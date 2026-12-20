import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canReceiveBookingEmail } from "./team-notification-policy";

export const sendTeamBookingEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ bookingId: z.string().uuid(), kind: z.enum(["created", "updated"]) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: booking } = await context.supabase.from("bookings").select("user_id, location_id").eq("id", data.bookingId).maybeSingle();
    if (!booking) throw new Response("Booking not found", { status: 404 });
    if (booking.user_id !== context.userId) {
      const { data: member } = await context.supabase.from("team_members").select("owner_id, email, access, permissions, location_ids").eq("member_id", context.userId).maybeSingle();
      if (!member || member.owner_id !== booking.user_id || !canReceiveBookingEmail({ ...member, permissions: member.permissions as { bookings?: boolean }, booking_emails_enabled: true }, booking.location_id)) {
        throw new Response("Forbidden", { status: 403 });
      }
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { notifyTeamForBooking } = await import("./email/notify-team.server");
    await notifyTeamForBooking(supabaseAdmin, data.bookingId, data.kind);
    return { ok: true };
  });