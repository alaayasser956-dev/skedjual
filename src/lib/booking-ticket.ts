/** Note the database writes on bookings reserved through the lead form (see `reserve_lead_meeting`). */
export const LEAD_MEETING_NOTE = "Meeting from lead form";

/** What the public ticket page may show. Only returned to someone holding the booking's secret token. */
export interface BookingTicket {
  status: "pending" | "confirmed" | "cancelled" | "completed";
  serviceName: string;
  dateText: string;
  timeText: string;
  durationMinutes: number | null;
  staffName: string | null;
  location: string | null;
  mapsUrl: string | null;
  bookingCode: string | null;
  businessName: string;
  businessEmail: string | null;
  logoUrl: string | null;
  /** Lead form meetings have no check-in QR code. */
  showQr: boolean;
  cancel: CancelState;
}

export type CancelState =
  | { allowed: true }
  | { allowed: false; reason: "closed" | "too_late"; cutoffHours: number };

/** Whether the customer may still cancel. Shared by the ticket page and the cancel endpoint so they always agree. */
export function getCancelState(
  booking: { status: string; startsAt: string; hasSchedule: boolean; cutoffHours: number },
  now: number,
): CancelState {
  const cutoffHours = Math.max(0, booking.cutoffHours || 0);
  if (booking.status === "cancelled" || booking.status === "completed") {
    return { allowed: false, reason: "closed", cutoffHours };
  }
  // Services without a schedule store the moment of booking as their start.
  if (booking.hasSchedule && Date.parse(booking.startsAt) - cutoffHours * 3600_000 <= now) {
    return { allowed: false, reason: "too_late", cutoffHours };
  }
  return { allowed: true };
}
