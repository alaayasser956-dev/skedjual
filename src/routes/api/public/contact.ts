import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { sendAppEmail } from "@/lib/email/send-app-email.server";

const Schema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  subject: z.string().trim().min(1).max(300),
  message: z.string().trim().min(1).max(5000),
});

export const Route = createFileRoute("/api/public/contact")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "invalid_json" }, { status: 400 });
        }
        const parsed = Schema.safeParse(body);
        if (!parsed.success) {
          return Response.json({ error: "invalid_input" }, { status: 400 });
        }
        const { name, email, subject, message } = parsed.data;

        const result = await sendAppEmail({
          templateName: "contact-message",
          recipientEmail: "alaayasser115@yahoo.com",
          idempotencyKey: `contact-${email}-${Date.now()}`,
          templateData: { name, email, subject, message },
        });

        if (!result.success) {
          return Response.json({ error: result.reason ?? "send_failed" }, { status: 500 });
        }
        return Response.json({ success: true });
      },
    },
  },
});
