import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { accountName, isBusiness } from "@/lib/admin-accounts";
import { fetchAllRows } from "@/lib/fetch-all";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format } from "date-fns";

export const Route = createFileRoute("/admin/bookings")({
  // ?account= opens the list on one business.
  validateSearch: (search: Record<string, unknown>): { account?: string } => (typeof search.account === "string" ? { account: search.account } : {}),
  component: AllBookingsPage,
});

interface BookingRow {
  id: string;
  user_id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  starts_at: string;
  duration_minutes: number;
  status: string;
  notes: string | null;
  booking_code: string | null;
  created_at: string;
  client_ref?: string | null;

}

function AllBookingsPage() {
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [accounts, setAccounts] = useState<{ id: string; name: string; email: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const { account: accountFilter = "all" } = Route.useSearch();
  const navigate = useNavigate();
  const setAccountFilter = (id: string) => void navigate({ to: "/admin/bookings", search: id === "all" ? {} : { account: id }, replace: true });
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");

  const [clientCodes, setClientCodes] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    (async () => {
      const [{ data: profs }, { data: bs }, { data: cls }] = await Promise.all([
        supabase.rpc("admin_account_summary"),
        fetchAllRows((from, to) =>
          supabase
            .from("bookings")
            .select("id, user_id, customer_name, customer_email, customer_phone, starts_at, duration_minutes, status, notes, booking_code, created_at, client_ref")
            .order("starts_at", { ascending: false })
            .order("id")
            .range(from, to),
        ),
        fetchAllRows((from, to) => supabase.from("imported_clients").select("id, client_code").order("id").range(from, to)),
      ]);
      // Team logins belong to a business and have no bookings of their own.
      setAccounts((profs ?? []).filter(isBusiness).map((p) => ({ id: p.id, name: accountName(p), email: p.email })));
      setBookings(bs ?? []);
      setClientCodes(new Map(((cls ?? []) as unknown as { id: string; client_code: string | null }[]).filter((c) => c.client_code).map((c) => [c.id, c.client_code as string])));
      setLoading(false);
    })();
  }, []);


  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const filtered = bookings.filter((b) => {
    if (accountFilter !== "all" && b.user_id !== accountFilter) return false;
    if (statusFilter !== "all" && b.status !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!(b.customer_name + " " + b.customer_email + " " + (b.booking_code ?? "")).toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const downloadCsv = () => {
    const headers = ["Booking code", "Client ID", "Account", "Account email", "Customer name", "Customer email", "Phone", "Starts at", "Duration", "Status", "Notes", "Created"];
    const escape = (v: string | null | undefined) => {
      let s = String(v ?? "");
      // Neutralise spreadsheet formulas in untrusted text.
      if (/^[=+\-@\t\r]/.test(s) && !/^\+?[\d\s().-]+$/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines = [headers.join(",")];
    filtered.forEach((b) => {
      const acc = accountMap.get(b.user_id);
      lines.push([
        escape(b.booking_code),
        escape(b.client_ref ? (clientCodes.get(b.client_ref) ?? "") : ""),
        escape(acc?.name ?? ""),
        escape(acc?.email ?? ""),
        escape(b.customer_name),
        escape(b.customer_email),
        escape(b.customer_phone),
        escape(b.starts_at),
        escape(String(b.duration_minutes)),
        escape(b.status),
        escape(b.notes),
        escape(b.created_at),
      ].join(","));
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bookings-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="flex items-start md:items-center justify-between mb-6 gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">All bookings</h1>
          <p className="text-sm text-muted-foreground mt-1">Every booking across every business.</p>
        </div>
        <Button onClick={downloadCsv} className="rounded-xl">
          <Download className="h-4 w-4 mr-1" /> Download CSV
        </Button>
      </div>

      <div className="flex flex-col md:flex-row gap-3 mb-4">
        <Select value={accountFilter} onValueChange={setAccountFilter}>
          <SelectTrigger className="md:w-64 rounded-xl"><SelectValue placeholder="Account" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All businesses</SelectItem>
            {accounts.map((a) => (<SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="md:w-40 rounded-xl"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="confirmed">Confirmed</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search customer or code" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 rounded-xl" />
        </div>
      </div>

      <p className="text-xs text-muted-foreground mb-3">{filtered.length} of {bookings.length} bookings</p>

      {loading ? (
        <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">Loading…</div>
      ) : (
        <div className="glass-strong rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60">
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Account</th>
                  <th className="px-3 py-2.5">Customer</th>
                  <th className="px-3 py-2.5">When</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => {
                  const acc = accountMap.get(b.user_id);
                  return (
                    <tr key={b.id} className="border-t border-border">
                      <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">{b.booking_code ?? "—"}</td>
                      <td className="px-3 py-2.5">{acc?.name ?? "—"}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium">{b.customer_name}</div>
                        <div className="text-xs text-muted-foreground">{b.customer_email}</div>
                      </td>
                      <td className="px-3 py-2.5">{format(new Date(b.starts_at), "MMM d · h:mm a")}</td>
                      <td className="px-3 py-2.5"><StatusBadge status={b.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    confirmed: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    pending: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
    cancelled: "bg-destructive/15 text-destructive",
    completed: "bg-muted text-muted-foreground",
  };
  return <span className={`text-xs px-2 py-0.5 rounded-md capitalize ${styles[status] ?? styles.pending}`}>{status}</span>;
}
