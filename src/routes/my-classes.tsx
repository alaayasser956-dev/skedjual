import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { addDays, format, startOfDay } from "date-fns";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ShaderBackground } from "@/components/ShaderBackground";
import { getStudioCustomerView, type CustomerClassBooking, type CustomerPackageSummary } from "@/lib/studio.functions";
import { studioErrorMessage } from "@/lib/studio";
import type { TimetableClass } from "@/components/studio/StudioTimetable";

export const Route = createFileRoute("/my-classes")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { b?: string; t?: string } => ({
    ...(typeof s["b"] === "string" ? { b: s["b"] } : {}),
    ...(typeof s["t"] === "string" ? { t: s["t"] } : {}),
  }),
  head: () => ({ meta: [{ title: "My classes" }, { name: "robots", content: "noindex" }] }),
  component: MyClassesPage,
});

interface View {
  businessName: string;
  slug: string | null;
  cancelCutoffHours: number;
  bookings: CustomerClassBooking[];
  packages: CustomerPackageSummary[];
  showPackages: boolean;
}

function MyClassesPage() {
  const { b, t } = Route.useSearch();
  const fetchView = useServerFn(getStudioCustomerView);
  const [view, setView] = useState<View | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "expired">("loading");
  const [busy, setBusy] = useState<string | null>(null);
  const [moving, setMoving] = useState<CustomerClassBooking | null>(null);
  const [options, setOptions] = useState<TimetableClass[]>([]);

  const load = useCallback(async () => {
    if (!b || !t) { setState("expired"); return; }
    try {
      const res = await fetchView({ data: { businessId: b, token: t } });
      if (!res.ok) { setState("expired"); return; }
      setView(res); setState("ok");
    } catch { setState("expired"); }
  }, [b, t, fetchView]);
  useEffect(() => { void load(); }, [load]);

  const canChange = (bk: CustomerClassBooking) =>
    !!view && bk.attendance !== "attended" && bk.attendance !== "absent" && Date.parse(bk.starts_at) - view.cancelCutoffHours * 3600_000 > Date.now();

  const cancel = async (bk: CustomerClassBooking) => {
    setBusy(bk.id);
    const res = await fetch("/api/public/bookings/cancel", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingId: bk.id, token: bk.confirmation_token }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    setBusy(null);
    if (!res.ok || !data.ok) return toast.error(data.error === "too_late" ? "It's too late to cancel this class under the studio's rules." : "Couldn't cancel — please contact the studio.");
    toast.success("Class cancelled.");
    void load();
  };

  const startMove = async (bk: CustomerClassBooking) => {
    if (!b) return;
    setMoving(bk);
    const from = startOfDay(new Date());
    const { data } = await supabase.rpc("get_studio_timetable", { p_business_id: b, p_from: from.toISOString(), p_to: addDays(from, 28).toISOString() });
    setOptions(((data ?? []) as unknown as TimetableClass[]).filter((c) => c.id !== bk.class_session_id && c.spots_left > 0));
  };

  const move = async (c: TimetableClass) => {
    if (!moving) return;
    setBusy(c.id);
    const { error } = await supabase.rpc("studio_reschedule_class", { p_booking_id: moving.id, p_new_session_id: c.id, p_token: moving.confirmation_token });
    setBusy(null);
    if (error) return toast.error(studioErrorMessage(error));
    toast.success("Class moved.");
    setMoving(null);
    void load();
  };

  return (
    <div className="relative min-h-screen px-4 py-12">
      <ShaderBackground />
      <div className="relative max-w-xl mx-auto space-y-4">
        {state === "loading" ? <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        : state === "expired" || !view ? (
          <div className="glass-strong rounded-2xl p-8 text-center">
            <h1 className="text-xl font-semibold">This link has expired</h1>
            <p className="text-sm text-muted-foreground mt-2">Ask for a new link from the studio's booking page under "My classes".</p>
          </div>
        ) : moving ? (
          <div className="glass-strong rounded-2xl p-5 md:p-6">
            <button onClick={() => setMoving(null)} className="text-sm text-muted-foreground hover:text-foreground">← Back</button>
            <h1 className="text-lg font-semibold mt-2">Move "{moving.class_name}" to another class</h1>
            <div className="mt-3 space-y-2">
              {options.length === 0 && <p className="text-sm text-muted-foreground">No other classes with free spots in the next 4 weeks.</p>}
              {options.map((c) => (
                <button key={c.id} disabled={busy === c.id} onClick={() => move(c)} className="w-full text-left rounded-xl border border-border px-3 py-2.5 hover:bg-secondary/50 grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center">
                  <span className="min-w-0"><span className="block text-sm font-medium truncate">{c.name}</span><span className="block text-xs text-muted-foreground">{format(new Date(c.starts_at), "EEE, MMM d · h:mm a")}{c.instructor_name ? ` · ${c.instructor_name}` : ""}</span></span>
                  {busy === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <span className="text-xs text-muted-foreground">{c.spots_left} left</span>}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="text-center mb-2">
              <h1 className="text-2xl font-semibold tracking-tight">My classes</h1>
              <p className="text-sm text-muted-foreground mt-1">{view.businessName}</p>
            </div>
            {view.showPackages && <section className="glass-strong rounded-2xl p-5">
              <h2 className="font-semibold mb-3">Remaining sessions</h2>
              {view.packages.length === 0 ? <p className="text-sm text-muted-foreground">No active package.</p> : (
                <ul className="space-y-2 text-sm">
                  {view.packages.map((p) => (
                    <li key={p.id} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate"><span className="font-medium">{p.name}</span>{p.expires_at && <span className="text-muted-foreground"> · expires {format(new Date(p.expires_at), "MMM d, yyyy")}</span>}</span>
                      <span className="shrink-0 font-semibold">{p.sessions_total === null ? "Unlimited" : `${p.sessions_remaining ?? 0} of ${p.sessions_total}`}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>}
            <section className="glass-strong rounded-2xl p-5">
              <h2 className="font-semibold mb-3">Upcoming classes</h2>
              {view.bookings.length === 0 ? <p className="text-sm text-muted-foreground">You have no upcoming classes.</p> : (
                <ul className="space-y-3">
                  {view.bookings.map((bk) => (
                    <li key={bk.id} className="rounded-xl border border-border p-3">
                      <p className="font-medium text-sm">{bk.class_name}</p>
                      <p className="text-xs text-muted-foreground">{format(new Date(bk.starts_at), "EEEE, MMM d · h:mm a")}{bk.instructor_name ? ` · ${bk.instructor_name}` : ""}</p>
                      {canChange(bk) ? (
                        <div className="mt-2 flex gap-2">
                          <Button size="sm" variant="outline" className="rounded-lg" onClick={() => startMove(bk)}>Move</Button>
                          <Button size="sm" variant="outline" className="rounded-lg text-destructive" disabled={busy === bk.id} onClick={() => cancel(bk)}>{busy === bk.id ? <Loader2 className="h-4 w-4 animate-spin" /> : "Cancel"}</Button>
                        </div>
                      ) : <p className="text-xs text-muted-foreground mt-2">Changes are closed for this class.</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {(view.slug || b) && (
              <div className="text-center"><Button asChild className="rounded-xl"><Link to="/book/$businessId" params={{ businessId: view.slug ?? b ?? "" }}>Book a class</Link></Button></div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
