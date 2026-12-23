import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ShaderBackground } from "@/components/ShaderBackground";
import { BookingQRCode, encodeBookingQR } from "@/components/BookingQRCode";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import type { BookingTicket } from "@/lib/booking-ticket";
import { lengthLabel } from "@/lib/salon";

export const Route = createFileRoute("/ticket")({
  validateSearch: (s: Record<string, unknown>) => ({
    b: (s.b as string) || "",
    t: (s.t as string) || "",
  }),
  component: TicketPage,
});

type LoadState = "loading" | "ready" | "not_found" | "failed";

const STATUS: Record<BookingTicket["status"], { label: string; className: string }> = {
  pending: { label: "Pending", className: "bg-orange-500/15 text-orange-600 dark:text-orange-400" },
  confirmed: { label: "Confirmed", className: "bg-green-500/15 text-green-700 dark:text-green-400" },
  completed: { label: "Completed", className: "bg-muted text-muted-foreground" },
  cancelled: { label: "Cancelled", className: "bg-destructive/15 text-destructive" },
};

function TicketPage() {
  const { b, t } = useSearch({ from: "/ticket" });
  const valid = !!(b && t);
  const [state, setState] = useState<LoadState>(valid ? "loading" : "not_found");
  const [ticket, setTicket] = useState<BookingTicket | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(async () => {
    if (!valid) return setState("not_found");
    setState("loading");
    try {
      const res = await fetch("/api/public/bookings/ticket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: b, token: t }),
      });
      if (res.status === 404) return setState("not_found");
      const data = (await res.json()) as { ticket?: BookingTicket };
      if (!res.ok || !data.ticket) return setState("failed");
      setTicket(data.ticket);
      setState("ready");
    } catch {
      setState("failed");
    }
  }, [b, t, valid]);

  useEffect(() => { void load(); }, [load]);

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
        setTicket((prev) => prev && { ...prev, status: "cancelled", cancel: { allowed: false, reason: "closed", cutoffHours: 0 } });
        toast.success("Booking cancelled.");
      } else if (data.error === "too_late" || data.error === "closed") {
        toast.error("This booking can no longer be cancelled online.");
        void load();
      } else if (data.error === "not_found") {
        toast.error("We couldn't find this booking.");
      } else {
        toast.error("Couldn't cancel. Please contact the business.");
      }
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setCancelling(false);
      setConfirm(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center px-4 py-12">
      <ShaderBackground />
      <main className="relative glass-strong rounded-3xl max-w-sm w-full overflow-hidden">
        {state === "loading" && <TicketSkeleton />}
        {state === "not_found" && (
          <Message title="Booking not found" text="This ticket link is invalid or incomplete. Open it again from your confirmation email." />
        )}
        {state === "failed" && (
          <Message title="Couldn't load your booking" text="Please check your connection and try again.">
            <Button className="mt-5 rounded-xl" onClick={() => void load()}>Try again</Button>
          </Message>
        )}
        {state === "ready" && ticket && (
          <>
            <TicketDetails ticket={ticket} />
            {ticket.showQr && (ticket.status === "pending" || ticket.status === "confirmed") && (
              <section className="border-t border-dashed border-border px-6 py-6 flex flex-col items-center">
                <div className="rounded-2xl bg-white p-3">
                  <BookingQRCode value={encodeBookingQR(b, t)} size={180} />
                </div>
                <p className="text-xs text-muted-foreground mt-3">Show this QR code on arrival.</p>
              </section>
            )}
            <CancelSection
              ticket={ticket}
              confirm={confirm}
              cancelling={cancelling}
              onConfirm={setConfirm}
              onCancel={handleCancel}
            />
          </>
        )}
      </main>
    </div>
  );
}

function TicketDetails({ ticket }: { ticket: BookingTicket }) {
  const status = STATUS[ticket.status];
  const cancelled = ticket.status === "cancelled";
  const time = [ticket.timeText, ticket.durationMinutes ? lengthLabel(ticket.durationMinutes) : ""].filter(Boolean).join(" · ");
  return (
    <section className="px-6 pt-6 pb-6">
      <header className="flex items-center gap-3">
        <BusinessLogo url={ticket.logoUrl} name={ticket.businessName} />
        <p className="min-w-0 flex-1 font-semibold leading-tight break-words">{ticket.businessName}</p>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${status.className}`}>{status.label}</span>
      </header>

      <h1 className={`mt-7 text-2xl font-semibold tracking-tight break-words ${cancelled ? "text-muted-foreground" : ""}`}>
        {ticket.serviceName}
      </h1>
      {(ticket.dateText || time) && (
        <div className={`mt-2 ${cancelled ? "line-through text-muted-foreground" : ""}`}>
          {ticket.dateText && <p className="font-medium">{ticket.dateText}</p>}
          {time && <p className="text-muted-foreground">{time}</p>}
        </div>
      )}
      {cancelled && <p className="mt-3 text-sm text-muted-foreground">This booking has been cancelled.</p>}

      <dl className="mt-6 space-y-3 text-sm">
        {ticket.staffName && <Row label="With">{ticket.staffName}</Row>}
        {ticket.location && (
          <Row label="Location">
            {ticket.mapsUrl ? (
              <a href={ticket.mapsUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{ticket.location}</a>
            ) : ticket.location}
          </Row>
        )}
        {ticket.bookingCode && <Row label="Booking code"><span className="font-mono">{ticket.bookingCode}</span></Row>}
        {ticket.businessEmail && (
          <Row label="Contact">
            <a href={`mailto:${ticket.businessEmail}`} className="underline underline-offset-4 break-all">{ticket.businessEmail}</a>
          </Row>
        )}
      </dl>
    </section>
  );
}

function CancelSection({ ticket, confirm, cancelling, onConfirm, onCancel }: {
  ticket: BookingTicket;
  confirm: boolean;
  cancelling: boolean;
  onConfirm: (open: boolean) => void;
  onCancel: () => void;
}) {
  if (!ticket.cancel.allowed) {
    if (ticket.cancel.reason !== "too_late") return null;
    return (
      <p className="border-t border-border px-6 py-5 text-center text-xs text-muted-foreground">
        {ticket.cancel.cutoffHours > 0
          ? `Online cancellation closes ${ticket.cancel.cutoffHours} ${ticket.cancel.cutoffHours === 1 ? "hour" : "hours"} before the start.`
          : "This booking has started, so it can't be cancelled online."}
      </p>
    );
  }
  return (
    <section className="border-t border-border px-6 py-5">
      {confirm ? (
        <div className="space-y-3 text-center">
          <p className="text-sm font-medium">Cancel this booking? This can't be undone.</p>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1 h-11 rounded-xl" onClick={() => onConfirm(false)} disabled={cancelling}>
              Keep it
            </Button>
            <Button variant="destructive" className="flex-1 h-11 rounded-xl" onClick={onCancel} disabled={cancelling}>
              {cancelling ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Cancelling" /> : "Yes, cancel"}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="ghost"
          className="w-full h-11 rounded-xl text-destructive hover:text-destructive"
          onClick={() => onConfirm(true)}
        >
          <X className="h-4 w-4 mr-1.5" /> Cancel booking
        </Button>
      )}
    </section>
  );
}

/** The logo, or the business's initial when there is none or it fails to load. */
function BusinessLogo({ url, name }: { url: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (url && !failed) {
    return <img src={url} alt="" onError={() => setFailed(true)} className="h-12 w-12 shrink-0 rounded-xl object-cover" />;
  }
  return (
    <div aria-hidden className="h-12 w-12 shrink-0 rounded-xl bg-foreground text-background grid place-items-center text-lg font-semibold">
      {(name.trim()[0] || "S").toUpperCase()}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-6">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words">{children}</dd>
    </div>
  );
}

function Message({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="p-8 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground mt-2">{text}</p>
      {children}
    </div>
  );
}

function TicketSkeleton() {
  return (
    <div className="p-6" role="status" aria-label="Loading your booking">
      <div className="flex items-center gap-3">
        <Skeleton className="h-12 w-12 rounded-xl" />
        <Skeleton className="h-4 w-32" />
      </div>
      <Skeleton className="mt-7 h-7 w-48" />
      <Skeleton className="mt-3 h-4 w-56" />
      <Skeleton className="mt-2 h-4 w-32" />
      <Skeleton className="mt-8 h-44 w-full rounded-2xl" />
    </div>
  );
}
