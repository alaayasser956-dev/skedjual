import { Check } from "lucide-react";
import { BOOKING_TEMPLATES, type BookingTemplate } from "@/lib/booking-templates";

function Thumb({ id }: { id: BookingTemplate }) {
  if (id === "glass") {
    return (
      <div className="relative h-24 overflow-hidden rounded-md bg-background">
        <div className="absolute -left-4 -top-6 h-20 w-20 rounded-full bg-primary/50 blur-xl" />
        <div className="absolute -bottom-8 -right-4 h-20 w-20 rounded-full bg-primary/30 blur-xl" />
        <div className="relative m-2.5 space-y-1.5">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-foreground/30" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-4 rounded-xl border border-foreground/10 bg-card/60" />
          ))}
        </div>
      </div>
    );
  }
  if (id === "editorial") {
    return (
      <div className="h-24 rounded-md bg-background p-2.5">
        <div className="mb-1.5 h-2 w-14 rounded-sm bg-foreground" />
        <div className="mb-1 h-px bg-foreground" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center justify-between border-t border-foreground/20 py-1.5">
            <div className="h-1.5 w-12 rounded-sm bg-foreground/60" />
            <div className="h-1.5 w-3 rounded-sm bg-foreground/30" />
          </div>
        ))}
      </div>
    );
  }
  if (id === "aurora") {
    return (
      <div className="relative h-24 overflow-hidden rounded-md bg-background">
        <div className="absolute -right-5 -top-6 h-20 w-20 rounded-full bg-primary/50 blur-xl" />
        <div className="absolute -bottom-8 -left-5 h-20 w-20 rounded-full bg-accent blur-xl" />
        <div className="relative m-2.5 space-y-1.5">
          <div className="mx-auto h-4 w-4 rounded-full bg-gradient-primary" />
          {[0, 1].map((i) => (
            <div key={i} className="h-5 rounded-2xl border border-primary/20 bg-card" />
          ))}
          <div className="mx-auto h-3 w-14 rounded-full bg-gradient-primary" />
        </div>
      </div>
    );
  }
  return (
    <div className="h-24 rounded-md bg-secondary/60 p-2.5">
      <div className="mx-auto mb-1.5 h-3 w-3 rounded bg-gradient-primary" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="mb-1.5 h-4 rounded-lg border border-border bg-card" />
      ))}
    </div>
  );
}

export function BookingTemplatePicker({ value, onChange }: { value: BookingTemplate; onChange: (v: BookingTemplate) => void }) {
  return (
    <div role="radiogroup" aria-label="Booking page look" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {BOOKING_TEMPLATES.map((t) => {
        const active = value === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(t.id)}
            className={`rounded-lg border p-3 text-left transition ${active ? "border-primary ring-2 ring-primary/30 bg-primary/5" : "border-border hover:bg-secondary/40"}`}
          >
            <Thumb id={t.id} />
            <div className="mt-3 flex items-center justify-between gap-2">
              <p className="text-sm font-medium">{t.name}</p>
              {active && <Check className="h-4 w-4 text-primary" />}
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{t.hint}</p>
          </button>
        );
      })}
    </div>
  );
}
