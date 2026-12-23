import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { demoAware } from "@/lib/demo/demo-mode";
import { sendReviewRequest } from "@/lib/review-email.functions";

/** Saves a booking's new status, for the whole visit when it is part of one. Marking it completed also sends the review request, when that is on. */
export function useBookingStatus() {
  const sendReview = demoAware(useServerFn(sendReviewRequest), () => ({ sent: false }));
  return async (id: string, status: "confirmed" | "cancelled" | "completed", visitId?: string | null): Promise<boolean> => {
    // A salon visit changes as a whole, except services already done or cancelled on their own.
    const change = supabase.from("bookings").update({ status });
    const { error } = await (visitId ? change.eq("visit_id", visitId).in("status", ["pending", "confirmed"]) : change.eq("id", id));
    if (error) { toast.error(error.message); return false; }
    toast.success(status === "completed" ? "Marked as done" : `Booking ${status}`);
    if (status === "completed") sendReview({ data: { bookingId: id } }).catch(() => { /* silent */ });
    return true;
  };
}
