import { createFileRoute } from "@tanstack/react-router";

/**
 * Brevo transactional webhook. Records hard bounces, spam complaints and
 * unsubscribes in `suppressed_emails` so later sends skip those addresses.
 *
 * Configure in Brevo (Transactional > Settings > Webhooks) with the URL
 *   https://<site>/api/public/hooks/brevo-events?token=<BREVO_WEBHOOK_SECRET>
 * and the events "Hard bounce", "Spam" and "Unsubscribed".
 */
type SuppressionReason = "bounce" | "complaint" | "unsubscribe";

const REASON_BY_EVENT: Record<string, SuppressionReason> = {
  hard_bounce: "bounce",
  hardBounce: "bounce",
  spam: "complaint",
  complaint: "complaint",
  unsubscribed: "unsubscribe",
  unsubscribe: "unsubscribe",
};

const STATUS_BY_REASON: Record<SuppressionReason, "bounced" | "complained" | "suppressed"> = {
  bounce: "bounced",
  complaint: "complained",
  unsubscribe: "suppressed",
};

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const Route = createFileRoute("/api/public/hooks/brevo-events")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = process.env.BREVO_WEBHOOK_SECRET;
        const provided = new URL(request.url).searchParams.get("token") ?? "";
        if (!expected || !sameSecret(provided, expected)) {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }

        const body = (await request.json().catch(() => null)) as
          | { event?: string; email?: string; "message-id"?: string }
          | null;
        const reason = body?.event ? REASON_BY_EVENT[body.event] : undefined;
        const email = String(body?.email ?? "").trim().toLowerCase();
        // Other events (delivered, opened, soft bounce...) need no action.
        if (!reason || !email) return Response.json({ ok: true });

        const { supabaseAdmin: supabase } = await import("@/integrations/supabase/client.server");
        const { error } = await supabase
          .from("suppressed_emails")
          .upsert({ email, reason, metadata: null }, { onConflict: "email" });
        if (error) {
          console.error("Failed to record suppression", { code: error.code });
          return Response.json({ error: "failed" }, { status: 500 });
        }

        await supabase.from("email_send_log").insert({
          message_id: body?.["message-id"] ?? null,
          template_name: "system",
          recipient_email: `${email.slice(0, 2)}***@${email.split("@")[1] ?? ""}`,
          status: STATUS_BY_REASON[reason],
          error_message: `Brevo event: ${body?.event}`,
          metadata: null,
        });

        return Response.json({ ok: true });
      },
    },
  },
});
