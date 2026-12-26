import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { Loader2, Search } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { sessionsLeftLabel } from "@/lib/studio";
import { Input } from "@/components/ui/input";
import { StudioGate, StudioHeader } from "@/components/studio/StudioGate";
import type { Database } from "@/integrations/supabase/types";
import { bizDate } from "@/lib/business-clock";

export const Route = createFileRoute("/dashboard/studio/clients")({
  head: () => ({ meta: [{ title: "Clients | SKEDJUAL" }] }),
  component: () => <StudioGate><MyClientsPage /></StudioGate>,
});

type MyClient = Database["public"]["Functions"]["studio_my_clients"]["Returns"][number];

/** Everyone booked into this instructor's own classes. */
function MyClientsPage() {
  const { profile } = useAuth();
  const packagesOn = profile?.features?.studio_packages_enabled !== false;
  const [rows, setRows] = useState<MyClient[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "failed">("loading");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("studio_my_clients");
    if (error) return setState("failed");
    setRows(data ?? []); setState("ok");
  }, []);
  useEffect(() => { void load(); }, [load]);

  const term = q.trim().toLowerCase();
  const shown = term ? rows.filter((r) => [r.name, r.email, r.phone].some((v) => v?.toLowerCase().includes(term))) : rows;

  return (
    <div className="mx-auto w-full max-w-3xl">
      <StudioHeader title="Clients" subtitle="Everyone who books your classes." />
      {state === "loading" ? <div className="flex justify-center py-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      : state === "failed" ? <p className="py-20 text-center text-sm text-muted-foreground">Couldn't load your clients. <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => void load()}>Try again</button></p>
      : rows.length === 0 ? <p className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">Clients appear here once someone books one of your classes.</p> : (
        <>
          <div className="relative mb-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" aria-label="Search clients" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} className="rounded-xl pl-9" />
          </div>
          <ul className="glass-strong divide-y divide-border overflow-hidden rounded-2xl">
            {shown.map((c) => (
              <li key={c.client_id} className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{c.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {[Number(c.visits) === 0 ? "No visits yet" : `${c.visits} visit${Number(c.visits) === 1 ? "" : "s"}`, c.next_class ? `Next ${format(bizDate(c.next_class), "EEE, MMM d · h:mm a")}` : c.last_visit ? `Last came ${format(bizDate(c.last_visit), "MMM d")}` : null].filter(Boolean).join(" · ")}
                  </p>
                  {(c.phone || c.email) && (
                    <p className="flex flex-wrap gap-x-3 text-xs">
                      {c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="underline underline-offset-2">{c.phone}</a>}
                      {c.email && <a href={`mailto:${c.email}`} className="break-all underline underline-offset-2">{c.email}</a>}
                    </p>
                  )}
                </div>
                {packagesOn && <span className="shrink-0 rounded-md bg-secondary px-2 py-1 text-xs font-medium">{sessionsLeftLabel(c.sessions_left)}</span>}
              </li>
            ))}
            {shown.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted-foreground">Nobody matches "{q.trim()}".</li>}
          </ul>
        </>
      )}
    </div>
  );
}
