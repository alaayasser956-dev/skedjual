import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { ShaderBackground } from "@/components/ShaderBackground";
import { BookingQRCode, encodeBookingQR } from "@/components/BookingQRCode";
import { Button } from "@/components/ui/button";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/ticket")({
  validateSearch: (s: Record<string, unknown>) => ({
    b: (s.b as string) || "",
    t: (s.t as string) || "",
  }),
  component: TicketPage,
});

function TicketPage() {
  const { b, t } = useSearch({ from: "/ticket" });
  const valid = !!(b && t);
  const [cancelling, setCancelling] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const handleCancel = async () => {
    setCancelling(true);
    try {
      const res = await fetch("/api/public/bookings/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: b, token: t }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        setCancelled(true);
        toast.success("Booking cancelled.");
      } else if (data.error === "too_late") {
        toast.error("This booking has already started or passed.");
      } else if (data.error === "not_found") {
        toast.error("We couldn't find this booking.");
      } else {
        toast.error("Couldn't cancel — please contact the business.");
      }
    } catch {
      toast.error("Network error — try again.");
    } finally {
      setCancelling(false);
      setConfirm(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center px-4 py-12">
      <ShaderBackground />
      <div className="relative glass-strong rounded-2xl p-8 max-w-sm w-full text-center">
        <h1 className="text-2xl font-semibold mb-1">Your booking</h1>
        <p className="text-sm text-muted-foreground mb-6">
          {cancelled ? "This booking has been cancelled." : "Show this QR code on arrival."}
        </p>
        {valid && !cancelled ? (
          <>
            <div className="flex justify-center mb-4">
              <div className="rounded-xl bg-white p-4">
                <BookingQRCode value={encodeBookingQR(b, t)} size={240} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-4 mb-6">
              Save this page or take a screenshot.
            </p>
            {confirm ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Cancel this booking?</p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="flex-1 rounded-xl"
                    onClick={() => setConfirm(false)}
                    disabled={cancelling}
                  >
                    Keep it
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1 rounded-xl"
                    onClick={handleCancel}
                    disabled={cancelling}
                  >
                    {cancelling ? <Loader2 className="h-4 w-4 animate-spin" /> : "Yes, cancel"}
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive rounded-xl"
                onClick={() => setConfirm(true)}
              >
                <X className="h-4 w-4 mr-1.5" /> Cancel booking
              </Button>
            )}
          </>
        ) : !valid ? (
          <p className="text-destructive text-sm">Invalid ticket link.</p>
        ) : null}
      </div>
    </div>
  );
}
