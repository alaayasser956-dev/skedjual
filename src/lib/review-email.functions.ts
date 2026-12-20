import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const escapeHtml = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const GATEWAY_URL = "https://connector-gateway.lovable.dev/brevo";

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

    const LOVABLE_API_KEY = process.env.LOVABLE_API_KEY;
    const BREVO_API_KEY = process.env.BREVO_API_KEY;
    if (!LOVABLE_API_KEY || !BREVO_API_KEY) return { sent: false, reason: "no_keys" };

    const biz = profile.business_name || "We";
    const brand = profile.brand_color || "#6366f1";
    const subject = `How was your visit with ${biz}?`;
    const text = `Hi ${booking.customer_name},\n\nThanks for choosing ${biz}! We'd love to hear about your experience. Please leave us a quick Google review:\n\n${reviewUrl}\n\nThank you!\n${biz}`;
    const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:28px;">
<h2 style="margin:0 0 12px;color:#111;">Thanks for visiting ${escapeHtml(biz)}!</h2>
<p style="line-height:1.6;color:#333;font-size:15px;margin:0 0 16px;">Hi ${escapeHtml(booking.customer_name)}, we'd love to hear about your experience. Please take a moment to leave us a review — it really helps.</p>
<p style="text-align:center;margin:24px 0;"><a href="${escapeHtml(reviewUrl)}" style="display:inline-block;background:${escapeHtml(brand)};color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600;">Leave a review</a></p>
<p style="color:#888;font-size:12px;line-height:1.5;margin:16px 0 0;">Thank you!<br/>${escapeHtml(biz)}</p>
</div></body></html>`;

    const senderEmail = profile.email || "no-reply@skedjual.com";
    const res = await fetch(`${GATEWAY_URL}/smtp/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "X-Connection-Api-Key": BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: { name: biz, email: senderEmail },
        to: [{ email: booking.customer_email, name: booking.customer_name }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { sent: false, reason: `brevo_${res.status}`, detail: body.slice(0, 200) };
    }

    await supabase
      .from("bookings")
      .update({ review_request_sent_at: new Date().toISOString() })
      .eq("id", booking.id);

    return { sent: true };
  });
