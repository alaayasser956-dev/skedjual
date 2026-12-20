import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Pencil, Search, UserPlus, X, Ban } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { studioErrorMessage, type Attendance, type ClassSession, type CustomerPackage, isPackageUsable } from "@/lib/studio";

interface Participant {
  id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  status: string;
  attendance: Attendance | null;
  client_ref: string | null;
  customer_package_id: string | null;
  drop_in_paid: boolean;
}

interface ClientHit { id: string; name: string; email: string | null; phone: string | null; client_code: string | null }

const PILL: Record<Attendance, string> = {
  booked: "bg-secondary text-foreground",
  attended: "bg-success/15 text-success",
  absent: "bg-warning/15 text-warning",
  cancelled: "bg-destructive/15 text-destructive",
};

export function ClassRoster({
  session, instructorName, roomName, onClose, onChanged, onEdit,
}: {
  session: ClassSession | null;
  instructorName?: string | undefined;
  roomName?: string | undefined;
  onClose: () => void;
  onChanged: () => void;
  onEdit?: ((s: ClassSession) => void) | undefined;
}) {
  const { instructor } = useAuth();
  const isStaff = !instructor;
  const [rows, setRows] = useState<Participant[]>([]);
  const [balances, setBalances] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ClientHit[]>([]);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    const { data } = await supabase
      .from("bookings")
      .select("id, customer_name, customer_email, customer_phone, status, attendance, client_ref, customer_package_id, drop_in_paid")
      .eq("class_session_id", session.id)
      .order("created_at");
    const list = (data ?? []) as unknown as Participant[];
    setRows(list);
    if (isStaff) {
      const ids = [...new Set(list.map((r) => r.client_ref).filter((v): v is string => !!v))];
      if (ids.length) {
        const { data: pk } = await supabase
          .from("customer_packages")
          .select("id, client_id, package_id, name, sessions_total, sessions_remaining, price_cents, purchased_at, expires_at, status")
          .in("client_id", ids)
          .eq("status", "active");
        const map: Record<string, string> = {};
        const at = new Date(session.starts_at);
        for (const id of ids) {
          const usable = ((pk ?? []) as unknown as CustomerPackage[]).filter((p) => p.client_id === id && isPackageUsable(p, at));
          if (usable.some((p) => p.sessions_total === null)) map[id] = "Unlimited";
          else if (usable.length) map[id] = `${usable.reduce((n, p) => n + (p.sessions_remaining ?? 0), 0)} left`;
          else map[id] = "No package";
        }
        setBalances(map);
      } else setBalances({});
    }
    setLoading(false);
  }, [session, isStaff]);

  useEffect(() => { setRows([]); setAdding(false); setQ(""); setConfirmCancel(false); void load(); }, [load]);

  useEffect(() => {
    if (!adding || !session || q.trim().length < 2) { setHits([]); return; }
    const t = window.setTimeout(async () => {
      const term = q.trim().replace(/[%,()]/g, " ");
      const { data } = await supabase
        .from("imported_clients")
        .select("id, name, email, phone, client_code")
        .eq("user_id", session.user_id)
        .or(`name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`)
        .order("name")
        .limit(8);
      setHits((data ?? []) as ClientHit[]);
    }, 250);
    return () => window.clearTimeout(t);
  }, [q, adding, session]);

  if (!session) return null;
  const live = rows.filter((r) => r.status !== "cancelled");
  const attended = rows.filter((r) => r.attendance === "attended").length;

  const mark = async (r: Participant, status: Attendance) => {
    setBusy(r.id);
    const { error } = await supabase.rpc("studio_set_attendance", { p_booking_id: r.id, p_status: status });
    setBusy(null);
    if (error) return toast.error(studioErrorMessage(error));
    await load();
    onChanged();
  };

  const enroll = async (c: ClientHit) => {
    setBusy(c.id);
    const { error } = await supabase.rpc("studio_book_class", {
      p_session_id: session.id, p_name: c.name, p_email: c.email ?? "", p_client_id: c.id,
    });
    setBusy(null);
    if (error) return toast.error(studioErrorMessage(error));
    toast.success(`${c.name} added`);
    setQ(""); setHits([]);
    await load();
    onChanged();
  };

  const setPaid = async (r: Participant, v: boolean) => {
    const { error } = await supabase.from("bookings").update({ drop_in_paid: v }).eq("id", r.id);
    if (error) return toast.error(error.message);
    setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, drop_in_paid: v } : x)));
  };

  const cancelClass = async () => {
    setBusy("class");
    const { error } = await supabase.rpc("studio_cancel_session", { p_session_id: session.id });
    setBusy(null);
    if (error) return toast.error(studioErrorMessage(error));
    toast.success("Class cancelled");
    onChanged();
    onClose();
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="glass-strong max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 flex-wrap">
            {session.name}
            {session.status === "cancelled" && <span className="text-xs px-2 py-0.5 rounded-md bg-destructive/15 text-destructive">Cancelled</span>}
            <span className="text-xs px-2 py-0.5 rounded-md bg-secondary capitalize font-normal">{session.kind}</span>
          </DialogTitle>
          <DialogDescription>
            {format(new Date(session.starts_at), "EEEE, MMM d · h:mm a")} · {session.duration_minutes} min
            {instructorName ? ` · ${instructorName}` : ""}{roomName ? ` · ${roomName}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-3 text-center">
          <Stat label="Booked" value={`${live.length}/${session.capacity}`} />
          <Stat label="Spots left" value={String(Math.max(0, session.capacity - live.length))} />
          <Stat label="Attended" value={String(attended)} />
        </div>

        {isStaff && session.status === "scheduled" && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setAdding((v) => !v)}>
              <UserPlus className="h-4 w-4 mr-1" /> Add customer
            </Button>
            {onEdit && (
              <Button size="sm" variant="outline" className="rounded-lg" onClick={() => onEdit(session)}>
                <Pencil className="h-4 w-4 mr-1" /> Edit class
              </Button>
            )}
            {confirmCancel ? (
              <>
                <Button size="sm" variant="destructive" className="rounded-lg" disabled={busy === "class"} onClick={cancelClass}>
                  {busy === "class" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Yes, cancel class and all bookings"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmCancel(false)}>Keep</Button>
              </>
            ) : (
              <Button size="sm" variant="outline" className="rounded-lg text-destructive hover:text-destructive" onClick={() => setConfirmCancel(true)}>
                <Ban className="h-4 w-4 mr-1" /> Cancel class
              </Button>
            )}
          </div>
        )}

        {adding && (
          <div className="rounded-xl border border-border p-3 space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input autoFocus placeholder="Search clients by name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9 rounded-xl" />
            </div>
            {hits.map((c) => (
              <button key={c.id} disabled={busy === c.id} onClick={() => enroll(c)} className="w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary/70">
                <span className="min-w-0"><span className="font-medium">{c.name}</span> <span className="text-muted-foreground">{c.client_code ?? ""}</span><br /><span className="text-xs text-muted-foreground truncate">{c.email || c.phone || ""}</span></span>
                {busy === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4 shrink-0" />}
              </button>
            ))}
            {q.trim().length >= 2 && hits.length === 0 && <p className="text-xs text-muted-foreground px-1">No matching clients. Add them in Clients first.</p>}
          </div>
        )}

        {loading && rows.length === 0 ? (
          <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">Nobody is booked into this class yet.</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => {
              const att: Attendance = r.status === "cancelled" ? "cancelled" : (r.attendance ?? "booked");
              return (
                <li key={r.id} className="rounded-xl border border-border p-3">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-start">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{r.customer_name}</p>
                      <p className="text-xs text-muted-foreground truncate">{[r.customer_phone, r.customer_email.endsWith("@skedjual.local") ? null : r.customer_email].filter(Boolean).join(" · ")}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className={`text-xs px-2 py-0.5 rounded-md capitalize ${PILL[att]}`}>{att === "absent" ? "No-show" : att}</span>
                        {isStaff && r.client_ref && balances[r.client_ref] && (
                          <span className={`text-xs px-2 py-0.5 rounded-md ${balances[r.client_ref] === "No package" ? "bg-warning/15 text-warning" : "bg-secondary"}`}>{balances[r.client_ref]}</span>
                        )}
                        {isStaff && att === "attended" && !r.customer_package_id && (
                          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Switch checked={r.drop_in_paid} onCheckedChange={(v) => setPaid(r, v)} /> Paid drop-in
                          </label>
                        )}
                      </div>
                    </div>
                    {session.status === "scheduled" && (
                      <div className="flex gap-1 shrink-0">
                        {busy === r.id ? <Loader2 className="h-4 w-4 animate-spin m-2" /> : (
                          <>
                            <Button size="sm" variant={att === "attended" ? "default" : "outline"} className="rounded-lg h-8 px-2" title="Attended" aria-label={`Mark ${r.customer_name} attended`} onClick={() => mark(r, att === "attended" ? "booked" : "attended")}>
                              <Check className="h-4 w-4" />
                            </Button>
                            <Button size="sm" variant={att === "absent" ? "default" : "outline"} className="rounded-lg h-8 px-2 text-xs" aria-label={`Mark ${r.customer_name} no-show`} onClick={() => mark(r, att === "absent" ? "booked" : "absent")}>
                              No-show
                            </Button>
                            <Button size="sm" variant={att === "cancelled" ? "default" : "outline"} className="rounded-lg h-8 px-2" title={att === "cancelled" ? "Restore booking" : "Cancel booking"} aria-label={`${att === "cancelled" ? "Restore" : "Cancel"} ${r.customer_name}`} onClick={() => mark(r, att === "cancelled" ? "booked" : "cancelled")}>
                              <X className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-secondary/60 p-3">
      <p className="text-lg font-semibold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
