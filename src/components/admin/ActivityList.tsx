import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { describeActivity } from "@/lib/admin-accounts";
import type { Database } from "@/integrations/supabase/types";

type Entry = Database["public"]["Tables"]["admin_activity"]["Row"];

/** What admins did, newest first; for one account, or for all of them. */
export function ActivityList({ accountId, pageSize = 50, refresh = 0 }: { accountId?: string; pageSize?: number; refresh?: number }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [limit, setLimit] = useState(pageSize);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    let query = supabase.from("admin_activity").select("*").order("created_at", { ascending: false }).order("id").limit(limit + 1);
    if (accountId) query = query.eq("target_id", accountId);
    const { data, error } = await query;
    setFailed(!!error);
    if (!error) setEntries(data ?? []);
  }, [accountId, limit]);
  useEffect(() => { void load(); }, [load, refresh]);

  if (failed) return <p className="py-4 text-sm text-muted-foreground">Activity couldn't be loaded.</p>;
  if (!entries) return <p className="py-4 text-sm text-muted-foreground">Loading…</p>;
  if (entries.length === 0) return <p className="py-4 text-sm text-muted-foreground">Nothing recorded yet.</p>;
  return (
    <>
      <ul className="divide-y divide-border">
        {entries.slice(0, limit).map((e) => (
          <li key={e.id} className="py-3 text-sm">
            <p>{!accountId && e.target_name && <span className="font-medium">{e.target_name}: </span>}{describeActivity(e.action, e.detail)}</p>
            <p className="mt-0.5 break-words text-xs text-muted-foreground">{format(new Date(e.created_at), "MMM d, yyyy · h:mm a")} · {e.admin_email}</p>
          </li>
        ))}
      </ul>
      {entries.length > limit && <Button variant="outline" size="sm" onClick={() => setLimit(limit + 50)} className="mt-2 rounded-lg">Show more</Button>}
    </>
  );
}
