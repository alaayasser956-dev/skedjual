import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Ban, Check, Loader2, MoreHorizontal, Pencil, Search, UserPlus } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { callServer } from "@/lib/call-server";
import { studioCancelClass } from "@/lib/studio.functions";
import { sendBookingCancellation, sendBookingConfirmation } from "@/lib/booking-emails.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SellPackageDialog } from "@/components/studio/SellPackageDialog";
import { fetchRoster, sessionsLeftLabel, studioErrorMessage, type Attendance, type ClassSession, type RosterEntry } from "@/lib/studio";

interface ClientHit { id: string; name: string; email: string | null; phone: string | null; client_code: string | null }

const realEmail = (email: string | null) => (email && !email.endsWith("@skedjual.local") ? email : null);

/** Who is in one class: attendance, adding and removing people, and what they have left. */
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
  const { instructor, profile } = useAuth();
  const isStaff = !instructor;
  const packagesOn = profile?.features?.studio_packages_enabled !== false;
  const [rows, setRows] = useState<RosterEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [selling, setSelling] = useState<{ id: string; name: string } | null>(null);

  const sessionId = session?.id;
  const load = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    try {
      setRows(await fetchRoster(sessionId));
      setFailed(false);
    } catch { setFailed(true); }
    setLoading(false);
  }, [sessionId]);

  useEffect(() => { setRows([]); setAdding(false); setConfirmCancel(false); void load(); }, [load]);

  if (!session) return null;
  const live = rows.filter((r) => r.status !== "cancelled");
  const gone = rows.filter((r) => r.status === "cancelled");
  const attended = live.filter((r) => r.attendance === "attended").length;
  const unmarked = live.filter((r) => (r.attendance ?? "booked") === "booked").length;
  const start = new Date(session.starts_at);
  // Attendance opens half an hour before the class, for people who come early.
  const canMark = session.status === "scheduled" && start.getTime() - 30 * 60_000 <= Date.now();

  const refresh = async () => { await load(); onChanged(); };

  const mark = async (r: RosterEntry, status: Attendance) => {
    setBusy(r.id);
    const { error } = await supabase.rpc("studio_set_attendance", { p_booking_id: r.id, p_status: status });
    if (error) { setBusy(null); return void toast.error(studioErrorMessage(error)); }
    if (status === "cancelled") {
      toast.success(`${r.customer_name} is out of this class`);
      sendBookingCancellation({ data: { bookingId: r.id } }).catch(() => { /* the booking is cancelled either way */ });
    }
    await refresh();
    setBusy(null);
  };

  const markAll = async () => {
    setBusy("all");
    const { error } = await supabase.rpc("studio_mark_all_attended", { p_session_id: session.id });
    if (error) toast.error(studioErrorMessage(error));
    else toast.success("Everyone is marked as here");
    await refresh();
    setBusy(null);
  };

  const setPaid = async (r: RosterEntry, paid: boolean) => {
    const { error } = await supabase.from("bookings").update({ drop_in_paid: paid }).eq("id", r.id);
    if (error) return void toast.error(error.message);
    setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, drop_in_paid: paid } : x)));
    onChanged();
  };

  const cancelClass = async () => {
    setBusy("class");
    try {
      const { emailed } = await callServer(studioCancelClass({ data: { sessionId: session.id } }));
      toast.success(emailed ? `Class cancelled. We emailed ${emailed} ${emailed === 1 ? "person" : "people"}.` : "Class cancelled");
      onClose();
      onChanged();
    } catch (err) {
      toast.error(studioErrorMessage(err as Error));
    }
    setBusy(null);
  };

  const row = (r: RosterEntry) => {
    const att = (r.attendance ?? "booked") as Attendance;
    const contact = [r.customer_phone, realEmail(r.customer_email)].filter(Boolean).join(" · ");
    const needsPackage = packagesOn && !r.used_package && (r.sessions_left === null || r.sessions_left === 0);
    return (
      <li key={r.id} className="flex items-center gap-2 py-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{r.customer_name}</p>
          <p className="text-xs text-muted-foreground">
            {[packagesOn && sessionsLeftLabel(r.sessions_left), r.visits === 0 ? "First time" : `${r.visits} visit${r.visits === 1 ? "" : "s"} before`, r.drop_in_paid && "Paid for this class"].filter(Boolean).join(" · ")}
          </p>
          {contact && <p className="truncate text-xs text-muted-foreground">{contact}</p>}
        </div>
        {busy === r.id ? <Loader2 className="mx-3 h-4 w-4 animate-spin" /> : (
          <>
            {canMark && (
              <div className="flex shrink-0 gap-1">
                <Button size="sm" variant={att === "attended" ? "default" : "outline"} aria-pressed={att === "attended"} aria-label={`${r.customer_name} is here`}
                  className="h-9 rounded-lg px-3" onClick={() => void mark(r, att === "attended" ? "booked" : "attended")}><Check className="mr-1 h-4 w-4" /> Here</Button>
                <Button size="sm" variant={att === "absent" ? "default" : "outline"} aria-pressed={att === "absent"} aria-label={`${r.customer_name} didn't come`}
                  className="h-9 rounded-lg px-3" onClick={() => void mark(r, att === "absent" ? "booked" : "absent")}>Didn't come</Button>
              </div>
            )}
            {isStaff && session.status === "scheduled" && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-9 w-9 shrink-0 rounded-lg" aria-label={`More actions for ${r.customer_name}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {packagesOn && r.client_id && <DropdownMenuItem onSelect={() => setSelling({ id: r.client_id!, name: r.customer_name })}>Sell a package</DropdownMenuItem>}
                  {(needsPackage || !packagesOn || r.drop_in_paid) && <DropdownMenuItem onSelect={() => void setPaid(r, !r.drop_in_paid)}>{r.drop_in_paid ? "Not paid for this class" : "Paid for this class"}</DropdownMenuItem>}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void mark(r, "cancelled")} className="text-destructive focus:text-destructive">Take out of this class</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        )}
      </li>
    );
  };

  return (
    <>
      <Dialog open onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="glass-strong max-h-[92dvh] max-w-xl overflow-y-auto">
          <DialogHeader className="text-left">
            <DialogTitle className="pr-6">{session.name}</DialogTitle>
            <DialogDescription>
              {[format(start, "EEEE, MMM d · h:mm a"), `${session.duration_minutes} min`, !instructor && instructorName, roomName].filter(Boolean).join(" · ")}
            </DialogDescription>
          </DialogHeader>

          {session.status === "cancelled" && <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">This class is cancelled.</p>}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm"><span className="font-semibold">{live.length} of {session.capacity}</span> booked{canMark && live.length > 0 ? `, ${attended} here` : ""}</p>
            {canMark && unmarked > 0 && (
              <Button onClick={() => void markAll()} disabled={busy !== null} className="rounded-xl">
                {busy === "all" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-1 h-4 w-4" />} {unmarked === live.length ? "Everyone is here" : "The rest are here"}
              </Button>
            )}
          </div>

          {loading && rows.length === 0 ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          : failed ? <p className="py-6 text-center text-sm text-muted-foreground">Couldn't load who is in this class. <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => void load()}>Try again</button></p>
          : live.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Nobody is booked into this class yet.</p>
          : <ul className="divide-y divide-border">{live.map(row)}</ul>}

          {isStaff && session.status === "scheduled" && (
            adding
              ? <AddPerson session={session} onDone={() => setAdding(false)} onAdded={refresh} />
              : live.length < session.capacity
                ? <Button variant="outline" className="w-full rounded-xl" onClick={() => setAdding(true)}><UserPlus className="mr-2 h-4 w-4" /> Add a client</Button>
                : <p className="text-center text-sm text-muted-foreground">This class is full.</p>
          )}

          {isStaff && gone.length > 0 && session.status === "scheduled" && (
            <div>
              <p className="text-xs font-medium text-muted-foreground">Cancelled</p>
              <ul>
                {gone.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-1 text-sm text-muted-foreground">
                    <span className="truncate">{r.customer_name}</span>
                    <Button size="sm" variant="ghost" className="rounded-lg" disabled={busy === r.id} onClick={() => void mark(r, "booked")}>Put back</Button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {isStaff && session.status === "scheduled" && (
            <div className="border-t border-border pt-3">
              {confirmCancel ? (
                <div className="space-y-3">
                  <p className="text-sm">Cancel this class?{live.length > 0 ? ` We'll email everyone who is booked (${live.length}).` : ""}</p>
                  <div className="flex gap-2">
                    <Button variant="ghost" className="rounded-xl" onClick={() => setConfirmCancel(false)}>Keep class</Button>
                    <Button variant="destructive" className="rounded-xl" disabled={busy === "class"} onClick={() => void cancelClass()}>{busy === "class" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Cancel class</Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {onEdit && <Button variant="ghost" size="sm" className="rounded-lg" onClick={() => onEdit(session)}><Pencil className="mr-1 h-4 w-4" /> Edit or move class</Button>}
                  <Button variant="ghost" size="sm" className="rounded-lg text-destructive hover:text-destructive" onClick={() => setConfirmCancel(true)}><Ban className="mr-1 h-4 w-4" /> Cancel class</Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
      <SellPackageDialog client={selling} onClose={() => setSelling(null)} onSold={() => void refresh()} />
    </>
  );
}

/** Finds a client for the class, or adds a brand new one in the same step. */
function AddPerson({ session, onDone, onAdded }: { session: ClassSession; onDone: () => void; onAdded: () => Promise<void> }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ClientHit[]>([]);
  const [isNew, setIsNew] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const t = window.setTimeout(async () => {
      const term = q.trim().replace(/[%,()]/g, " ");
      const { data } = await supabase.from("imported_clients").select("id, name, email, phone, client_code").eq("user_id", session.user_id)
        .or(`name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`).order("name").limit(6);
      setHits((data ?? []) as ClientHit[]);
    }, 250);
    return () => window.clearTimeout(t);
  }, [q, session.user_id]);

  const enroll = async (c: { id: string; name: string; email: string | null }) => {
    setBusy(c.id);
    const { data, error } = await supabase.rpc("studio_book_class", { p_session_id: session.id, p_name: c.name, p_email: c.email ?? "", p_client_id: c.id });
    setBusy(null);
    if (error) { toast.error(studioErrorMessage(error)); return false; }
    toast.success(`${c.name} added`);
    const booking = data?.[0];
    if (booking && c.email && Date.parse(session.starts_at) > Date.now()) {
      sendBookingConfirmation({ data: { bookingId: booking.booking_id, confirmationToken: booking.confirmation_token } }).catch(() => { /* they are in the class either way */ });
    }
    setQ("");
    await onAdded();
    return true;
  };

  const addNew = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("new");
    const mail = email.trim().toLowerCase() || null;
    const { data, error } = await supabase.from("imported_clients").insert({ user_id: session.user_id, name: name.trim(), email: mail, phone: phone.trim() || null }).select("id, name, email").single();
    setBusy(null);
    if (error) return void toast.error(error.code === "23505" ? "A client with this email is already on your list. Search for them instead." : error.message);
    if (await enroll(data)) { setIsNew(false); setName(""); setPhone(""); setEmail(""); }
  };

  if (isNew) {
    return (
      <form onSubmit={(e) => void addNew(e)} className="space-y-3 rounded-2xl border border-border p-4">
        <p className="text-sm font-medium">New client</p>
        <Input required autoFocus maxLength={200} aria-label="Name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input type="tel" maxLength={40} aria-label="Phone (optional)" placeholder="Phone (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-xl" />
          <Input type="email" maxLength={320} aria-label="Email (optional)" placeholder="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className="rounded-xl" onClick={() => setIsNew(false)}>Back</Button>
          <Button type="submit" disabled={busy !== null || !name.trim()} className="rounded-xl">{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add to class</Button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-2 rounded-2xl border border-border p-4">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input autoFocus type="search" aria-label="Find a client" placeholder="Name, phone or email" value={q} onChange={(e) => setQ(e.target.value)} className="rounded-xl pl-9" />
      </div>
      {hits.map((c) => (
        <button key={c.id} type="button" disabled={busy !== null} onClick={() => void enroll(c)} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary/70">
          <span className="min-w-0"><span className="block truncate font-medium">{c.name}</span><span className="block truncate text-xs text-muted-foreground">{c.phone || c.email || c.client_code}</span></span>
          {busy === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <span className="shrink-0 text-xs font-medium">Add</span>}
        </button>
      ))}
      <div className="flex justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" className="rounded-lg" onClick={() => {
          const typed = q.trim();
          if (typed.includes("@")) setEmail(typed); else if (/^[+\d\s()-]+$/.test(typed)) setPhone(typed); else setName(typed);
          setIsNew(true);
        }}><UserPlus className="mr-1 h-4 w-4" /> New client</Button>
        <Button type="button" variant="ghost" size="sm" className="rounded-lg" onClick={onDone}>Done</Button>
      </div>
    </div>
  );
}
