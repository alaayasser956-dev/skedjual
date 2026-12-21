import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { CheckCircle2, Loader2, ScanLine, X } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { decodeBookingQR } from "@/components/BookingQRCode";
import { format } from "date-fns";
import { useServerFn } from "@tanstack/react-start";
import { sendReviewRequest } from "@/lib/review-email.functions";
import { demoAware } from "@/lib/demo/demo-mode";

export const Route = createFileRoute("/dashboard/scan")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  component: ScanPage,
});

interface ScannedBooking {
  id: string;
  customer_name: string;
  customer_email: string;
  starts_at: string;
  duration_minutes: number;
  status: string;
  booking_code: string | null;
}

function ScanPage() {
  const navigate = useNavigate();
  const { profile, isAdmin } = useAuth();
  const containerId = "qr-reader";
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastDecodeRef = useRef<string>("");
  const [scanning, setScanning] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<ScannedBooking | null>(null);
  const [animatingCheck, setAnimatingCheck] = useState(false);
  const sendReview = demoAware(useServerFn(sendReviewRequest), () => ({ sent: false }));

  const qrEnabled = isAdmin || profile?.features?.qr_enabled !== false;

  useEffect(() => {
    if (!qrEnabled) navigate({ to: "/dashboard" });
  }, [qrEnabled, navigate]);

  useEffect(() => {
    return () => {
      try {
        scannerRef.current?.stop().catch(() => {});
        scannerRef.current?.clear();
      } catch {
        /* ignore */
      }
    };
  }, []);

  const startScanner = async () => {
    setResult(null);
    if (scannerRef.current) {
      try { await scannerRef.current.stop(); } catch { /* ignore */ }
    }
    const scanner = new Html5Qrcode(containerId);
    scannerRef.current = scanner;
    setScanning(true);
    try {
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decoded) => handleDecoded(decoded),
        () => { /* per-frame errors are noisy; ignore */ },
      );
    } catch (err) {
      setScanning(false);
      toast.error("Could not start camera. Check permissions.");
      console.error(err);
    }
  };

  const stopScanner = async () => {
    try {
      await scannerRef.current?.stop();
      scannerRef.current?.clear();
    } catch { /* ignore */ }
    setScanning(false);
  };

  const handleDecoded = async (raw: string) => {
    if (processing) return;
    if (raw === lastDecodeRef.current) return;
    lastDecodeRef.current = raw;

    const parsed = decodeBookingQR(raw);
    if (!parsed) {
      toast.error("Unrecognised QR code");
      return;
    }
    setProcessing(true);
    await stopScanner();

    const { data: booking, error } = await supabase
      .from("bookings")
      .select("id, customer_name, customer_email, starts_at, duration_minutes, status, booking_code, confirmation_token")
      .eq("id", parsed.bookingId)
      .maybeSingle();

    if (error || !booking) {
      toast.error("Booking not found");
      setProcessing(false);
      return;
    }
    if (booking.confirmation_token !== parsed.token) {
      toast.error("Invalid QR code");
      setProcessing(false);
      return;
    }

    if (booking.status !== "completed") {
      const { data: updated, error: upErr } = await supabase
        .from("bookings")
        .update({ status: "completed" })
        .eq("id", booking.id)
        .select("id");
      if (upErr || !updated?.length) {
        toast.error(upErr?.message ?? "Couldn't mark this booking as completed.");
        setProcessing(false);
        return;
      }
      sendReview({ data: { bookingId: booking.id } }).catch(() => { /* silent */ });
    }

    setResult({ ...booking, status: "completed" } as ScannedBooking);
    toast.success("Booking marked as completed");
    setAnimatingCheck(true);
    setProcessing(false);
    setTimeout(() => setAnimatingCheck(false), 1400);
    setTimeout(() => { lastDecodeRef.current = ""; }, 2500);
  };

  return (
    <div>
      <div className="mb-7 md:mb-10">
        <h1 className="text-2xl md:text-3xl xl:text-4xl font-semibold tracking-tight">Scan check-in QR</h1>
        <p className="text-sm text-muted-foreground mt-1">Scan a booking's QR code to mark it complete.</p>
      </div>

      <div className="glass-strong rounded-2xl p-5 md:p-8 max-w-3xl mx-auto">
        <style>{`
          #${containerId} { display: flex; align-items: center; justify-content: center; }
          #${containerId} video { width: 100% !important; height: 100% !important; object-fit: cover; border-radius: 1rem; }
          #${containerId} > div { width: 100% !important; height: 100% !important; border: 0 !important; }
        `}</style>
        <div className="relative mx-auto w-full max-w-md aspect-square rounded-2xl overflow-hidden bg-secondary/40 border border-border">
          <div id={containerId} className="absolute inset-0" />
          {!scanning && !result && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted-foreground">
              <ScanLine className="h-12 w-12" />
              <p className="text-sm">Press start to open the camera</p>
            </div>
          )}
          {animatingCheck && (
            <div className="absolute inset-0 bg-success/15 backdrop-blur-sm flex items-center justify-center animate-fade-in">
              <div className="h-24 w-24 rounded-full bg-success flex items-center justify-center animate-scale-in shadow-elegant">
                <CheckCircle2 className="h-14 w-14 text-success-foreground" strokeWidth={3} />
              </div>
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {!scanning ? (
            <Button onClick={startScanner} disabled={processing} className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow">
              {processing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ScanLine className="h-4 w-4 mr-2" />}
              {result ? "Scan another" : "Start scanning"}
            </Button>
          ) : (
            <Button onClick={stopScanner} variant="outline" className="rounded-xl">
              <X className="h-4 w-4 mr-2" /> Stop
            </Button>
          )}
        </div>

        {result && (
          <div className="mt-6 rounded-2xl border border-border bg-secondary/30 p-5 animate-fade-in">
            <div className="flex items-center gap-2 text-success mb-3">
              <CheckCircle2 className="h-5 w-5" />
              <span className="font-medium">Checked in</span>
              <span className="ml-auto rounded-md bg-foreground px-2 py-0.5 text-xs font-medium text-background">Completed</span>
            </div>
            <p className="text-lg font-semibold">{result.customer_name}</p>
            <p className="text-sm text-muted-foreground">{result.customer_email}</p>
            <p className="text-sm mt-2">
              {format(new Date(result.starts_at), "EEE, MMM d · h:mm a")} · {result.duration_minutes} min
            </p>
            {result.booking_code && (
              <p className="text-xs font-mono text-muted-foreground mt-1">{result.booking_code}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
