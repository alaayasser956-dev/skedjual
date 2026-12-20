import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatMoney } from "@/lib/currency";
import { isPackageUsable, packageSessionsLabel, studioErrorMessage, type CustomerPackage, type LedgerEntry, type StudioPackage } from "@/lib/studio";

interface ClassBooking {
  id: string;
  starts_at: string;
  status: string;
  attendance: string | null;
  staff_name: string | null;
  class_session_id: string | null;
}

const REASON: Record<LedgerEntry["reason"], string> = {
  purchase: "Package added", attendance: "Attended class", no_show: "No-show", reversal: "Reversed", manual: "Manual adjustment",
};

/** Packages, session balance, attendance and upcoming classes for one client (Studios businesses). */
export function ClientStudioPanel({ bizId, clientId, currency }: { bizId: string; clientId: string; currency: string }) {
  const [catalog, setCatalog] = useState<StudioPackage[]>([]);
  const [packages, setPackages] = useState<CustomerPackage[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [bookings, setBookings] = useState<ClassBooking[]>([]);
  const [classNames, setClassNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [delta, setDelta] = useState("1");
  const [note, setNote] = useState("");
  const [showLedger, setShowLedger] = useState(false);

  const load = useCallback(async () => {
    const [cat, pk, lg, bk] = await Promise.all([
      supabase.from("studio_packages").select("id, name, description, sessions_count, validity_days, price_cents, is_active, sort_order").eq("user_id", bizId).eq("is_active", true).order("sort_order").order("name"),
      supabase.from("customer_packages").select("id, client_id, package_id, name, sessions_total, sessions_remaining, price_cents, purchased_at, expires_at, status").eq("client_id", clientId).order("purchased_at", { ascending: false }),
      supabase.from("session_ledger").select("id, customer_package_id, booking_id, delta, reason, note, reversed_at, created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(200),
      supabase.from("bookings").select("id, starts_at, status, attendance, staff_name, class_session_id").eq("client_ref", clientId).not("class_session_id", "is", null).order("starts_at", { ascending: false }).limit(300),
    ]);
    setCatalog((cat.data ?? []) as StudioPackage[]);
    setPackages((pk.data ?? []) as unknown as CustomerPackage[]);
    setLedger((lg.data ?? []) as unknown as LedgerEntry[]);
    const list = (bk.data ?? []) as ClassBooking[];
    setBookings(list);
    const ids = [...new Set(list.map((b) => b.class_session_id).filter((v): v is string => !!v))];
    if (ids.length) {
      const { data } = await supabase.from("class_sessions").select("id, name").in("id", ids);
      setClassNames(Object.fromEntries((data ?? []).map((s) => [s.id, s.name])));
    }
    setLoading(false);
  }, [bizId, clientId]);
  useEffect(() => { setLoading(true); void load(); }, [load]);

  const assign = async () => {
    if (!pick) return;
    setBusy(true);
    const { error } = await supabase.rpc("studio_assign_package", { p_client_id: clientId, p_package_id: pick });
    setBusy(false);
    if (error) return toast.error(studioErrorMessage(error));
    toast.success("Package added");
    setPick("");
    void load();
  };

  const adjust = async (id: string) => {
    const n = Math.trunc(Number(delta));
    if (!n) return toast.error("Enter how many sessions to add or remove.");
    setBusy(true);
    const { error } = await supabase.rpc("studio_adjust_sessions", { p_customer_package_id: id, p_delta: n, p_note: note });
    setBusy(false);
    if (error) return toast.error(studioErrorMessage(error));
    toast.success("Balance updated");
    setAdjusting(null); setNote(""); setDelta("1");
    void load();
  };

  const cancelPackage = async (p: CustomerPackage) => {
    const { error } = await supabase.rpc("studio_update_customer_package", { p_id: p.id, p_expires_at: p.expires_at as string, p_status: p.status === "active" ? "cancelled" : "active" });
    if (error) return toast.error(studioErrorMessage(error));
    void load();
  };

  if (loading) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  const usable = packages.filter((p) => isPackageUsable(p));
  const purchased = packages.filter((p) => p.status === "active").reduce((n, p) => n + (p.sessions_total ?? 0), 0);
  const attended = bookings.filter((b) => b.attendance === "attended").length;
  const unlimited = usable.some((p) => p.sessions_total === null);
  const remaining = usable.reduce((n, p) => n + (p.sessions_remaining ?? 0), 0);
  const now = Date.now();
  const upcoming = bookings.filter((b) => Date.parse(b.starts_at) >= now && b.status !== "cancelled").reverse();
  const history = bookings.filter((b) => Date.parse(b.starts_at) < now || b.status === "cancelled").slice(0, 30);
  const pkgName = (id: string) => packages.find((p) => p.id === id)?.name ?? "Package";

  return (
    <div className="space-y-5" data-testid="client-studio-panel">
      <div className="grid grid-cols-3 gap-3 text-center">
        <Stat label="Purchased sessions" value={String(purchased)} />
        <Stat label="Sessions attended" value={String(attended)} />
        <Stat label="Remaining" value={unlimited ? "Unlimited" : String(remaining)} />
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-2">Packages</h3>
        <div className="flex gap-2 mb-3">
          <Select value={pick} onValueChange={setPick}>
            <SelectTrigger className="rounded-xl flex-1" aria-label="Package to add"><SelectValue placeholder={catalog.length ? "Choose a package to add" : "Create packages in Studio → Packages first"} /></SelectTrigger>
            <SelectContent>
              {catalog.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} · {packageSessionsLabel(p)} · {formatMoney(p.price_cents, currency)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button onClick={assign} disabled={!pick || busy} className="rounded-xl"><Plus className="h-4 w-4 mr-1" /> Add</Button>
        </div>
        {packages.length === 0 ? <p className="text-sm text-muted-foreground">No packages yet.</p> : (
          <ul className="space-y-2">
            {packages.map((p) => {
              const expired = !!p.expires_at && Date.parse(p.expires_at) < now;
              const state = p.status === "cancelled" ? "Cancelled" : expired ? "Expired" : p.sessions_total !== null && (p.sessions_remaining ?? 0) <= 0 ? "Used up" : "Active";
              return (
                <li key={p.id} className="rounded-xl border border-border p-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{p.name} <span className={`ml-1 text-xs px-1.5 py-0.5 rounded-md ${state === "Active" ? "bg-success/15 text-success" : "bg-secondary text-muted-foreground"}`}>{state}</span></p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {p.sessions_total === null ? "Unlimited sessions" : `${p.sessions_remaining ?? 0} of ${p.sessions_total} sessions left`} · Bought {format(new Date(p.purchased_at), "MMM d, yyyy")}
                        {p.expires_at ? ` · Expires ${format(new Date(p.expires_at), "MMM d, yyyy")}` : " · No expiry"}
                      </p>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      {p.sessions_total !== null && p.status === "active" && (
                        <Button size="sm" variant="outline" className="rounded-lg h-8" onClick={() => { setAdjusting(adjusting === p.id ? null : p.id); setNote(""); setDelta("1"); }}>Adjust</Button>
                      )}
                      <Button size="sm" variant="ghost" className="rounded-lg h-8" onClick={() => cancelPackage(p)}>{p.status === "active" ? "Cancel" : "Restore"}</Button>
                    </div>
                  </div>
                  {adjusting === p.id && (
                    <div className="mt-3 grid grid-cols-[5rem_minmax(0,1fr)_auto] gap-2">
                      <Input type="number" aria-label="Sessions to add or remove" value={delta} onChange={(e) => setDelta(e.target.value)} className="rounded-lg" />
                      <Input placeholder="Reason (required), e.g. goodwill session" aria-label="Reason" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className="rounded-lg" />
                      <Button size="sm" disabled={busy} onClick={() => adjust(p.id)} className="rounded-lg h-9">Save</Button>
                      <p className="col-span-3 text-xs text-muted-foreground">Use a negative number to remove sessions. Every adjustment is recorded in the session history.</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-2">Upcoming classes</h3>
        {upcoming.length === 0 ? <p className="text-sm text-muted-foreground">No upcoming classes.</p> : (
          <ul className="space-y-1.5 text-sm">
            {upcoming.map((b) => (
              <li key={b.id} className="flex justify-between gap-3"><span className="truncate">{classNames[b.class_session_id ?? ""] ?? "Class"}{b.staff_name ? ` · ${b.staff_name}` : ""}</span><span className="text-muted-foreground shrink-0">{format(new Date(b.starts_at), "EEE, MMM d · h:mm a")}</span></li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-2">Attendance history</h3>
        {history.length === 0 ? <p className="text-sm text-muted-foreground">No past classes.</p> : (
          <ul className="space-y-1.5 text-sm">
            {history.map((b) => {
              const a = b.status === "cancelled" ? "Cancelled" : b.attendance === "attended" ? "Attended" : b.attendance === "absent" ? "No-show" : "Not marked";
              return (
                <li key={b.id} className="flex justify-between gap-3">
                  <span className="truncate">{classNames[b.class_session_id ?? ""] ?? "Class"} <span className="text-muted-foreground">· {format(new Date(b.starts_at), "MMM d, yyyy")}</span></span>
                  <span className={`shrink-0 text-xs px-1.5 py-0.5 rounded-md ${a === "Attended" ? "bg-success/15 text-success" : a === "No-show" ? "bg-warning/15 text-warning" : "bg-secondary text-muted-foreground"}`}>{a}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div>
        <button className="text-sm font-semibold hover:underline" onClick={() => setShowLedger((v) => !v)}>{showLedger ? "Hide" : "Show"} session history ({ledger.length})</button>
        {showLedger && (
          <ul className="mt-2 space-y-1.5 text-xs">
            {ledger.map((l) => (
              <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                <span className="truncate">{REASON[l.reason]} · {pkgName(l.customer_package_id)}{l.note && l.reason === "manual" ? ` — ${l.note}` : ""}{l.reversed_at ? " (reversed)" : ""}</span>
                <span className="text-muted-foreground shrink-0">{l.delta > 0 ? `+${l.delta}` : l.delta} · {format(new Date(l.created_at), "MMM d, h:mm a")}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-secondary/60 p-3"><p className="text-lg font-semibold">{value}</p><p className="text-xs text-muted-foreground">{label}</p></div>;
}
