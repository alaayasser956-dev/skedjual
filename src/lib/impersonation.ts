import { supabase } from "@/integrations/supabase/client";

const KEY = "skedjual-admin-return-session";

export function hasAdminReturn() {
  return typeof window !== "undefined" && !!window.localStorage.getItem(KEY);
}

export async function startImpersonation(tokenHash: string) {
  const { data } = await supabase.auth.getSession();
  if (data.session) {
    window.localStorage.setItem(KEY, JSON.stringify({ access_token: data.session.access_token, refresh_token: data.session.refresh_token }));
  }
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" });
  if (error) { window.localStorage.removeItem(KEY); throw error; }
}

export async function returnToAdmin() {
  const raw = window.localStorage.getItem(KEY);
  window.localStorage.removeItem(KEY);
  await supabase.auth.signOut({ scope: "local" });
  if (raw) {
    const s = JSON.parse(raw);
    const { error } = await supabase.auth.setSession(s);
    if (!error) return true;
  }
  return false;
}

export function clearAdminReturn() {
  if (typeof window !== "undefined") window.localStorage.removeItem(KEY);
}
