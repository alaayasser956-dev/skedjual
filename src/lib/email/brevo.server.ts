// Server-only: sends email through Brevo's transactional API.
// Reads BREVO_API_KEY. Never import from client components.

const BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email";

export interface BrevoAddress {
  email: string;
  name?: string;
}

export interface BrevoEmail {
  sender: BrevoAddress;
  to: BrevoAddress[];
  subject: string;
  htmlContent: string;
  textContent?: string;
  replyTo?: BrevoAddress;
  tags?: string[];
}

export class BrevoError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(message);
    this.name = "BrevoError";
  }
}

export async function sendBrevoEmail(email: BrevoEmail): Promise<{ messageId: string | null }> {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) throw new Error("BREVO_API_KEY is not configured");

  const res = await fetch(BREVO_SEND_URL, {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(email),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new BrevoError(`Brevo send failed (${res.status})`, res.status, body.slice(0, 500));
  }
  const data = (await res.json().catch(() => ({}))) as { messageId?: string };
  return { messageId: data.messageId ?? null };
}
