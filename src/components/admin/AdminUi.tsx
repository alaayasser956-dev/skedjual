import type { ReactNode } from "react";
import { STATE_LABELS, accountName, type AccountState, type AdminAccount } from "@/lib/admin-accounts";

export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function Panel({ title, sub, action, children }: { title: string; sub?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Figure({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight">{typeof value === "number" ? value.toLocaleString("en-US") : value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function AccountAvatar({ account, large }: { account: AdminAccount; large?: boolean }) {
  const size = large ? "h-14 w-14 rounded-2xl text-xl" : "h-10 w-10 rounded-xl text-sm";
  return account.logo_url
    ? <img src={account.logo_url} alt="" className={`${size} shrink-0 border border-border object-cover`} />
    : <span aria-hidden className={`${size} flex shrink-0 items-center justify-center bg-secondary font-semibold uppercase`}>{accountName(account).trim().charAt(0)}</span>;
}

const STATE_STYLES: Record<AccountState, string> = {
  active: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  pending: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
  off: "bg-muted text-muted-foreground",
  rejected: "bg-destructive/15 text-destructive",
};
export function StatePill({ state }: { state: AccountState }) {
  return <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs ${STATE_STYLES[state]}`}>{STATE_LABELS[state]}</span>;
}

export const Loading = () => <p className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">Loading…</p>;

export function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
      This couldn't be loaded.{" "}
      <button type="button" onClick={onRetry} className="font-medium text-foreground underline underline-offset-2">Try again</button>
    </div>
  );
}
