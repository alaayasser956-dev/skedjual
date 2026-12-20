import { createClient } from "@supabase/supabase-js";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";

export interface SendAppEmailParams {
  templateName: string;
  recipientEmail: string;
  idempotencyKey?: string;
  templateData?: Record<string, any>;
}

function logClient() {
  const supabaseUrl = process.env.SUPABASE_URL ?? import.meta.env.VITE_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceKey) return null;
  return createClient(supabaseUrl, supabaseServiceKey);
}

/** Keep the delivery log useful without retaining full customer addresses. */
function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 2)}***@${domain}`;
}

async function writeLog(
  row: {
    template_name: string;
    recipient_email: string;
    status: "sent" | "suppressed" | "failed";
    error_message?: string;
  },
) {
  const supabase = logClient();
  if (!supabase) return;
  const { error } = await supabase.from("email_send_log").insert({
    message_id: null,
    ...row,
    recipient_email: maskEmail(row.recipient_email),
    error_message: row.error_message?.slice(0, 200),
  });
  if (error) {
    console.error("Failed to write email_send_log", {
      code: error.code,
      message: error.message,
    });
  }
}

/**
 * Server-only: render a registered template and send it through Lovable's
 * managed email delivery. Suppression, retries, and unsubscribe handling are
 * enforced by Lovable.
 */
export async function sendAppEmail(params: SendAppEmailParams) {
  const recipient = params.recipientEmail?.trim().toLowerCase();
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return { success: false, reason: "invalid_email" as const };
  }

  try {
    const result = await sendTemplateEmail(params.templateName, recipient, {
      templateData: params.templateData ?? {},
      idempotencyKey: params.idempotencyKey,
    });

    if (!result.sent) {
      await writeLog({
        template_name: params.templateName,
        recipient_email: recipient,
        status: "suppressed",
        error_message: "Recipient is suppressed",
      });
      return { success: false, reason: "suppressed" as const };
    }

    await writeLog({
      template_name: params.templateName,
      recipient_email: recipient,
      status: "sent",
    });
    return { success: true as const };
  } catch (error) {
    const message = error instanceof Error ? error.message : "send failed";
    await writeLog({
      template_name: params.templateName,
      recipient_email: recipient,
      status: "failed",
      error_message: message,
    });
    return { success: false, reason: "send_failed" as const };
  }
}
