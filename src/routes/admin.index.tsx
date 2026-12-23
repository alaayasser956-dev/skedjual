import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Check, ChevronRight } from "lucide-react";
import { AccountAvatar, Figure, LoadError, Loading, PageHeader, Panel } from "@/components/admin/AdminUi";
import { ApprovalButtons } from "@/components/admin/ApprovalButtons";
import { adminEmailHealth } from "@/lib/admin.functions";
import { accountName, accountState, attentionReason, emailLabel, emailProblem, isBusiness } from "@/lib/admin-accounts";
import { callServer } from "@/lib/call-server";
import { useAdminAccounts } from "@/lib/use-admin-accounts";

export const Route = createFileRoute("/admin/")({
  component: AdminOverview,
});

type EmailHealth = Exclude<Awaited<ReturnType<typeof adminEmailHealth>>, Response>;
const SHORT = 5;

function AdminOverview() {
  const { accounts, failed, reload } = useAdminAccounts();
  const [emails, setEmails] = useState<EmailHealth | null>(null);
  const [emailsFailed, setEmailsFailed] = useState(false);
  const [allEmails, setAllEmails] = useState(false);
  const [allQuiet, setAllQuiet] = useState(false);

  useEffect(() => {
    callServer(adminEmailHealth()).then(setEmails, () => setEmailsFailed(true));
  }, []);

  if (!accounts) return failed ? <LoadError onRetry={() => void reload()} /> : <Loading />;

  const now = Date.now();
  const businesses = accounts.filter(isBusiness);
  const pending = businesses.filter((a) => accountState(a) === "pending");
  const active = businesses.filter((a) => accountState(a) === "active");
  const check = active.flatMap((a) => { const reason = attentionReason(a, now); return reason ? [{ account: a, reason }] : []; });
  const busiest = active.filter((a) => a.bookings_30d > 0).sort((a, b) => b.bookings_30d - a.bookings_30d).slice(0, SHORT);
  const names = new Map(accounts.map((a) => [a.id, accountName(a)]));
  const total = (key: "bookings_30d" | "upcoming_count") => active.reduce((sum, a) => sum + a[key], 0);
  const problems = emails?.problems ?? [];

  return (
    <div>
      <PageHeader title="Overview" sub="What needs you, across every business." />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Panel title="Waiting for approval">
            {pending.length === 0 ? <AllGood>No requests waiting.</AllGood> : (
              <ul className="divide-y divide-border">
                {pending.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <Link to="/admin/accounts/$accountId" params={{ accountId: a.id }} className="flex min-w-0 flex-1 basis-48 items-center gap-3">
                      <AccountAvatar account={a} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{accountName(a)}</span>
                        <span className="block truncate text-xs text-muted-foreground">{a.email} · {format(new Date(a.created_at), "MMM d")}</span>
                      </span>
                    </Link>
                    <ApprovalButtons account={a} onDone={() => void reload()} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Worth a check" sub="Active businesses that haven't started or have gone quiet.">
            {check.length === 0 ? <AllGood>Every business is getting bookings.</AllGood> : (
              <>
                <ul className="divide-y divide-border">
                  {check.slice(0, allQuiet ? undefined : SHORT).map(({ account, reason }) => <AccountLink key={account.id} account={account} note={reason} />)}
                </ul>
                {check.length > SHORT && <More open={allQuiet} count={check.length} onClick={() => setAllQuiet(!allQuiet)} />}
              </>
            )}
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Emails that didn't arrive" sub={emails ? `Last 7 days. ${emails.sent.toLocaleString("en-US")} sent.` : "Last 7 days."}>
            {emailsFailed ? <p className="py-3 text-sm text-muted-foreground">Email problems couldn't be loaded.</p>
              : !emails ? <p className="py-3 text-sm text-muted-foreground">Loading…</p>
              : problems.length === 0 ? <AllGood>No failed emails.</AllGood> : (
                <>
                  <ul className="divide-y divide-border">
                    {problems.slice(0, allEmails ? undefined : SHORT).map((e) => (
                      <li key={e.id} className="py-3 text-sm">
                        <p className="font-medium">
                          {emailLabel(e.template_name)}
                          {e.business_id && names.has(e.business_id) && (
                            <> for <Link to="/admin/accounts/$accountId" params={{ accountId: e.business_id }} className="underline underline-offset-2">{names.get(e.business_id)}</Link></>
                          )}
                        </p>
                        <p className="mt-0.5 break-words text-xs text-muted-foreground">
                          {emailProblem(e.status)} · {e.recipient_email} · {format(new Date(e.created_at), "MMM d, h:mm a")}
                        </p>
                        {e.status === "failed" && e.error_message && <p className="mt-0.5 break-words text-xs text-muted-foreground">{e.error_message}</p>}
                      </li>
                    ))}
                  </ul>
                  {problems.length > SHORT && <More open={allEmails} count={problems.length} onClick={() => setAllEmails(!allEmails)} />}
                  {allEmails && emails.problemCount > problems.length && <p className="mt-2 text-xs text-muted-foreground">Showing the latest {problems.length} of {emails.problemCount}.</p>}
                </>
              )}
          </Panel>

          <Panel title="Busiest businesses" sub="New bookings in the last 30 days.">
            {busiest.length === 0 ? <p className="py-3 text-sm text-muted-foreground">No bookings in the last 30 days.</p> : (
              <ul className="divide-y divide-border">
                {busiest.map((a) => <AccountLink key={a.id} account={a} note={`${a.bookings_30d.toLocaleString("en-US")} ${a.bookings_30d === 1 ? "booking" : "bookings"}`} />)}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Figure label="Active businesses" value={active.length} />
        <Figure label="New bookings" value={total("bookings_30d")} sub="Last 30 days" />
        <Figure label="Upcoming bookings" value={total("upcoming_count")} />
      </div>
    </div>
  );
}

const AllGood = ({ children }: { children: string }) => (
  <p className="flex items-center gap-2 py-3 text-sm text-muted-foreground"><Check className="h-4 w-4 text-success" /> {children}</p>
);

function AccountLink({ account, note }: { account: Parameters<typeof AccountAvatar>[0]["account"]; note: string }) {
  return (
    <li>
      <Link to="/admin/accounts/$accountId" params={{ accountId: account.id }} className="flex items-center gap-3 py-3">
        <AccountAvatar account={account} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{accountName(account)}</span>
          <span className="block truncate text-xs text-muted-foreground">{note}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

function More({ open, count, onClick }: { open: boolean; count: number; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="mt-2 text-sm font-medium underline underline-offset-2">{open ? "Show less" : `Show all ${count}`}</button>;
}
