import { Check } from "lucide-react";
import { BOOKING_TEMPLATES, type BookingTemplate } from "@/lib/booking-templates";

function Thumb({ id }: { id: BookingTemplate }) {
  if (id === "prism") {
    return (
      <div className="relative h-24 overflow-hidden rounded-md bg-background">
        <div className="absolute -left-5 -top-7 h-20 w-20 rounded-full bg-foreground/25 blur-xl" />
        <div className="absolute -bottom-9 -right-3 h-20 w-20 rounded-full bg-foreground/15 blur-xl" />
        <div className="relative m-2.5 rounded-2xl border border-white/30 bg-card/40 p-2 backdrop-blur-md">
          <div className="mb-1.5 flex items-center gap-1">
            <div className="h-3 w-3 rounded-full bg-gradient-primary" />
            <div className="h-1.5 w-10 rounded-full bg-foreground/40" />
          </div>
          <div className="mb-1.5 flex gap-1">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`h-3.5 flex-1 rounded-full ${i === 1 ? "bg-gradient-primary" : "bg-foreground/10"}`} />
            ))}
          </div>
          <div className="h-3.5 rounded-full bg-gradient-primary" />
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
    <div role="radiogroup" aria-label="Booking page look" className="grid gap-3 max-w-xl grid-cols-2">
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
