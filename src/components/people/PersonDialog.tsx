import { useState, type FormEvent, type ReactNode } from "react";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { DAY_LABELS, DEFAULT_WORKING_HOURS, type WorkingHours } from "@/lib/availability";
import { callServer } from "@/lib/call-server";
import { demoAware } from "@/lib/demo/demo-mode";
import { demoActions } from "@/lib/demo/mock-supabase";
import { syncEmployeeIntoServices, type Employee } from "@/lib/employees";
import { ROLE_ACCESS, roleOf, TEAM_ROLES, type TeamPermissions, type TeamRole } from "@/lib/team-access";
import { studioInviteInstructor, studioRemoveInstructorLogin } from "@/lib/studio.functions";
import { studioErrorMessage, type PayRate, type PayType } from "@/lib/studio";
import { teamDeleteMember as realDelete, teamInviteMember as realInvite, teamUpdateMember as realUpdate } from "@/lib/team.functions";
import { Chip } from "@/components/Chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { BusinessPerson } from "./PeopleManager";

const teamInviteMember = demoAware(realInvite, demoActions.teamInvite as never);
const teamUpdateMember = demoAware(realUpdate, demoActions.teamUpdate as never);
const teamDeleteMember = demoAware(realDelete, demoActions.teamDelete as never);

const SECTIONS: { key: keyof TeamPermissions; label: string }[] = [
  { key: "overview", label: "Today" },
  { key: "bookings", label: "Bookings" },
  { key: "clients", label: "Clients" },
  { key: "services", label: "Locations & services" },
  { key: "scan", label: "Scan QR" },
];

interface Props {
  person: BusinessPerson | null;
  bizId: string;
  isOwner: boolean;
  locations: { id: string; name: string }[];
  /** What they earn now, in a studio. */
  rate: PayRate | null;
  onClose: () => void;
  onLink: (link: { name: string; url: string; joined: boolean }) => void;
}

/** Add or edit one person. Mount it fresh for each opening. */
export function PersonDialog({ person, bizId, isOwner, locations, rate, onClose, onLink }: Props) {
  const { user, profile, isStudio } = useAuth();
  const payOn = isStudio && profile?.features?.studio_commission_enabled !== false;
  const loginsOn = isStudio && profile?.features?.studio_logins_enabled !== false;
  const login = person?.login ?? null;
  /** They already sign in as an instructor. */
  const instructor = !!person?.employee?.member_id;
  const canBeInstructor = instructor || (loginsOn && !login);
  // Kept here once saved, so trying again after a failed invitation doesn't add the person twice.
  const [employee, setEmployee] = useState<Employee | null>(person?.employee ?? null);
  const [name, setName] = useState(person?.name ?? "");
  const [email, setEmail] = useState(person?.email ?? "");
  const [imageUrl, setImageUrl] = useState<string | null>(employee?.image_url ?? null);
  const [takesBookings, setTakesBookings] = useState(person ? !!employee?.is_active : true);
  const [ownHours, setOwnHours] = useState(!!employee?.has_own_schedule);
  const [hours, setHours] = useState<WorkingHours>(() => structuredClone(employee?.working_hours ?? DEFAULT_WORKING_HOURS));

  const [payType, setPayType] = useState<PayType>(rate?.pay_type ?? "none");
  const [payValue, setPayValue] = useState(rate && rate.pay_type !== "none" ? String(rate.pay_value) : "");

  const [signsIn, setSignsIn] = useState(!!login || instructor);
  const [role, setRole] = useState<TeamRole>(login ? roleOf(login) : "front_desk");
  // An instructor login sees only their own classes, clients and earnings.
  const [asInstructor, setAsInstructor] = useState(canBeInstructor);
  const [sections, setSections] = useState<TeamPermissions>(login?.access === "custom" ? login.permissions ?? {} : ROLE_ACCESS.front_desk.permissions);
  const [ownOnly, setOwnOnly] = useState(!!login?.own_bookings_only);
  const [locationIds, setLocationIds] = useState<string[]>(login?.location_ids ?? []);
  const [bookingEmails, setBookingEmails] = useState(login?.booking_emails_enabled === true);
  const [saving, setSaving] = useState(false);

  const pickRole = (next: TeamRole) => {
    setAsInstructor(false);
    // Custom starts from the role it was changed from, so only the difference needs setting.
    if (next === "custom" && role !== "custom") {
      setSections(role === "manager" ? { overview: true, bookings: true, clients: true, services: true, scan: true } : ROLE_ACCESS[role].permissions);
      setOwnOnly(role === "staff");
    }
    setRole(next);
  };

  const upload = async (file: File) => {
    if (!user) return;
    if (file.size > 2 * 1024 * 1024) return toast.error("Image must be under 2MB");
    const path = `${user.id}/staff/${Date.now()}.${file.name.split(".").pop() ?? "png"}`;
    const { error } = await supabase.storage.from("business-assets").upload(path, file, { upsert: true });
    if (error) return toast.error(error.message);
    setImageUrl(supabase.storage.from("business-assets").getPublicUrl(path).data.publicUrl);
  };

  const access = role === "custom" ? { access: "custom" as const, permissions: sections, own_bookings_only: ownOnly } : ROLE_ACCESS[role];
  const keepsEmployee = takesBookings || !!employee;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!name.trim()) return toast.error("Add a name");
    if (!keepsEmployee && !signsIn) return toast.error(isStudio ? "Turn on teaching, sign-in, or both" : "Turn on bookings, sign-in, or both");
    if (signsIn && asInstructor && !takesBookings && !instructor) return toast.error("An instructor needs to teach classes");
    if (payOn && keepsEmployee && payType !== "none" && !(Number(payValue) > 0 && (payType === "fixed" || Number(payValue) <= 100))) return toast.error(payType === "percent" ? "Enter a percentage from 1 to 100" : "Enter what they earn per class");
    if (signsIn && !email.trim()) return toast.error("Add an email so they can sign in");
    if (signsIn && !asInstructor && access.own_bookings_only && !keepsEmployee) return toast.error("To see their own bookings they need to take bookings");
    if (signsIn && !asInstructor && role === "custom" && !SECTIONS.some((s) => sections[s.key])) return toast.error("Pick at least one page they can open");
    setSaving(true);
    try {
      let saved = employee;
      if (keepsEmployee) {
        const row = {
          user_id: bizId, name: name.trim(), email: email.trim() || null, image_url: imageUrl, is_active: takesBookings,
          has_own_schedule: ownHours, working_hours: ownHours ? JSON.parse(JSON.stringify(hours)) : null,
        };
        const { data, error } = employee
          ? await supabase.from("employees").update(row).eq("id", employee.id).select().single()
          : await supabase.from("employees").insert(row).select().single();
        if (error) throw new Error(error.message);
        saved = data as unknown as Employee;
        if (employee) await syncEmployeeIntoServices(bizId, saved);
        setEmployee(saved);
        const value = payType === "none" ? 0 : Number(payValue);
        if (payOn && (payType !== (rate?.pay_type ?? "none") || value !== (rate?.pay_value ?? 0))) {
          const { error: payError } = await supabase.rpc("studio_set_pay_rate", { p_employee_id: saved.id, p_type: payType, p_value: value });
          if (payError) throw new Error(studioErrorMessage(payError));
        }
      }

      if (isOwner && instructor) {
        if (!signsIn && saved) await callServer(studioRemoveInstructorLogin({ data: { employeeId: saved.id } }));
      } else if (isOwner && signsIn && asInstructor && saved) {
        const res = await callServer(studioInviteInstructor({ data: { employeeId: saved.id, email: email.trim() } }));
        if (res.sent) toast.success(`Invitation sent to ${email.trim()}`);
        else {
          toast.error(`${name.trim()} was added, but we couldn't email ${email.trim()}. Send them the link yourself.`);
          onLink({ name: name.trim(), url: res.link, joined: false });
        }
        return onClose();
      } else if (isOwner) {
        const input = {
          fullName: name.trim(), access: access.access, permissions: access.permissions, ownBookingsOnly: access.own_bookings_only,
          locationIds: access.access === "custom" ? locationIds : [], employeeId: saved?.id ?? null, bookingEmailsEnabled: bookingEmails,
        };
        if (login && !signsIn) await callServer(teamDeleteMember({ data: { memberId: login.member_id } }));
        else if (login) await callServer(teamUpdateMember({ data: { memberId: login.member_id, ...input } }));
        else if (signsIn) {
          const res = await callServer(teamInviteMember({ data: { email: email.trim(), ...input } }));
          if (res.sent) toast.success(`Invitation sent to ${email.trim()}`);
          else {
            toast.error(`${name.trim()} was added, but we couldn't email ${email.trim()}. Send them the link yourself.`);
            onLink({ name: name.trim(), url: res.link, joined: false });
          }
          return onClose();
        }
      }
      toast.success(person ? "Changes saved" : `${name.trim()} added`);
      onClose();
    } catch (err) {
      setSaving(false);
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="glass-strong flex max-h-[92dvh] flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border px-5 py-4 text-left sm:px-6"><DialogTitle>{person ? person.name : "Add person"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overflow-x-hidden px-5 py-5 sm:px-6">
            <div className="flex items-end gap-4">
              <label className="shrink-0 cursor-pointer rounded-full focus-within:ring-2 focus-within:ring-ring">
                {imageUrl
                  ? <img src={imageUrl} alt="" className="h-16 w-16 rounded-full object-cover" />
                  : <span className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary"><Upload className="h-4 w-4 text-muted-foreground" /></span>}
                <input type="file" accept="image/*" aria-label="Photo" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
              </label>
              <div className="min-w-0 flex-1 space-y-2">
                <Label htmlFor="p-name">Name</Label>
                <Input id="p-name" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="p-email">Email{signsIn ? "" : " (optional)"}</Label>
              <Input id="p-email" type="email" required={signsIn} disabled={!!login || instructor} value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" />
              <p className="text-xs text-muted-foreground">
                {login || instructor ? "They sign in with this email, so it can't be changed here." : isStudio ? "We email them when a client books their class." : "We email them when a client books with them."}
              </p>
            </div>

            <SwitchCard id="p-books" title={isStudio ? "Teaches classes" : "Takes bookings"} text={isStudio ? "You can give them classes." : "Clients can book with them."} checked={takesBookings} onChange={setTakesBookings}
              bare={isStudio && !payOn}>
              {payOn && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label>Pay</Label>
                      <Select value={payType} onValueChange={(v) => setPayType(v as PayType)}>
                        <SelectTrigger className="rounded-xl" aria-label="Pay"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Not set</SelectItem>
                          <SelectItem value="fixed">Per class</SelectItem>
                          <SelectItem value="percent">Percentage</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {payType !== "none" && (
                      <div className="space-y-2">
                        <Label htmlFor="p-pay">{payType === "percent" ? "Percent" : `Amount (${profile?.currency ?? "USD"})`}</Label>
                        <Input id="p-pay" type="number" min={0} max={payType === "percent" ? 100 : undefined} step="0.01" value={payValue} onChange={(e) => setPayValue(e.target.value)} className="rounded-xl" />
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{rate ? "A new rate counts from today. Earlier classes keep the old one." : payType === "percent" ? "Of what each person in the class paid for their visit." : "Counts when at least one person came and paid or used a session."}</p>
                </div>
              )}
              {!isStudio && <><div className="flex items-center justify-between gap-4">
                <Label htmlFor="p-hours" className="font-normal">Has their own working hours</Label>
                <Switch id="p-hours" checked={ownHours} onCheckedChange={setOwnHours} />
              </div>
              {ownHours && (
                <div className="space-y-2">
                  {DAY_LABELS.map(({ key, label }) => {
                    const d = hours[key] ?? DEFAULT_WORKING_HOURS[key];
                    const set = (patch: Partial<typeof d>) => setHours((h) => ({ ...h, [key]: { ...d, ...patch } }));
                    return (
                      <div key={key} className="flex min-h-9 items-center gap-2 text-sm">
                        <Switch aria-label={label} checked={d.enabled} onCheckedChange={(v) => set({ enabled: v })} />
                        <span className="w-10 shrink-0 sm:w-20">{label.slice(0, 3)}<span className="hidden sm:inline">{label.slice(3)}</span></span>
                        {d.enabled ? (
                          <>
                            <Input type="time" aria-label={`${label} from`} value={d.open} onChange={(e) => set({ open: e.target.value })} className="h-9 min-w-0 flex-1 rounded-lg text-xs" />
                            <Input type="time" aria-label={`${label} until`} value={d.close} onChange={(e) => set({ close: e.target.value })} className="h-9 min-w-0 flex-1 rounded-lg text-xs" />
                          </>
                        ) : <span className="text-muted-foreground">Off</span>}
                      </div>
                    );
                  })}
                </div>
              )}</>}
            </SwitchCard>

            {!isOwner ? (
              <p className="rounded-2xl border border-border p-4 text-sm text-muted-foreground">Only the business owner can choose who signs in.</p>
            ) : (
              <SwitchCard id="p-signin" title="Can sign in"
                text={login || instructor ? (signsIn ? ((login ?? person?.employee)?.invite_pending ? "Invited, hasn't joined yet." : "Has their own login.") : "Their login is deleted when you save.") : "We email them a link to choose a password."}
                checked={signsIn} onChange={setSignsIn}>
                <fieldset className="space-y-2">
                  <legend className="mb-2 text-sm font-medium">Role</legend>
                  {canBeInstructor && <RoleOption checked={asInstructor} onPick={() => setAsInstructor(true)} label="Instructor" description="Only their own classes, clients and earnings." />}
                  {!instructor && TEAM_ROLES.map((r) => (
                    <RoleOption key={r.id} checked={!asInstructor && role === r.id} onPick={() => pickRole(r.id)} label={r.label} description={r.description} />
                  ))}
                </fieldset>

                {!asInstructor && role === "custom" && (
                  <div className="space-y-1">
                    {SECTIONS.map((s) => (
                      <Toggle key={s.key} id={`p-s-${s.key}`} label={s.label} checked={!!sections[s.key]} onChange={(v) => setSections((p) => ({ ...p, [s.key]: v }))} />
                    ))}
                    <Toggle id="p-own" label="Only their own bookings" checked={ownOnly} onChange={setOwnOnly} />
                  </div>
                )}

                {!asInstructor && role !== "manager" && locations.length > 1 && (
                  <fieldset className="space-y-2">
                    <legend className="mb-2 text-sm font-medium">Locations</legend>
                    <div className="flex flex-wrap gap-2">
                      <Chip selected={locationIds.length === 0} onClick={() => setLocationIds([])}>All</Chip>
                      {locations.map((l) => (
                        <Chip key={l.id} selected={locationIds.includes(l.id)} onClick={() => setLocationIds((ids) => (ids.includes(l.id) ? ids.filter((x) => x !== l.id) : [...ids, l.id]))}><span className="truncate">{l.name}</span></Chip>
                      ))}
                    </div>
                    {locationIds.length > 0 && <p className="text-xs text-muted-foreground">Bookings that have no location stay hidden from them.</p>}
                  </fieldset>
                )}

                {!asInstructor && !access.own_bookings_only && (access.access === "full" || access.permissions.bookings) && (
                  <Toggle id="p-emails" label="Email them about every booking" checked={bookingEmails} onChange={setBookingEmails} />
                )}
              </SwitchCard>
            )}
          </div>
          <div className="flex justify-end gap-2 border-t border-border px-5 py-4 sm:px-6">
            <Button type="button" variant="ghost" disabled={saving} onClick={onClose} className="rounded-xl">Cancel</Button>
            <Button type="submit" disabled={saving} className="flex-1 rounded-xl sm:flex-none">
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {person ? (signsIn && !login && !instructor ? "Save and invite" : "Save") : signsIn ? "Add and invite" : "Add person"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RoleOption({ checked, onPick, label, description }: { checked: boolean; onPick: () => void; label: string; description: string }) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${checked ? "border-primary bg-secondary/60" : "border-border hover:bg-secondary/40"}`}>
      <input type="radio" name="p-role" checked={checked} onChange={onPick} className="mt-0.5 h-4 w-4 shrink-0 accent-foreground" />
      <span className="min-w-0"><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-muted-foreground">{description}</span></span>
    </label>
  );
}

function Toggle({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-4">
      <Label htmlFor={id} className="font-normal">{label}</Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function SwitchCard({ id, title, text, checked, onChange, children, bare = false }: { id: string; title: string; text: string; checked: boolean; onChange: (v: boolean) => void; children: ReactNode; bare?: boolean }) {
  return (
    <div className="rounded-2xl border border-border p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <Label htmlFor={id} className="text-sm font-medium">{title}</Label>
          <p className="mt-1 text-xs text-muted-foreground">{text}</p>
        </div>
        <Switch id={id} checked={checked} onCheckedChange={onChange} />
      </div>
      {checked && !bare && <div className="mt-4 space-y-4 border-t border-border pt-4">{children}</div>}
    </div>
  );
}
