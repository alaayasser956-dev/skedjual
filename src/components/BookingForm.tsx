import { useEffect, useMemo, useState, type FormEvent } from "react";
import { addDays, format } from "date-fns";
import { ChevronDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { fetchAllRows } from "@/lib/fetch-all";
import { isDemoDashboard } from "@/lib/demo/demo-mode";
import { useAuth } from "@/lib/auth-context";
import { Chip } from "@/components/Chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";

interface ClientLite { id: string; name: string; email: string | null; phone: string | null; client_code: string | null }
interface StaffLite { id: string; name: string; is_active?: boolean }
export interface BookingFormService {
  id: string;
  name: string;
  duration_minutes: number;
  location_id?: string | null;
  has_duration?: boolean;
  staff_members?: StaffLite[] | null;
}

interface Props {
  services: BookingFormService[];
  locations: { id: string; name: string }[];
  onClose: () => void;
  onCreated: () => void;
}

const digits = (v: string | null) => (v ?? "").replace(/\D/g, "");

/** Add a booking by hand. Mount it fresh for each opening. */
export function BookingForm({ services, locations, onClose, onCreated }: Props) {
  const { user, businessId, allowedLocationIds, ownStaffId } = useAuth();
  const bizId = businessId ?? user?.id ?? "";
  const [clients, setClients] = useState<ClientLite[]>([]);
  const [employees, setEmployees] = useState<StaffLite[]>([]);
  const [client, setClient] = useState<ClientLite | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [serviceId, setServiceId] = useState("");
  // Someone who only sees their own bookings adds them for themselves.
  const [staffId, setStaffId] = useState(ownStaffId ?? "");
  const [locationId, setLocationId] = useState(allowedLocationIds?.[0] ?? "");
  const [date, setDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [time, setTime] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [duration, setDuration] = useState("30");
  const [status, setStatus] = useState<"confirmed" | "pending">("confirmed");
  const [notes, setNotes] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!bizId) return;
    void supabase.from("employees").select("id, name, is_active").eq("user_id", bizId).order("name")
      .then(({ data }) => setEmployees((data ?? []) as StaffLite[]));
    void fetchAllRows((from, to) =>
      supabase.from("imported_clients").select("id, name, email, phone, client_code").eq("user_id", bizId)
        .order("client_seq", { ascending: true }).order("id").range(from, to),
    ).then(({ data }) => setClients(data as ClientLite[]));
  }, [bizId]);

  const matches = useMemo(() => {
    const q = name.trim().toLowerCase();
    if (client || q.length < 2) return [];
    const d = digits(q);
    return clients
      .filter((c) => [c.name, c.email, c.client_code].some((v) => v?.toLowerCase().includes(q)) || (d.length >= 3 && digits(c.phone).includes(d)))
      .slice(0, 5);
  }, [clients, client, name]);

  const service = services.find((s) => s.id === serviceId);
  const serviceStaff = (service?.staff_members ?? []).filter((m) => m.is_active !== false);
  const staffOptions = (serviceStaff.length > 0 && !ownStaffId ? serviceStaff : employees.filter((e) => e.is_active !== false))
    .filter((m) => !ownStaffId || m.id === ownStaffId);
  // A branch account's booking needs a branch, or they could not see it afterwards.
  const askLocation = !!allowedLocationIds && !service?.location_id;
  const pickService = (id: string) => {
    const next = services.find((s) => s.id === id);
    setServiceId(next ? id : "");
    setStaffId(ownStaffId ?? "");
    if (next) setDuration(String(next.duration_minutes));
  };
  // Grouped by location when there is more than one, so same-named services can be told apart.
  const serviceGroups = locations.length > 1
    ? [
        ...locations.map((l) => ({ label: l.name, items: services.filter((s) => s.location_id === l.id) })),
        { label: "Any location", items: services.filter((s) => !locations.some((l) => l.id === s.location_id)) },
      ].filter((g) => g.items.length > 0)
    : [{ label: "", items: services }];

  /**
   * The client record this booking belongs to. With an email the database finds or
   * creates it; without one it is done here, because a blank email cannot identify anyone.
   */
  const findClient = async (): Promise<{ id: string | null; error?: string }> => {
    if (client) return { id: client.id };
    if (email.trim()) return { id: null };
    const d = digits(phone);
    const byPhone = d.length >= 7;
    if (byPhone) {
      // Looks through every client of the business, including ones this account can't open, so nobody is added twice.
      const { data: match, error: matchError } = await supabase.rpc("find_client_by_phone", { p_owner: bizId, p_phone: phone });
      if (matchError) return { id: null, error: matchError.message };
      if (match) return { id: match };
    } else {
      const { data: found, error: findError } = await supabase.from("imported_clients").select("id").eq("user_id", bizId)
        .eq("name_key", name.trim().toLowerCase()).order("created_at").limit(1);
      if (findError) return { id: null, error: findError.message };
      if (found?.[0]) return { id: found[0].id };
    }
    const { data: added, error } = await supabase.from("imported_clients")
      .insert({ user_id: bizId, name: name.trim(), email: null, phone: phone.trim() || null }).select("id").single();
    return error ? { id: null, error: error.message } : { id: added.id };
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || saving) return;
    if (!client && !name.trim()) return toast.error("Add the client's name");
    if (!date || !time) return toast.error("Pick a date and time");
    if (ownStaffId && !staffOptions.some((m) => m.id === ownStaffId)) return toast.error("Your account isn't linked to an employee yet. Ask the business owner to link it.");
    setSaving(true);
    const fail = (message: string) => { setSaving(false); toast.error(message); };
    let imageUrl: string | null = null;
    if (image) {
      const path = `${user.id}/booking-images/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${image.name.split(".").pop() || "jpg"}`;
      const { error } = await supabase.storage.from("business-assets").upload(path, image, { upsert: false });
      if (error) return fail(error.message);
      imageUrl = supabase.storage.from("business-assets").getPublicUrl(path).data.publicUrl;
    }
    const owner = await findClient();
    if (owner.error) return fail(owner.error);
    const staff = staffOptions.find((m) => m.id === staffId);
    const { data: added, error } = await supabase.from("bookings").insert({
      user_id: bizId,
      client_ref: owner.id,
      customer_name: client?.name ?? name.trim(),
      customer_email: (client ? client.email ?? "" : email).trim(),
      customer_phone: (client ? client.phone ?? "" : phone).trim() || null,
      service_id: service?.id ?? null,
      starts_at: new Date(`${date}T${time}`).toISOString(),
      duration_minutes: Math.max(5, Math.min(480, parseInt(duration) || 30)),
      notes: notes.trim() || null,
      status,
      image_url: imageUrl,
      staff_id: staff?.id ?? null,
      staff_name: staff?.name ?? null,
      location_id: service?.location_id ?? (askLocation ? locationId || null : null),
    }).select("id").single();
    if (error) return fail(error.message);
    if (added && !isDemoDashboard()) {
      void import("@/lib/team-booking-events.functions").then(({ sendTeamBookingEvent }) =>
        sendTeamBookingEvent({ data: { bookingId: added.id, kind: "created" } }).catch(() => {}));
    }
    toast.success("Booking added");
    onCreated();
  };

  const dayChips = [0, 1].map((n) => ({ label: n ? "Tomorrow" : "Today", value: format(addDays(new Date(), n), "yyyy-MM-dd") }));

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="glass-strong flex max-h-[92dvh] flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border px-5 py-4 text-left sm:px-6"><DialogTitle>Add booking</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overflow-x-hidden px-5 py-5 sm:px-6">
            {client ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Client</p>
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-border p-3 pl-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{client.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{[client.phone, client.email].filter(Boolean).join(" · ") || client.client_code}</p>
                  </div>
                  <Button type="button" size="sm" variant="ghost" className="rounded-lg" onClick={() => { setClient(null); setName(""); }}>Change</Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="bk-name">Client</Label>
                  <Input id="bk-name" autoFocus required maxLength={200} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} placeholder="Type a name or phone number" className="rounded-xl" />
                  {matches.length > 0 && (
                    <div className="overflow-hidden rounded-2xl border border-border">
                      <p className="px-4 pb-1 pt-2.5 text-xs text-muted-foreground">Your clients</p>
                      {matches.map((c) => (
                        <button key={c.id} type="button" onClick={() => setClient(c)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-secondary">
                          <span className="truncate font-medium">{c.name}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">{c.phone || c.client_code}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input type="tel" aria-label="Phone (optional)" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (optional)" className="rounded-xl" />
                  <Input type="email" aria-label="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (optional)" className="rounded-xl" />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="bk-service">Service</Label>
              <Select value={serviceId || "none"} onValueChange={(v) => { if (v) pickService(v); }}>
                <SelectTrigger id="bk-service" className="rounded-xl"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No service</SelectItem>
                  {serviceGroups.map((g) => (
                    <SelectGroup key={g.label}>
                      {g.label && <SelectLabel>{g.label}</SelectLabel>}
                      {g.items.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}{s.has_duration !== false ? ` · ${s.duration_minutes} min` : ""}</SelectItem>)}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {askLocation && locations.length > 1 && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Location</legend>
                <div className="flex flex-wrap gap-2">
                  {locations.map((l) => <Chip key={l.id} selected={locationId === l.id} onClick={() => setLocationId(l.id)}><span className="truncate">{l.name}</span></Chip>)}
                </div>
              </fieldset>
            )}

            {staffOptions.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">With</legend>
                <div className="flex flex-wrap gap-2">
                  {!ownStaffId && <Chip selected={!staffId} onClick={() => setStaffId("")}>Anyone</Chip>}
                  {staffOptions.map((m) => <Chip key={m.id} selected={staffId === m.id} onClick={() => setStaffId(m.id)}><span className="truncate">{m.name}</span></Chip>)}
                </div>
              </fieldset>
            )}

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">When</legend>
              <div className="flex flex-wrap gap-2">
                {dayChips.map((d) => <Chip key={d.value} selected={date === d.value} onClick={() => setDate(d.value)}>{d.label}</Chip>)}
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <Input type="date" aria-label="Date" required value={date} onChange={(e) => setDate(e.target.value)} className="min-w-0 rounded-xl" />
                <Input type="time" aria-label="Time" required value={time} onChange={(e) => setTime(e.target.value)} className="min-w-0 rounded-xl" />
              </div>
            </fieldset>

            <div>
              <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)} className="flex min-h-10 items-center gap-1.5 text-sm font-medium">
                More options <ChevronDown className={`h-4 w-4 transition-transform ${moreOpen ? "rotate-180" : ""}`} />
              </button>
              {moreOpen && (
                <div className="mt-3 space-y-6">
                  <div className="space-y-2">
                    <Label htmlFor="bk-notes">Notes</Label>
                    <Textarea id="bk-notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-xl" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="bk-dur">Length in minutes</Label>
                    <Input id="bk-dur" type="number" inputMode="numeric" min={5} max={480} required value={duration} onChange={(e) => setDuration(e.target.value)} className="w-28 rounded-xl" />
                  </div>
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Status</legend>
                    <div className="flex gap-2">
                      <Chip selected={status === "confirmed"} onClick={() => setStatus("confirmed")}>Confirmed</Chip>
                      <Chip selected={status === "pending"} onClick={() => setStatus("pending")}>Pending</Chip>
                    </div>
                  </fieldset>
                  <div className="space-y-2">
                    <Label htmlFor="bk-img">Photo</Label>
                    <Input id="bk-img" type="file" accept="image/*" onChange={(e) => setImage(e.target.files?.[0] ?? null)} className="rounded-xl" />
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-border px-5 py-4 sm:px-6">
            <Button type="button" variant="ghost" onClick={onClose} className="rounded-xl">Cancel</Button>
            <Button type="submit" disabled={saving} className="flex-1 rounded-xl sm:flex-none">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add booking</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
