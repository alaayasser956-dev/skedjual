import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { demoAware } from "@/lib/demo/demo-mode";
import { sendReviewRequest } from "@/lib/review-email.functions";

/** Saves a booking's new status. Marking it completed also sends the review request, when that is on. */
export function useBookingStatus() {
  const sendReview = demoAware(useServerFn(sendReviewRequest), () => ({ sent: false }));
  return async (id: string, status: "confirmed" | "cancelled" | "completed"): Promise<boolean> => {
    const { error } = await supabase.from("bookings").update({ status }).eq("id", id);
    if (error) { toast.error(error.message); return false; }
    toast.success(status === "completed" ? "Marked as done" : `Booking ${status}`);
    if (status === "completed") sendReview({ data: { bookingId: id } }).catch(() => { /* silent */ });
    return true;
  };
}
