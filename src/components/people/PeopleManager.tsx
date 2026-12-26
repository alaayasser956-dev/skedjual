import { useEffect, useState } from "react";
import { Copy, KeyRound, Loader2, Mail, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth, type TeamMembership } from "@/lib/auth-context";
import { callServer } from "@/lib/call-server";
import { demoAware } from "@/lib/demo/demo-mode";
import { demoActions } from "@/lib/demo/mock-supabase";
import { fetchEmployees, removeEmployeeFromServices, type Employee } from "@/lib/employees";
import { mergePeople, roleOf, TEAM_ROLES, type Person } from "@/lib/team-access";
import { studioRemoveInstructorLogin, studioSendInstructorLink } from "@/lib/studio.functions";
import { currentRate, fetchPayRates, type PayRate } from "@/lib/studio";
import { rateLabel } from "@/components/studio/pay";
import { teamDeleteMember as realDelete, teamSendLink as realSendLink } from "@/lib/team.functions";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PersonDialog } from "./PersonDialog";
import { InviteLinkDialog } from "./InviteLinkDialog";
import { bizDate } from "@/lib/business-clock";

const teamDeleteMember = demoAware(realDelete, demoActions.teamDelete as never);
const teamSendLink = demoAware(realSendLink, demoActions.teamSendLink as never);

export type BusinessPerson = Person<Employee, TeamMembership>;

/** Everyone in the business: who clients book with, who signs in, or both. */
export function PeopleManager({ onChanged }: { onChanged?: () => void } = {}) {
  const { user, profile, businessId, membership, isStudio } = useAuth();
  const payOn = isStudio && profile?.features?.studio_commission_enabled !== false;
  const loginsOn = isStudio && profile?.features?.studio_logins_enabled !== false;
  const [rates, setRates] = useState<PayRate[]>([]);
  const bizId = businessId ?? user?.id ?? "";
  // Only the owner manages sign-ins; a manager edits who takes bookings.
  const isOwner = !membership;
  const [people, setPeople] = useState<BusinessPerson[]>([]);
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<{ person: BusinessPerson | null } | null>(null);
  const [removing, setRemoving] = useState<BusinessPerson | null>(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ name: string; url: string; joined: boolean } | null>(null);

  const load = async () => {
    if (!bizId) return;
    const [employees, { data: logins, error }, { data: locs }] = await Promise.all([
      fetchEmployees(bizId),
      isOwner
        ? supabase.from("team_members").select("id, owner_id, member_id, email, full_name, access, permissions, location_ids, booking_emails_enabled, employee_id, own_bookings_only, invite_pending").eq("owner_id", bizId).order("created_at")
        : Promise.resolve({ data: [], error: null }),
      supabase.from("locations").select("id, name").eq("user_id", bizId).order("name"),
    ]);
    if (error) toast.error("Couldn't load who can sign in. Refresh to try again.");
    setPeople(mergePeople(employees, (logins ?? []) as unknown as TeamMembership[]));
    setLocations(locs ?? []);
    if (payOn) setRates(await fetchPayRates(bizId));
    setLoading(false);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [bizId, isOwner, payOn]);

  const sendLink = async (p: BusinessPerson, email: boolean) => {
    const instructor = !p.login && p.employee?.member_id ? p.employee : null;
    if (!p.login && !instructor) return;
    const joined = !(p.login ?? instructor)?.invite_pending;
    try {
      const res = await callServer(p.login ? teamSendLink({ data: { memberId: p.login.member_id, email } }) : studioSendInstructorLink({ data: { employeeId: instructor!.id, email } }));
      if (email && res.sent) toast.success(joined ? `Password link sent to ${p.email}` : `Invitation sent to ${p.email}`);
      else {
        if (email) toast.error(`We couldn't email ${p.email}. Send them the link yourself.`);
        setLink({ name: p.name, url: res.link, joined });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not make the link");
    }
  };

  const remove = async (p: BusinessPerson) => {
    setBusy(true);
    try {
      if (p.login) await callServer(teamDeleteMember({ data: { memberId: p.login.member_id } }));
      if (p.employee?.member_id) await callServer(studioRemoveInstructorLogin({ data: { employeeId: p.employee.id } }));
      if (p.employee) {
        const { error } = await supabase.from("employees").delete().eq("id", p.employee.id);
        if (error) throw new Error(error.message);
        await removeEmployeeFromServices(bizId, p.employee.id);
      }
      toast.success(`${p.name} removed`);
      setRemoving(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove this person");
    }
    setBusy(false);
    void load();
    onChanged?.();
  };

  /** What this person does here, in one line. */
  const summary = (p: BusinessPerson) => {
    const parts: string[] = [];
    if (p.login) {
      parts.push(TEAM_ROLES.find((r) => r.id === roleOf(p.login!))!.label);
      const ids = p.login.access === "custom" ? p.login.location_ids ?? [] : [];
      if (ids.length > 0) parts.push(ids.map((id) => locations.find((l) => l.id === id)?.name ?? "Deleted location").join(", "));
    } else if (p.employee?.member_id) parts.push(!p.employee.is_active || (isStudio && !loginsOn) ? "Instructor, sign-in is off" : "Instructor");
    if (p.employee) parts.push(isStudio ? (p.employee.is_active ? "Teaches classes" : "Not teaching") : p.employee.is_active ? "Takes bookings" : "Not taking bookings");
    if (payOn && p.employee?.is_active) parts.push(rateLabel(currentRate(rates, p.employee.id, bizDate().toLocaleDateString("en-CA")), profile?.currency ?? "USD"));
    if (isOwner && !p.login && !p.employee?.member_id) parts.push("Can't sign in");
    return parts.join(" · ");
  };

  const row = (p: BusinessPerson) => (
    <li key={p.key} className="flex items-center gap-1 py-1 pr-1 sm:pr-2">
      <button type="button" onClick={() => setForm({ person: p })} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2.5 text-left transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Avatar name={p.name} image={p.employee?.image_url ?? null} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-medium">{p.name}</span>
            {(p.login ?? p.employee)?.invite_pending && <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium">Invited</span>}
          </span>
          <span className="block text-xs text-muted-foreground sm:truncate">{summary(p)}</span>
        </span>
        <span className="hidden max-w-[40%] truncate text-xs text-muted-foreground md:block">{p.email}</span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-xl" aria-label={`More actions for ${p.name}`}><MoreHorizontal className="h-4 w-4" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setForm({ person: p })}><Pencil className="mr-2 h-4 w-4" /> Edit</DropdownMenuItem>
          {isOwner && (p.login || (loginsOn && p.employee?.member_id)) && ((p.login ?? p.employee)?.invite_pending ? (
            <>
              <DropdownMenuItem onSelect={() => void sendLink(p, true)}><Mail className="mr-2 h-4 w-4" /> Send invitation again</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void sendLink(p, false)}><Copy className="mr-2 h-4 w-4" /> Get invitation link</DropdownMenuItem>
            </>
          ) : (
            <DropdownMenuItem onSelect={() => void sendLink(p, true)}><KeyRound className="mr-2 h-4 w-4" /> Send new password link</DropdownMenuItem>
          ))}
          {(isOwner || (p.employee && !p.employee.member_id)) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setRemoving(p)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Remove</DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );

  return (
    <section className="glass-strong rounded-2xl p-4 sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-3 px-1 sm:px-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">People</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{isStudio ? "Who teaches your classes, and who can sign in." : "Who clients book with, and who can sign in."}</p>
        </div>
        <Button type="button" onClick={() => setForm({ person: null })} className="shrink-0 rounded-xl"><Plus className="mr-1 h-4 w-4" /> Add person</Button>
      </div>

      {loading ? (
        <p className="px-2 py-6 text-sm text-muted-foreground">Loading…</p>
      ) : (
        <ul className="divide-y divide-border">
          {isOwner && (
            <li className="flex items-center gap-3 px-2.5 py-3.5">
              <Avatar name={profile?.full_name || profile?.business_name || user?.email || "You"} image={null} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{profile?.full_name || profile?.business_name || user?.email} <span className="font-normal text-muted-foreground">(you)</span></span>
                <span className="block text-xs text-muted-foreground">Owner</span>
              </span>
              <span className="hidden max-w-[40%] truncate pr-14 text-xs text-muted-foreground md:block">{user?.email}</span>
            </li>
          )}
          {people.map(row)}
          {people.length === 0 && <li className="px-2.5 py-6 text-sm text-muted-foreground">{isStudio ? "Add your instructors and the people at your front desk." : "Add the people you work with. They can take bookings, sign in, or both."}</li>}
        </ul>
      )}

      {form && (
        <PersonDialog
          person={form.person}
          bizId={bizId}
          isOwner={isOwner}
          locations={locations}
          rate={form.person?.employee ? currentRate(rates, form.person.employee.id, bizDate().toLocaleDateString("en-CA")) : null}
          onClose={() => { setForm(null); void load(); onChanged?.(); }}
          onLink={setLink}
        />
      )}
      {link && <InviteLinkDialog {...link} onClose={() => setLink(null)} />}

      <AlertDialog open={!!removing} onOpenChange={(open) => { if (!open && !busy) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {[(removing?.login || removing?.employee?.member_id) && "They lose access right away.", removing?.employee && (isStudio ? "Their classes stay without an instructor, and their pay history is deleted. To keep it, turn off \"Teaches classes\" instead." : "They come off every service."), "Past bookings stay."].filter(Boolean).join(" ")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy} className="rounded-xl">Keep</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(e) => { e.preventDefault(); if (removing) void remove(removing); }} className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function Avatar({ name, image }: { name: string; image: string | null }) {
  return image
    ? <img src={image} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
    : <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold">{name.charAt(0).toUpperCase()}</span>;
}
