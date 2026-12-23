import { createFileRoute } from "@tanstack/react-router";
import { sharePreview } from "@/lib/share-preview";
import { useState } from "react";
import { toast } from "sonner";
import { LandingHeader } from "@/components/LandingHeader";
import { Button } from "@/components/ui/button";
import { ArrowRight, LoaderCircle } from "lucide-react";
import meadow from "@/assets/skedjual-meadow.webp.asset.json";
import { SiteFooter } from "@/components/SiteFooter";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact — Skedjual" },
      { name: "description", content: "Get in touch with the Skedjual team. We'd love to hear from you." },
      { property: "og:title", content: "Contact — Skedjual" },
      { property: "og:description", content: "Get in touch with the Skedjual team." },
      { property: "og:type", content: "website" },
      ...sharePreview,
    ],
    links: [{ rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700;800&display=swap" }],
  }),
  component: ContactPage,
});

function ContactPage() {
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "" });
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!form.name.trim() || !form.email.trim() || !form.subject.trim() || !form.message.trim()) {
      toast.error("Please fill in every field.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/public/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({} as any));
        throw new Error(j?.error || "Failed to send message");
      }
      toast.success("Message sent! We'll get back to you shortly.");
      setForm({ name: "", email: "", subject: "", message: "" });
    } catch (err: any) {
      toast.error(err?.message || "Could not send your message. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="skedjual-landing skedjual-contact">
      <main className="contact-scene">
        <img src={meadow.url} className="landing-scenery" alt="" fetchPriority="high" />
        <LandingHeader />
        <section className="contact-content" aria-labelledby="contact-heading">
        <div className="contact-heading">
          <h1 id="contact-heading">Contact us</h1>
          <p>
            Have a question or need help? We'd love to hear from you.
          </p>
        </div>
            <form className="contact-form" onSubmit={onSubmit} aria-busy={submitting}>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label htmlFor="contact-name" className="text-sm font-medium">Name</label>
                  <input
                    type="text"
                    id="contact-name"
                    name="name"
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="contact-input"
                    placeholder="Your name"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="contact-email" className="text-sm font-medium">Email</label>
                  <input
                    type="email"
                    id="contact-email"
                    name="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    className="contact-input"
                    placeholder="you@example.com"
                    required
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label htmlFor="contact-subject" className="text-sm font-medium">Subject</label>
                <input
                  type="text"
                  id="contact-subject"
                    name="subject"
                    value={form.subject}
                  onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                  className="contact-input"
                  placeholder="How can we help?"
                  required
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="contact-message" className="text-sm font-medium">Message</label>
                <textarea
                  rows={4}
                  id="contact-message"
                    name="message"
                    value={form.message}
                  onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                  className="contact-input contact-message"
                  placeholder="Tell us more..."
                  required
                />
              </div>
              <Button type="submit" disabled={submitting} className="landing-primary-cta contact-submit">
                {submitting ? <>Sending... <LoaderCircle className="animate-spin" /></> : <>Send message <ArrowRight /></>}
              </Button>
            </form>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
