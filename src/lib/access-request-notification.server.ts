export const ACCESS_REQUEST_RECIPIENTS = [
  "alaayasser115@yahoo.com",
  "alaayhanafy@gmail.com",
] as const;

interface AccessRequest {
  id: string;
  businessName: string;
  fullName: string;
  email: string;
}

type Sender = typeof import("./email-templates/send-email").sendTemplateEmail;

export async function notifyAccessRequest(request: AccessRequest, send?: Sender) {
  const sender = send ?? (await import("./email-templates/send-email")).sendTemplateEmail;
  const outcomes = await Promise.allSettled(ACCESS_REQUEST_RECIPIENTS.map(recipient =>
    sender("access-request", recipient, {
      templateData: {
        businessName: request.businessName,
        fullName: request.fullName,
        email: request.email,
      },
      idempotencyKey: `access-request-${request.id}-${recipient}`,
    }),
  ));
  // Suppression is final and must not trigger a retry. The other recipient is
  // still notified when one address is suppressed or fails.
  const failed = outcomes.some(outcome => outcome.status === "rejected");
  if (failed) console.error("An access-request notification could not be sent");
  return { notified: !failed };
}