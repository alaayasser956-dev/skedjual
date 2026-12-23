import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { ArrowLeft, Copy, Loader2, LogIn, MoreHorizontal, Power, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ActivityList } from "@/components/admin/ActivityList";
import { AccountAvatar, Figure, LoadError, Loading, Panel, StatePill } from "@/components/admin/AdminUi";
import { ApprovalButtons } from "@/components/admin/ApprovalButtons";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { adminDeleteAccount, adminImpersonateAccount, adminListLogins, adminSetAccountActive, adminSetOption } from "@/lib/admin.functions";
import { FEATURE_GROUPS, accountName, accountState, type AccountOption, type AdminAccount, type FeatureKey } from "@/lib/admin-accounts";
import { callServer } from "@/lib/call-server";
import { startImpersonation } from "@/lib/impersonation";
import { useAdminAccounts } from "@/lib/use-admin-accounts";

export const Route = createFileRoute("/admin/accounts/$accountId")({
  component: BusinessPage,
});

type Login = Exclude<Awaited<ReturnType<typeof adminListLogins>>, Response>[number];
interface RecentBooking { id: string; customer_name: string; starts_at: string; status: string }

function BusinessPage() {
  const { accountId } = Route.useParams();
  const { accounts, failed, reload } = useAdminAccounts();
  const account = accounts?.find((a) => a.id === accountId);
  const owner = account?.business_id ? accounts?.find((a) => a.id === account.business_id) : undefined;

  return (
    <div>
      <Link to="/admin/accounts" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Businesses</Link>
      {!accounts ? (failed ? <LoadError onRetry={() => void reload()} /> : <Loading />)
        : !account ? <p className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">This account no longer exists.</p>
        : account.business_id ? (
          <p className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
            {accountName(account)} is a team login{owner && <> of <Link to="/admin/accounts/$accountId" params={{ accountId: owner.id }} className="font-medium text-foreground underline underline-offset-2">{accountName(owner)}</Link></>}.
          </p>
        ) : <Business key={account.id} account={account} reload={reload} />}
    </div>
  );
}

function Business({ account, reload }: { account: AdminAccount; reload: () => Promise<void> }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [logins, setLogins] = useState<Login[] | null>(null);
  const [bookings, setBookings] = useState<RecentBooking[] | null>(null);
  const [partsFailed, setPartsFailed] = useState(false);
  const [changes, setChanges] = useState(0);
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);
  const [confirming, setConfirming] = useState<"delete" | "deactivate" | null>(null);

  const id = account.id;
  const name = accountName(account);
  const state = accountState(account);
  const features = (account.features ?? {}) as Partial<Record<FeatureKey, boolean>>;
  const link = `${window.location.origin}/book/${account.slug || id}`;
  const isSelf = user?.id === id;

  const loadParts = useCallback(async () => {
    const [people, recent] = await Promise.allSettled([
      callServer(adminListLogins({ data: { userId: id } })),
      supabase.from("bookings").select("id, customer_name, starts_at, status").eq("user_id", id).order("created_at", { ascending: false }).limit(6),
    ]);
    if (people.status === "fulfilled") setLogins(people.value);
    if (recent.status === "fulfilled" && !recent.value.error) setBookings(recent.value.data ?? []);
    setPartsFailed(people.status === "rejected" || recent.status === "rejected" || !!recent.value.error);
  }, [id]);
  useEffect(() => { void loadParts(); }, [loadParts]);

  /** Runs one admin action, then refreshes the numbers and the activity list. */
  const run = async (action: () => Promise<unknown>, done: string) => {
    setSaving(true);
    try {
      await action();
      toast.success(done);
      await reload();
      setChanges((n) => n + 1);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save this");
    }
    setSaving(false);
    setConfirming(null);
  };
  const setOption = (option: AccountOption, done: string) => void run(() => callServer(adminSetOption({ data: { userId: id, option } })), done);
  const setActive = (isActive: boolean) => void run(() => callServer(adminSetAccountActive({ data: { userId: id, isActive } })), isActive ? "Account activated" : "Account deactivated");

  const open = async () => {
    setOpening(true);
    try {
      const { tokenHash } = await callServer(adminImpersonateAccount({ data: { userId: id } }));
      await startImpersonation(tokenHash);
      window.location.href = "/dashboard";
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open account");
      setOpening(false);
    }
  };

  const remove = async () => {
    setSaving(true);
    try {
      await callServer(adminDeleteAccount({ data: { userId: id } }));
      toast.success(`${name} was deleted`);
      void navigate({ to: "/admin/accounts" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete account");
      setSaving(false);
      setConfirming(null);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Booking link copied");
    } catch {
      toast.error("Could not copy. Select the link and copy it by hand.");
    }
  };

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <AccountAvatar account={account} large />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{name}</h1>
              <StatePill state={state} />
              {account.is_admin && <span className="rounded-md bg-secondary px-2 py-0.5 text-xs">Admin</span>}
            </div>
            <p className="mt-0.5 break-all text-sm text-muted-foreground">{account.email}</p>
            <p className="text-xs text-muted-foreground">{account.full_name && `${account.full_name} · `}Joined {format(new Date(account.created_at), "MMM d, yyyy")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {(state === "pending" || state === "rejected") && <ApprovalButtons account={account} onDone={() => { void reload(); setChanges((n) => n + 1); }} />}
          {state === "off" && <Button size="sm" disabled={saving} onClick={() => setActive(true)} className="rounded-lg">Activate</Button>}
          {state === "active" && !isSelf && (
            <Button size="sm" disabled={opening} onClick={() => void open()} className="rounded-lg">
              {opening ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <LogIn className="mr-1 h-4 w-4" />} Open account
            </Button>
          )}
          {!isSelf && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="icon" variant="outline" className="h-9 w-9 rounded-lg" aria-label="More actions"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {state !== "active" && <DropdownMenuItem onSelect={() => void open()}><LogIn className="mr-2 h-4 w-4" /> Open account</DropdownMenuItem>}
                {state === "active" && <DropdownMenuItem onSelect={() => setConfirming("deactivate")}><Power className="mr-2 h-4 w-4" /> Deactivate</DropdownMenuItem>}
                {!account.is_admin && <DropdownMenuItem onSelect={() => setConfirming("delete")} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Delete</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="New bookings" value={account.bookings_30d} sub={`Last 30 days, ${account.booking_count.toLocaleString("en-US")} in total`} />
        <Figure label="Upcoming" value={account.upcoming_count} sub="Pending or confirmed" />
        <Figure label="Clients" value={account.client_count} />
        <Figure label="Active services" value={account.service_count} />
      </div>

      {partsFailed && <p className="mb-4 text-sm text-muted-foreground">Some of this page couldn't be loaded. <button type="button" onClick={() => void loadParts()} className="font-medium text-foreground underline underline-offset-2">Try again</button></p>}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Panel title="Switches" sub="What this business can use. Owners can't change these.">
            {FEATURE_GROUPS.filter((g) => !g.studioOnly || account.business_module === "studios").map((group) => (
              <div key={group.title} className="mt-3">
                <h3 className="text-xs font-medium text-muted-foreground">{group.title}</h3>
                <ul className="divide-y divide-border">
                  {group.items.map((f) => (
                    <SwitchRow key={f.key} label={f.label} hint={f.hint} checked={features[f.key] !== false} disabled={saving}
                      onChange={(on) => setOption({ type: "feature", key: f.key, on }, `${f.label} turned ${on ? "on" : "off"}`)} />
                  ))}
                </ul>
              </div>
            ))}
            <div className="mt-3">
              <h3 className="text-xs font-medium text-muted-foreground">Add-ons</h3>
              <ul className="divide-y divide-border">
                <SwitchRow label="Lead form" hint="A question form on the booking page." checked={account.lead_form_enabled} disabled={saving}
                  onChange={(on) => setOption({ type: "lead_form", on }, `Lead form turned ${on ? "on" : "off"}`)} />
                <li className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium">Module</p>
                    <p className="text-xs text-muted-foreground">Studios runs on classes instead of services.</p>
                  </div>
                  <Select value={account.business_module} disabled={saving}
                    onValueChange={(v) => setOption({ type: "module", module: v as "standard" | "studios" }, v === "studios" ? "Switched to Skedjual Studios" : "Switched to Standard Skedjual")}>
                    <SelectTrigger className="w-48 rounded-xl" aria-label="Module"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="standard">Standard Skedjual</SelectItem>
                      <SelectItem value="studios">Skedjual Studios</SelectItem>
                    </SelectContent>
                  </Select>
                </li>
              </ul>
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel title="Booking page">
            <div className="flex items-center justify-between gap-3">
              <a href={link} target="_blank" rel="noreferrer" className="min-w-0 break-all text-sm underline underline-offset-2">{link.replace(/^https?:\/\//, "")}</a>
              <Button size="icon" variant="ghost" onClick={() => void copyLink()} aria-label="Copy booking link" className="h-9 w-9 shrink-0 rounded-lg"><Copy className="h-4 w-4" /></Button>
            </div>
            {state !== "active" && <p className="mt-1 text-xs text-muted-foreground">Closed until the account is active.</p>}
          </Panel>

          <Panel title="Latest bookings" action={<Link to="/admin/bookings" search={{ account: id }} className="shrink-0 text-sm font-medium underline underline-offset-2">See all</Link>}>
            {!bookings ? <p className="py-3 text-sm text-muted-foreground">{partsFailed ? "Not loaded." : "Loading…"}</p>
              : bookings.length === 0 ? <p className="py-3 text-sm text-muted-foreground">No bookings yet.</p> : (
                <ul className="divide-y divide-border">
                  {bookings.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="min-w-0 truncate">{b.customer_name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{format(new Date(b.starts_at), "MMM d, h:mm a")} · <span className="capitalize">{b.status}</span></span>
                    </li>
                  ))}
                </ul>
              )}
          </Panel>

          <Panel title="Team logins">
            {!logins ? <p className="py-3 text-sm text-muted-foreground">{partsFailed ? "Not loaded." : "Loading…"}</p>
              : logins.length === 0 ? <p className="py-3 text-sm text-muted-foreground">Only the owner signs in.</p> : (
                <ul className="divide-y divide-border">
                  {logins.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate">{l.name}</span>
                        {l.email !== l.name && <span className="block truncate text-xs text-muted-foreground">{l.email}</span>}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{l.role}</span>
                    </li>
                  ))}
                </ul>
              )}
          </Panel>

          <Panel title="Admin activity"><ActivityList accountId={id} pageSize={5} refresh={changes} /></Panel>
        </div>
      </div>

      <AlertDialog open={confirming !== null} onOpenChange={(o) => { if (!o && !saving) setConfirming(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirming === "delete" ? `Delete ${name}?` : `Deactivate ${name}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirming === "delete"
                ? `This permanently deletes its bookings, services, clients and settings${account.team_count > 0 ? `, and its ${account.team_count} team ${account.team_count === 1 ? "login" : "logins"}` : ""}. It can't be undone.`
                : "Its booking page closes, and the owner and team lose access until you activate it again. Nothing is deleted."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving} className="rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={saving} onClick={(e) => { e.preventDefault(); if (confirming === "delete") void remove(); else setActive(false); }}
              className={`rounded-xl ${confirming === "delete" ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""}`}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{confirming === "delete" ? "Delete" : "Deactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function SwitchRow({ label, hint, checked, disabled, onChange }: { label: string; hint: string; checked: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <li>
      <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
        <span>
          <span className="block text-sm font-medium">{label}</span>
          <span className="block text-xs text-muted-foreground">{hint}</span>
        </span>
        <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={label} />
      </label>
    </li>
  );
}
