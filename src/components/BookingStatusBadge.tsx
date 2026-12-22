const STYLES: Record<string, string> = {
  confirmed: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  pending: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
  cancelled: "bg-destructive/15 text-destructive",
  completed: "bg-muted text-muted-foreground",
};

export function BookingStatusBadge({ status }: { status: string }) {
  return <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs capitalize ${STYLES[status] ?? STYLES.pending}`}>{status}</span>;
}
