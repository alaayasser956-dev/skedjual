import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-only: the unsubscribe link for emails a client doesn't need for a
 * booking, such as review requests. It stops only those: confirmations,
 * reminders and changes still arrive. A bounce, a complaint or an unsubscribe
 * reported by Brevo stops every email (see `isSuppressed`).
 */
export const OPTIONAL_ONLY = { scope: "optional" };

const clean = (email: string) => email.trim().toLowerCase();

/** True when nothing optional may be sent to this address. When we can't tell, we don't send. */
export async function optionalEmailsOff(admin: SupabaseClient<any, any, any>, email: string): Promise<boolean> {
  const { data, error } = await admin.from("suppressed_emails").select("id").eq("email", clean(email)).maybeSingle();
  return !!error || !!data;
}

/** The person's own link, the same one every time, or null when it can't be made. */
export async function unsubscribeUrl(admin: SupabaseClient<any, any, any>, email: string): Promise<string | null> {
  const address = clean(email);
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  await admin.from("email_unsubscribe_tokens").upsert({ email: address, token }, { onConflict: "email", ignoreDuplicates: true });
  const { data } = await admin.from("email_unsubscribe_tokens").select("token").eq("email", address).maybeSingle();
  return data ? `${process.env.PUBLIC_SITE_ORIGIN || "https://skedjual.com"}/unsubscribe?token=${encodeURIComponent(data.token)}` : null;
}
