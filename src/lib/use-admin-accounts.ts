import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { AdminAccount } from "./admin-accounts";

/** Every account with its numbers. Keeps the last good list on screen while it reloads. */
export function useAdminAccounts() {
  const [accounts, setAccounts] = useState<AdminAccount[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const { data, error } = await supabase.rpc("admin_account_summary");
    setFailed(!!error);
    if (!error) setAccounts(data ?? []);
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { accounts, failed, reload };
}
