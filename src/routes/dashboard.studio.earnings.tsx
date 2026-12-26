import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { addDays, format } from "date-fns";
import { Check, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/currency";
import { currentRate, fetchClassPay, fetchPayouts, fetchPayRates, type ClassPay, type PayRate, type Payout } from "@/lib/studio";
import { StudioGate, StudioHeader } from "@/components/studio/StudioGate";
import { monthDate, monthKey, monthTotal, rateLabel } from "@/components/studio/pay";
import { bizDate } from "@/lib/business-clock";

export const Route = createFileRoute("/dashboard/studio/earnings")({
  head: () => ({ meta: [{ title: "Earnings | SKEDJUAL" }] }),
  component: () => <StudioGate><EarningsPage /></StudioGate>,
});

const MONTHS_SHOWN = 6;

/** An instructor's own pay: this month so far, each class, and which months were paid. */
function EarningsPage() {
  const { businessId, profile, instructor } = useAuth();
  const currency = profile?.currency ?? "USD";
  const thisMonth = monthKey(bizDate());
  const [month, setMonth] = useState(thisMonth);
  const [rows, setRows] = useState<ClassPay[]>([]);
  const [rates, setRates] = useState<PayRate[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "failed">("loading");

  const load = useCallback(async () => {
    if (!businessId) return;
    try {
      const [pay, r, p] = await Promise.all([
        fetchClassPay(businessId, addDays(monthDate(monthKey(bizDate(), 1 - MONTHS_SHOWN)), -1), addDays(bizDate(), 1)),
        fetchPayRates(businessId), fetchPayouts(businessId),
      ]);
      setRows(pay); setRates(r); setPayouts(p); setState("ok");
    } catch { setState("failed"); }
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);

  if (state === "loading") return <div className="flex justify-center py-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (state === "failed") return <p className="py-20 text-center text-sm text-muted-foreground">Couldn't load your earnings. <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => void load()}>Try again</button></p>;

  const months = Array.from({ length: MONTHS_SHOWN }, (_, i) => monthKey(bizDate(), -i));
  const of = (key: string) => {
    const list = rows.filter((r) => r.month === key);
    const payout = payouts.find((p) => p.month === key);
    const sum = monthTotal(list);
    return { list, payout, cents: payout?.amount_cents ?? sum.cents, classes: payout?.classes ?? sum.classes };
  };
  const shown = of(month);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <StudioHeader title="Earnings" subtitle={instructor ? rateLabel(currentRate(rates, instructor.id, format(bizDate(), "yyyy-MM-dd")), currency) : ""} />

      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {months.map((key) => (
          <button key={key} type="button" aria-pressed={month === key} onClick={() => setMonth(key)}
            className={`h-10 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors ${month === key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary"}`}>
            {key === thisMonth ? "This month" : format(monthDate(key), "MMMM")}
          </button>
        ))}
      </div>

      <section className="glass-strong mb-4 rounded-2xl p-5 md:p-6">
        <p className="text-sm text-muted-foreground">{month === thisMonth ? `${format(monthDate(month), "MMMM")} so far` : format(monthDate(month), "MMMM yyyy")}</p>
        <p className="mt-1 text-3xl font-semibold tracking-tight">{formatMoney(shown.cents, currency)}</p>
        <p className="mt-1 text-sm text-muted-foreground">{shown.classes} class{shown.classes === 1 ? "" : "es"}</p>
        {month !== thisMonth && shown.cents > 0 && (
          <p className="mt-3 flex items-center gap-1.5 text-sm font-medium">
            {shown.payout ? <><Check className="h-4 w-4" /> Paid on {format(bizDate(shown.payout.paid_at), "MMM d")}</> : "Not paid yet"}
          </p>
        )}
      </section>

      <section className="glass-strong rounded-2xl p-5 md:p-6">
        <h2 className="font-semibold">Classes</h2>
        {shown.list.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Classes appear here once attendance is taken.</p> : (
          <ul className="mt-2 divide-y divide-border">
            {shown.list.map((r) => (
              <li key={r.session_id} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0"><span className="block truncate text-sm font-medium">{r.class_name}</span><span className="block text-xs text-muted-foreground">{format(bizDate(r.starts_at), "EEE, MMM d · h:mm a")} · {r.attended} came{r.paid < r.attended ? `, ${r.paid} counted` : ""}</span></span>
                <span className="shrink-0 text-sm font-semibold">{formatMoney(r.pay_cents, currency)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted-foreground">A person counts when they came and used a session or paid for the class.</p>
      </section>
    </div>
  );
}
