import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, endOfMonth, format, startOfMonth, subMonths } from "date-fns";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StudioGate, StudioHeader } from "@/components/studio/StudioGate";
import { formatMoney } from "@/lib/currency";

export const Route = createFileRoute("/dashboard/studio/commissions")({
  head: () => ({ meta: [{ title: "Commissions — Skedjual Studios" }] }),
  component: () => <StudioGate><CommissionsPage /></StudioGate>,
});

interface Row {
  month: string;
  instructor_id: string;
  instructor_name: string;
  commission_type: "none" | "percent" | "fixed";
  commission_value: number;
  classes_taught: number;
  attended_sessions: number;
  paid_sessions: number;
  session_value_cents: number;
  commission_cents: number;
}

function CommissionsPage() {
  const { businessId, profile, instructor } = useAuth();
  const currency = profile?.currency ?? "USD";
  const [from, setFrom] = useState(format(startOfMonth(new Date()), "yyyy-MM-dd"));
  const [to, setTo] = useState(format(endOfMonth(new Date()), "yyyy-MM-dd"));
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!businessId) return;
    const [fy = 0, fm = 1, fd = 1] = from.split("-").map(Number);
    const [ty = 0, tm = 1, td = 1] = to.split("-").map(Number);
    const start = new Date(fy, fm - 1, fd);
    const end = addDays(new Date(ty, tm - 1, td), 1);
    if (!(end.getTime() > start.getTime())) return;
    if (end.getTime() - start.getTime() > 400 * 86400000) { toast.error("Pick a range of up to 13 months."); return; }
    setLoading(true);
    const { data, error } = await supabase.rpc("studio_commission_report", { p_owner: businessId, p_from: start.toISOString(), p_to: end.toISOString() });
    setLoading(false);
    if (error) return toast.error(error.message);
    setRows(((data ?? []) as unknown as Row[]).map((r) => ({
      ...r, commission_value: Number(r.commission_value), classes_taught: Number(r.classes_taught), attended_sessions: Number(r.attended_sessions),
      paid_sessions: Number(r.paid_sessions), session_value_cents: Number(r.session_value_cents), commission_cents: Number(r.commission_cents),
    })));
  }, [businessId, from, to]);
  useEffect(() => { void load(); }, [load]);

  const byInstructor = useMemo(() => {
    const map = new Map<string, Row>();
    for (const r of rows) {
      const cur = map.get(r.instructor_id);
      if (!cur) map.set(r.instructor_id, { ...r });
      else {
        cur.classes_taught += r.classes_taught; cur.attended_sessions += r.attended_sessions; cur.paid_sessions += r.paid_sessions;
        cur.session_value_cents += r.session_value_cents; cur.commission_cents += r.commission_cents;
      }
    }
    return [...map.values()].sort((a, b) => b.commission_cents - a.commission_cents);
  }, [rows]);
  const months = useMemo(() => [...new Set(rows.map((r) => r.month))].sort(), [rows]);
  const total = byInstructor.reduce((n, r) => n + r.commission_cents, 0);

  const preset = (offset: number) => {
    const d = subMonths(new Date(), offset);
    setFrom(format(startOfMonth(d), "yyyy-MM-dd")); setTo(format(endOfMonth(d), "yyyy-MM-dd"));
  };
  const rate = (r: Row) => r.commission_type === "percent" ? `${r.commission_value}% of session value`
    : r.commission_type === "fixed" ? `${formatMoney(Math.round(r.commission_value * 100), currency)} per class taught` : "No commission set";

  return (
    <div>
      <StudioHeader title="Commissions" subtitle={instructor ? "Your commission from classes you taught." : "Commission earned by each instructor from attended, paid sessions."} />

      <div className="glass rounded-2xl p-4 md:p-5 mb-4 flex flex-wrap items-end gap-3">
        <div className="space-y-1.5"><Label htmlFor="cm-from">From</Label><Input id="cm-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-xl w-[160px]" /></div>
        <div className="space-y-1.5"><Label htmlFor="cm-to">To</Label><Input id="cm-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-xl w-[160px]" /></div>
        <Button variant="outline" className="rounded-xl" onClick={() => preset(0)}>This month</Button>
        <Button variant="outline" className="rounded-xl" onClick={() => preset(1)}>Last month</Button>
        <div className="ml-auto text-right">
          <p className="text-xs text-muted-foreground">Total commission</p>
          <p className="text-2xl font-semibold" data-testid="commission-total">{formatMoney(total, currency)}</p>
        </div>
      </div>

      {loading ? <div className="glass rounded-2xl p-12 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      : byInstructor.length === 0 ? <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">No attended sessions in this period.</div> : (
        <>
          <div className="glass rounded-2xl overflow-x-auto mb-4">
            <table className="w-full text-sm min-w-[640px]">
              <thead className="bg-secondary/60 text-muted-foreground text-xs">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">Instructor</th>
                  <th className="text-right px-4 py-2.5 font-medium">Classes taught</th>
                  <th className="text-right px-4 py-2.5 font-medium">Attended</th>
                  <th className="text-right px-4 py-2.5 font-medium">Paid</th>
                  <th className="text-right px-4 py-2.5 font-medium">Session value</th>
                  <th className="text-right px-4 py-2.5 font-medium">Commission</th>
                </tr>
              </thead>
              <tbody>
                {byInstructor.map((r) => (
                  <tr key={r.instructor_id} className="border-t border-border">
                    <td className="px-4 py-3"><p className="font-medium">{r.instructor_name}</p><p className="text-xs text-muted-foreground">{rate(r)}</p></td>
                    <td className="px-4 py-3 text-right">{r.classes_taught}</td>
                    <td className="px-4 py-3 text-right">{r.attended_sessions}</td>
                    <td className="px-4 py-3 text-right">{r.paid_sessions}</td>
                    <td className="px-4 py-3 text-right">{formatMoney(r.session_value_cents, currency)}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatMoney(r.commission_cents, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {months.length > 1 && (
            <div className="glass rounded-2xl p-5">
              <h2 className="font-semibold mb-3">Monthly summary</h2>
              <ul className="space-y-3 text-sm">
                {months.map((m) => {
                  const list = rows.filter((r) => r.month === m);
                  return (
                    <li key={m}>
                      <div className="flex justify-between font-medium"><span>{format(new Date(`${m}T00:00:00`), "MMMM yyyy")}</span><span>{formatMoney(list.reduce((n, r) => n + r.commission_cents, 0), currency)}</span></div>
                      {list.map((r) => (
                        <div key={r.instructor_id} className="flex justify-between text-xs text-muted-foreground mt-1"><span>{r.instructor_name} · {r.paid_sessions} paid sessions</span><span>{formatMoney(r.commission_cents, currency)}</span></div>
                      ))}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <p className="text-xs text-muted-foreground mt-3">Only attended sessions that used a package or were marked as a paid drop-in count. Cancelled classes and bookings are excluded.</p>
        </>
      )}
    </div>
  );
}
