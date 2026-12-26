import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sendBrevoEmail, BrevoError } from "@/lib/email/brevo.server";

const escapeHtml = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const InputSchema = z.object({
  bookingId: z.string().uuid(),
});

export const sendReviewRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => InputSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: booking, error: bErr } = await supabase
      .from("bookings")
      .select("id, user_id, customer_name, customer_email, review_request_sent_at, status")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (bErr || !booking) return { sent: false, reason: "not_found" };
    if (booking.user_id !== userId) return { sent: false, reason: "forbidden" };
    if (!booking.customer_email) return { sent: false, reason: "no_customer_email" };
    if (booking.review_request_sent_at) return { sent: false, reason: "already_sent" };
    if (booking.status !== "completed") return { sent: false, reason: "not_completed" };

    const { data: profile } = await supabase
      .from("profiles")
      .select("business_name, email, google_review_url, google_place_id, review_request_enabled, brand_color")
      .eq("id", booking.user_id)
      .maybeSingle();
    if (!profile?.review_request_enabled) return { sent: false, reason: "disabled" };

    const reviewUrl =
      profile.google_review_url ||
      (profile.google_place_id
        ? `https://search.google.com/local/writereview?placeid=${encodeURIComponent(profile.google_place_id)}`
        : null);
    if (!reviewUrl) return { sent: false, reason: "no_review_url" };

    if (!process.env.BREVO_API_KEY) return { sent: false, reason: "no_keys" };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { optionalEmailsOff, unsubscribeUrl } = await import("@/lib/email/unsubscribe.server");
    if (await optionalEmailsOff(supabaseAdmin, booking.customer_email)) return { sent: false, reason: "unsubscribed" };
    const stopUrl = await unsubscribeUrl(supabaseAdmin, booking.customer_email);

    const biz = profile.business_name || "We";
    const brand = "#0a0a0a"; // emails are black and white only
    const subject = `How was your visit with ${biz}?`;
    const text = `Hi ${booking.customer_name},\n\nThanks for choosing ${biz}! We'd love to hear about your experience. Please leave us a quick Google review:\n\n${reviewUrl}\n\nThank you!\n${biz}${stopUrl ? `\n\nDon't want review requests? Unsubscribe: ${stopUrl}` : ""}`;
    const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:28px;">
<h2 style="margin:0 0 12px;color:#111;">Thanks for visiting ${escapeHtml(biz)}!</h2>
<p style="line-height:1.6;color:#333;font-size:15px;margin:0 0 16px;">Hi ${escapeHtml(booking.customer_name)}, we'd love to hear about your experience. Please take a moment to leave us a review — it really helps.</p>
<p style="text-align:center;margin:24px 0;"><a href="${escapeHtml(reviewUrl)}" style="display:inline-block;background:${escapeHtml(brand)};color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600;">Leave a review</a></p>
<p style="color:#888;font-size:12px;line-height:1.5;margin:16px 0 0;">Thank you!<br/>${escapeHtml(biz)}</p>
${stopUrl ? `<p style="color:#888;font-size:12px;line-height:1.5;margin:16px 0 0;">Don't want review requests? <a href="${escapeHtml(stopUrl)}" style="color:#888;">Unsubscribe</a></p>` : ""}
</div></body></html>`;

    // Brevo only sends from verified domains, so mail goes out from skedjual.com
    // under the business's name, and replies go to the business.
    try {
      await sendBrevoEmail({
        sender: { name: biz, email: "noreply@skedjual.com" },
        to: [{ email: booking.customer_email, name: booking.customer_name }],
        replyTo: profile.email ? { email: profile.email, name: biz } : undefined,
        subject,
        htmlContent: html,
        textContent: text,
        tags: ["review-request"],
      });
    } catch (err) {
      if (err instanceof BrevoError) {
        return { sent: false, reason: `brevo_${err.status}`, detail: err.body.slice(0, 200) };
      }
      throw err;
    }

    await supabase
      .from("bookings")
      .update({ review_request_sent_at: new Date().toISOString() })
      .eq("id", booking.id);

    return { sent: true };
  });
