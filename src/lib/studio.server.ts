import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireApprovedOwner } from "./team-owner.server";

/** The caller must be the approved owner of a business with Skedjual Studios turned on. */
export async function requireStudioOwner(supabase: SupabaseClient<Database>, userId: string) {
  await requireApprovedOwner(supabase, userId);
  const { data } = await supabase.from("profiles").select("business_module").eq("id", userId).maybeSingle();
  if (data?.business_module !== "studios") {
    throw new Response("Skedjual Studios is not enabled for this business.", { status: 403 });
  }
}

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomToken(bytes = 32): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes))).map((b) => b.toString(16).padStart(2, "0")).join("");
}
