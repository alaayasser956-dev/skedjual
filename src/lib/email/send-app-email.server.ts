import { createClient } from "@supabase/supabase-js";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";

export interface SendAppEmailParams {
  templateName: string;
  recipientEmail: string;
  /** The business the email is sent for, so the admin can trace a failed one. */
  businessId?: string;
  replyTo?: string;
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
    business_id?: string;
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
 * Server-only: render a registered template and send it through Brevo.
 * Addresses in `suppressed_emails` (filled by the Brevo events hook) are skipped.
 */
export async function sendAppEmail(params: SendAppEmailParams) {
  const recipient = params.recipientEmail?.trim().toLowerCase();
  // Class clients without an email carry a placeholder address at skedjual.local.
  if (!recipient || recipient.endsWith("@skedjual.local") || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return { success: false, reason: "invalid_email" as const };
  }

  try {
    const result = await sendTemplateEmail(params.templateName, recipient, {
      templateData: params.templateData ?? {},
      idempotencyKey: params.idempotencyKey,
      replyTo: params.replyTo,
    });

    if (!result.sent) {
      await writeLog({
        template_name: params.templateName,
        recipient_email: recipient,
        business_id: params.businessId,
        status: "suppressed",
        error_message: "Recipient is suppressed",
      });
      return { success: false, reason: "suppressed" as const };
    }

    await writeLog({
      template_name: params.templateName,
      recipient_email: recipient,
      business_id: params.businessId,
      status: "sent",
    });
    return { success: true as const };
  } catch (error) {
    const message = error instanceof Error ? error.message : "send failed";
    await writeLog({
      template_name: params.templateName,
      recipient_email: recipient,
      business_id: params.businessId,
      status: "failed",
      error_message: message,
    });
    return { success: false, reason: "send_failed" as const };
  }
}
