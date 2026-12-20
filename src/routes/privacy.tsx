import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — SKEDJUAL" },
      {
        name: "description",
        content: "Learn how SKEDJUAL collects, uses, protects, and retains business and customer data.",
      },
      { property: "og:title", content: "Privacy Policy — SKEDJUAL" },
      {
        property: "og:description",
        content: "Learn how SKEDJUAL collects, uses, protects, and retains business and customer data.",
      },
      { property: "og:type", content: "article" },
      { property: "og:url", content: "https://skedjual.com/privacy" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://skedjual.com/privacy" }],
  }),
  component: PrivacyPolicyPage,
});

function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-6 pb-20 pt-36 sm:pt-40">
        <header className="border-b border-border pb-10">
          <p className="text-sm font-medium text-accent">Legal</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">Privacy Policy — SKEDJUAL</h1>
          <p className="mt-4 text-sm text-muted-foreground">Effective date: September 17, 2026</p>
        </header>

        <article className="mt-10 space-y-10 text-base leading-7 text-muted-foreground">
          <div className="space-y-4">
            <p>
              SKEDJUAL (&quot;SKEDJUAL,&quot; &quot;we,&quot; &quot;us,&quot; or &quot;our&quot;) operates skedjual.com and the associated booking and client management platform (the &quot;Service&quot;), used by businesses of any kind that take bookings or appointments (&quot;Businesses&quot;) to manage scheduling, client records, and WhatsApp communications with their own customers (&quot;Customers&quot;).
            </p>
            <p>
              This Privacy Policy explains what data we collect, how we use it, and the rights available to Businesses and Customers. If you do not agree with this Policy, please do not use the Service.
            </p>
          </div>

          <PolicySection title="1. Who This Policy Covers">
            <p>
              SKEDJUAL is a B2B platform. Our direct customers are Businesses. Customers (the Business&apos;s own clients, whose bookings and details are entered into the platform) are generally not our direct customers — the Business controls that relationship. Where this Policy refers to &quot;you,&quot; it means whichever group the section applies to.
            </p>
            <p>
              Businesses are responsible for obtaining their Customers&apos; consent to have personal data entered into SKEDJUAL and to receive WhatsApp communications through it. SKEDJUAL acts as a data processor for Customer data on behalf of the Business, who acts as the data controller.
            </p>
          </PolicySection>

          <PolicySection title="2. Data We Collect">
            <p>
              <strong className="text-foreground">From Businesses (our direct customers):</strong> business name, contact details, account credentials, billing and payment information, and usage data.
            </p>
            <p>
              <strong className="text-foreground">From Customers (entered by Businesses into the platform):</strong> name and phone number, appointment/booking history, any notes a Business chooses to record about a booking, and WhatsApp message content related to booking confirmations and reminders.
            </p>
            <p>We do not independently collect Customer data outside of what Businesses input.</p>
          </PolicySection>

          <PolicySection title="3. How We Use Data">
            <p>
              We use this data to operate the booking and client management features, send WhatsApp booking confirmations and reminders via the Meta WhatsApp Cloud API, provide support to Businesses, improve and secure the Service, and comply with legal obligations. We do not sell personal data or use Customer data for advertising.
            </p>
          </PolicySection>

          <PolicySection title="4. Third Parties and Subprocessors">
            <p>
              We rely on subprocessors to operate the Service, including Supabase (database hosting and backend infrastructure), Meta&apos;s WhatsApp Cloud API (message delivery), and our payment processor (subscription billing). Each only receives the data necessary to perform its function.
            </p>
          </PolicySection>

          <PolicySection title="5. Legal Basis and Consent">
            <p>
              Where applicable law requires a legal basis (such as Egypt&apos;s Personal Data Protection Law No. 151 of 2020, or GDPR for EU-connected users), Business data is processed under contract via our Terms of Service, and Customer data is processed on the basis of consent obtained by the Business, and/or the Business&apos;s legitimate interest in managing its own bookings. Businesses must confirm, at signup, that they have the right to enter Customer data and to message Customers via WhatsApp in accordance with Meta&apos;s WhatsApp Business Policy.
            </p>
          </PolicySection>

          <PolicySection title="6. Data Retention">
            <p>
              We retain data for as long as a Business maintains an active account, plus a limited period afterward for backup, legal, and dispute-resolution purposes. Businesses may request deletion of their account and associated Customer data at any time.
            </p>
          </PolicySection>

          <PolicySection title="7. Security">
            <p>
              We apply reasonable technical safeguards, including Row Level Security on our Supabase database (so one Business&apos;s data cannot be accessed by another), restricted internal access to production data, and encrypted data transmission. No system is perfectly secure; we will notify affected Businesses without undue delay of any breach affecting their data.
            </p>
          </PolicySection>

          <PolicySection title="8. Your Rights">
            <p>
              Subject to applicable law, Businesses and Customers may request to access, correct, delete, or export their personal data. Customers should direct these requests to their Business in the first instance. Businesses may contact us directly through skedjual.com.
            </p>
          </PolicySection>

          <PolicySection title="9. International Data Transfers">
            <p>
              Our infrastructure providers may process data outside of Egypt. Where this occurs, we take reasonable steps to ensure an adequate level of protection consistent with applicable law.
            </p>
          </PolicySection>

          <PolicySection title="10. Children’s Data">
            <p>
              The Service is not directed at individuals under 18. Businesses should not enter Customer data for minors without appropriate parental/guardian consent as required by law.
            </p>
          </PolicySection>

          <PolicySection title="11. Cookies">
            <p>
              skedjual.com may use essential cookies to operate the website and, if applicable, analytics cookies to understand site usage.
            </p>
          </PolicySection>

          <PolicySection title="12. Changes to This Policy">
            <p>
              We may update this Policy from time to time. Material changes will be communicated to Businesses via email or an in-app notice.
            </p>
          </PolicySection>

          <PolicySection title="13. Contact Us">
            <p>
              Questions or requests regarding this Policy can be sent to SKEDJUAL through the contact details listed on skedjual.com.
            </p>
          </PolicySection>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}

function PolicySection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold text-foreground sm:text-2xl">{title}</h2>
      {children}
    </section>
  );
}