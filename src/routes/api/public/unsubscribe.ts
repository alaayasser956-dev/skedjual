import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Token = z.string().min(16).max(200);

/** The email address behind a link, and whether it is already off. Null when the link isn't ours. */
async function find(token: unknown) {
  const parsed = Token.safeParse(token);
  if (!parsed.success) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("email_unsubscribe_tokens").select("email").eq("token", parsed.data).maybeSingle();
  if (error) throw new Error("lookup failed");
  if (!data) return null;
  const { data: off, error: offError } = await supabaseAdmin.from("suppressed_emails").select("id").eq("email", data.email).maybeSingle();
  if (offError) throw new Error("lookup failed");
  return { admin: supabaseAdmin, token: parsed.data, email: data.email, off: !!off };
}

const reply = (status: "ready" | "already" | "done" | "invalid" | "error", code = 200) =>
  Response.json({ status }, { status: code, headers: { "Cache-Control": "no-store" } });

/** Backs /unsubscribe. Opening the link only checks it, because mail scanners open links too; the button's POST does it. */
export const Route = createFileRoute("/api/public/unsubscribe")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const found = await find(new URL(request.url).searchParams.get("token"));
          return found ? reply(found.off ? "already" : "ready") : reply("invalid", 404);
        } catch {
          return reply("error", 500);
        }
      },
      POST: async ({ request }) => {
        try {
          const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
          const found = await find(body?.token);
          if (!found) return reply("invalid", 404);
          if (found.off) return reply("already");
          const { OPTIONAL_ONLY } = await import("@/lib/email/unsubscribe.server");
          // A block that was saved in the meantime stays as it is.
          const { error } = await found.admin.from("suppressed_emails")
            .upsert({ email: found.email, reason: "unsubscribe", metadata: OPTIONAL_ONLY }, { onConflict: "email", ignoreDuplicates: true });
          if (error) {
            console.error("Unsubscribe failed", { code: error.code });
            return reply("error", 500);
          }
          await found.admin.from("email_unsubscribe_tokens").update({ used_at: new Date().toISOString() }).eq("token", found.token);
          return reply("done");
        } catch {
          return reply("error", 500);
        }
      },
    },
  },
});
