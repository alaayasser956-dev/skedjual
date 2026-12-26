import { useCallback, useEffect, useState } from "react";
import { addDays, format } from "date-fns";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/currency";
import { currentRate, fetchClassPay, fetchInstructors, fetchPayouts, fetchPayRates, studioErrorMessage, type ClassPay, type Instructor, type PayRate, type Payout } from "@/lib/studio";
import { monthDate, monthKey, monthTotal, rateLabel } from "./pay";
import { Button } from "@/components/ui/button";
import { bizDate } from "@/lib/business-clock";

/** What each instructor earned in a month, and whether they were paid. For the owner and managers. */
export function StudioPay({ version = 0 }: { version?: number }) {
  const { businessId, profile } = useAuth();
  const currency = profile?.currency ?? "USD";
  const thisMonth = monthKey(bizDate());
  const [month, setMonth] = useState(thisMonth);
  const [rows, setRows] = useState<ClassPay[]>([]);
  const [instructors, setInstructors] = useState<Instructor[]>([]);
  const [rates, setRates] = useState<PayRate[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "failed">("loading");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!businessId) return;
    try {
      // A day on each side covers a business in another time zone; the month itself comes from the database.
      const [pay, people, r, p] = await Promise.all([
        fetchClassPay(businessId, addDays(monthDate(month), -1), addDays(monthDate(monthKey(monthDate(month), 1)), 1)),
        fetchInstructors(businessId), fetchPayRates(businessId), fetchPayouts(businessId),
      ]);
      setRows(pay.filter((x) => x.month === month)); setInstructors(people); setRates(r); setPayouts(p);
      setState("ok");
    } catch { setState("failed"); }
  }, [businessId, month]);
  useEffect(() => { void load(); }, [load, version]);

  const markPaid = async (i: Instructor) => {
    setBusy(i.id);
    const { error } = await supabase.rpc("studio_mark_paid", { p_employee_id: i.id, p_month: month });
    if (error) toast.error(studioErrorMessage(error));
    else toast.success(`${i.name} is marked as paid for ${format(monthDate(month), "MMMM")}`);
    await load();
    setBusy(null);
  };
  const undo = async (p: Payout) => {
    setBusy(p.employee_id);
    const { error } = await supabase.from("studio_payouts").delete().eq("id", p.id);
    if (error) toast.error(error.message);
    await load();
    setBusy(null);
  };

  const people = instructors
    .map((i) => ({ i, list: rows.filter((r) => r.instructor_id === i.id), payout: payouts.find((p) => p.employee_id === i.id && p.month === month) }))
    .filter((x) => x.list.length > 0 || x.payout || x.i.is_active);
  const total = people.reduce((n, x) => n + (x.payout?.amount_cents ?? monthTotal(x.list).cents), 0);
  const ended = month < thisMonth;

  return (
    <section className="glass-strong rounded-2xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 sm:px-2">
        <div>
          <h2 className="text-lg font-semibold">Instructor pay</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Counts classes where someone used a session or paid.</p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" className="rounded-xl" aria-label="Previous month" onClick={() => setMonth(monthKey(monthDate(month), -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="min-w-32 text-center text-sm font-medium">{format(monthDate(month), "MMMM yyyy")}</span>
          <Button variant="outline" size="icon" className="rounded-xl" aria-label="Next month" disabled={!ended} onClick={() => setMonth(monthKey(monthDate(month), 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>

      {state === "loading" ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      : state === "failed" ? <p className="px-2 py-6 text-sm text-muted-foreground">Couldn't load pay. <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => void load()}>Try again</button></p>
      : people.length === 0 ? <p className="px-2 py-6 text-sm text-muted-foreground">Add someone who teaches classes to see their pay here.</p> : (
        <>
          <ul className="mt-3 divide-y divide-border">
            {people.map(({ i, list, payout }) => {
              const sum = monthTotal(list);
              const amount = payout?.amount_cents ?? sum.cents;
              const classes = payout?.classes ?? sum.classes;
              const expanded = open === i.id;
              return (
                <li key={i.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1 sm:px-2">
                    <button type="button" aria-expanded={expanded} disabled={list.length === 0} onClick={() => setOpen(expanded ? null : i.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{i.name}</span>
                        <span className="block text-xs text-muted-foreground">{classes} class{classes === 1 ? "" : "es"} · {rateLabel(currentRate(rates, i.id, format(bizDate(), "yyyy-MM-dd")), currency)}</span>
                      </span>
                      {list.length > 0 && <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />}
                    </button>
                    <span className="text-sm font-semibold">{formatMoney(amount, currency)}</span>
                    {busy === i.id ? <Loader2 className="h-4 w-4 animate-spin" />
                      : payout ? (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground"><Check className="h-4 w-4" /> Paid {format(bizDate(payout.paid_at), "MMM d")}
                          <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => void undo(payout)}>Undo</Button></span>
                      ) : ended && amount > 0 ? <Button size="sm" variant="outline" className="rounded-lg" onClick={() => void markPaid(i)}>Mark as paid</Button> : null}
                  </div>
                  {expanded && (
                    <ul className="mt-2 space-y-1.5 rounded-xl bg-secondary/40 p-3 text-xs">
                      {payout && payout.amount_cents !== sum.cents && <li className="text-muted-foreground">These classes now add up to {formatMoney(sum.cents, currency)}. Attendance changed after you paid.</li>}
                      {list.map((r) => (
                        <li key={r.session_id} className="flex justify-between gap-3">
                          <span className="min-w-0"><span className="font-medium">{r.class_name}</span> <span className="text-muted-foreground">{format(bizDate(r.starts_at), "EEE, MMM d")} · {r.paid} of {r.attended} counted{r.value_cents !== null ? ` · worth ${formatMoney(r.value_cents, currency)}` : ""}</span></span>
                          <span className="shrink-0 font-medium">{formatMoney(r.pay_cents, currency)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="flex justify-between border-t border-border px-1 pt-3 text-sm font-semibold sm:px-2"><span>{ended ? "Total" : "Total so far"}</span><span>{formatMoney(total, currency)}</span></p>
        </>
      )}
    </section>
  );
}
