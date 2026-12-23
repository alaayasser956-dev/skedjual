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

/** The caller owns the business this instructor works at. `login` also asks that the business may have instructor logins now. */
export async function requireOwnInstructor(
  supabase: SupabaseClient<Database>, admin: Pick<SupabaseClient<Database>, "from">, userId: string, employeeId: string, login: boolean,
) {
  await requireApprovedOwner(supabase, userId);
  if (login) {
    await requireStudioOwner(supabase, userId);
    const { data: on } = await admin.from("profiles").select("features").eq("id", userId).maybeSingle();
    if ((on?.features as Record<string, unknown> | null)?.studio_logins_enabled === false) {
      throw new Response("Instructor accounts are turned off for this business.", { status: 403 });
    }
  }
  const { data } = await admin.from("employees").select("id, user_id, name, member_id").eq("id", employeeId).maybeSingle();
  if (!data || data.user_id !== userId) throw new Response("Instructor not found", { status: 404 });
  return data;
}

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomToken(bytes = 32): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes))).map((b) => b.toString(16).padStart(2, "0")).join("");
}
