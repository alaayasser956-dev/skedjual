import { formatMoney } from "@/lib/currency";
import type { ClassPay, PayRate } from "@/lib/studio";
import { bizDate } from "@/lib/business-clock";

/** A pay rate in words. */
export function rateLabel(rate: Pick<PayRate, "pay_type" | "pay_value"> | null, currency: string): string {
  if (!rate || rate.pay_type === "none") return "No pay rate set";
  return rate.pay_type === "percent" ? `${rate.pay_value}% of what clients pay` : `${formatMoney(Math.round(rate.pay_value * 100), currency)} per class`;
}

/** "2026-12-01" for the month a day is in; `offset` counts months from it. */
export function monthKey(day: Date, offset = 0): string {
  const d = bizDate(day.getFullYear(), day.getMonth() + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

export function monthDate(key: string): Date {
  const [y = 0, m = 1] = key.split("-").map(Number);
  return bizDate(y, m - 1, 1);
}

/** Classes that earned something and the total, for one instructor's month. */
export function monthTotal(rows: ClassPay[]): { cents: number; classes: number } {
  return { cents: rows.reduce((n, r) => n + r.pay_cents, 0), classes: rows.filter((r) => r.paid > 0).length };
}
