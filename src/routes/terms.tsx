import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — SKEDJUAL" },
      {
        name: "description",
        content: "Read the terms governing access to and use of the SKEDJUAL booking and client management platform.",
      },
      { property: "og:title", content: "Terms of Service — SKEDJUAL" },
      {
        property: "og:description",
        content: "Read the terms governing access to and use of the SKEDJUAL booking and client management platform.",
      },
      { property: "og:type", content: "article" },
      { property: "og:url", content: "https://skedjual.com/terms" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://skedjual.com/terms" }],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-6 pb-20 pt-36 sm:pt-40">
        <header className="border-b border-border pb-10">
          <p className="text-sm font-medium text-accent">Legal</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">Terms of Service — SKEDJUAL</h1>
          <p className="mt-4 text-sm text-muted-foreground">Effective date: September 17, 2026</p>
        </header>

        <article className="mt-10 space-y-10 text-base leading-7 text-muted-foreground">
          <p>
            These Terms of Service (&quot;Terms&quot;) govern access to and use of skedjual.com and the SKEDJUAL booking and client management platform (the &quot;Service&quot;), operated by SKEDJUAL (&quot;we,&quot; &quot;us&quot;). By creating an account or using the Service, the entity or person doing so (&quot;Business,&quot; &quot;you&quot;) agrees to these Terms.
          </p>

          <TermsSection title="1. Description of Service">
            <p>
              SKEDJUAL provides booking, scheduling, and client management tools for any booking-based business, including WhatsApp-based appointment confirmations and reminders sent via the Meta WhatsApp Cloud API.
            </p>
          </TermsSection>

          <TermsSection title="2. Eligibility and Accounts">
            <p>
              The Service is intended for use by registered businesses, not individual consumers booking for personal use. You must provide accurate information when creating an account and are responsible for maintaining the confidentiality of your login credentials and for all activity under your account.
            </p>
          </TermsSection>

          <TermsSection title="3. Business Responsibilities (Important)">
            <p>As the party that enters Customer data into the Service, you agree that:</p>
            <ul className="list-disc space-y-3 pl-6 marker:text-accent">
              <li>You are the data controller for any Customer personal data you enter into SKEDJUAL. SKEDJUAL acts only as a data processor on your behalf.</li>
              <li>You are responsible for obtaining valid consent from your Customers before entering their data into the platform and before sending them WhatsApp messages through it, in compliance with applicable data protection law and Meta&apos;s WhatsApp Business Policy.</li>
              <li>You are responsible for the accuracy of the data you enter and for honoring any data subject request your Customers make to you directly.</li>
              <li>You will not use the Service to send unsolicited, misleading, or non-transactional marketing messages via WhatsApp unless you have obtained the consent WhatsApp&apos;s policies require for that purpose.</li>
              <li>SKEDJUAL is not liable for a Business&apos;s failure to obtain proper consent from its Customers, or for a Business&apos;s misuse of Customer data outside the intended scheduling/communication purpose of the Service.</li>
            </ul>
          </TermsSection>

          <TermsSection title="4. Acceptable Use">
            <p>
              You agree not to use the Service for any unlawful purpose, attempt to access another Business&apos;s data or bypass security controls, reverse-engineer, scrape, or resell the Service without authorization, or use the WhatsApp integration in violation of Meta&apos;s Business or Commerce Policy.
            </p>
          </TermsSection>

          <TermsSection title="5. Fees and Payment">
            <p>
              Access to certain features requires a paid subscription. Fees, billing cycles, and any add-on modules will be presented at signup or upon purchase. Fees are non-refundable except as required by law or expressly stated otherwise. We may change pricing with reasonable advance notice.
            </p>
          </TermsSection>

          <TermsSection title="6. Data Ownership">
            <p>
              Businesses retain ownership of the Customer data they enter into the Service. SKEDJUAL retains ownership of the platform, its software, and any aggregated or anonymized data derived from Service usage that does not identify any individual Business or Customer. Upon termination, Businesses may request export of their data within 30 days before it is deleted from our systems.
            </p>
          </TermsSection>

          <TermsSection title="7. Intellectual Property">
            <p>
              The Service, including its design, code, and branding, is owned by SKEDJUAL and protected by applicable intellectual property law.
            </p>
          </TermsSection>

          <TermsSection title="8. Third-Party Services">
            <p>
              The Service relies on third-party infrastructure, including Supabase (hosting) and Meta&apos;s WhatsApp Cloud API (messaging). SKEDJUAL is not responsible for outages, policy changes, or interruptions caused by these third parties, though we will make reasonable efforts to notify Businesses of material impacts.
            </p>
          </TermsSection>

          <TermsSection title="9. Termination">
            <p>
              We may suspend or terminate access for violation of these Terms, non-payment, or misuse that risks the security or data of other Businesses. Businesses may terminate their account at any time; certain obligations survive termination.
            </p>
          </TermsSection>

          <TermsSection title="10. Disclaimers">
            <p>
              The Service is provided &quot;as is&quot; and &quot;as available.&quot; We do not guarantee uninterrupted or error-free operation, and make no warranty regarding the accuracy of data entered by Businesses or their Customers.
            </p>
          </TermsSection>

          <TermsSection title="11. Limitation of Liability">
            <p>
              To the maximum extent permitted by law, SKEDJUAL&apos;s total liability arising out of the Service shall not exceed the fees paid by the Business in the 3 months preceding the claim. We are not liable for indirect, incidental, or consequential damages, including loss of business, data, or reputation.
            </p>
          </TermsSection>

          <TermsSection title="12. Indemnification">
            <p>
              You agree to indemnify and hold SKEDJUAL harmless from claims, damages, or expenses arising from your breach of these Terms, your violation of applicable data protection law, or your failure to obtain proper Customer consent.
            </p>
          </TermsSection>

          <TermsSection title="13. Governing Law">
            <p>
              These Terms are governed by the laws of the Arab Republic of Egypt, without regard to conflict-of-law principles. Disputes are subject to the exclusive jurisdiction of the competent courts of Egypt, unless mandatory local law where a Business is based requires otherwise.
            </p>
          </TermsSection>

          <TermsSection title="14. Changes to These Terms">
            <p>
              We may update these Terms from time to time. Material changes will be communicated via email or in-app notice.
            </p>
          </TermsSection>

          <TermsSection title="15. Contact">
            <p>You can reach SKEDJUAL through the contact details listed on skedjual.com.</p>
          </TermsSection>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}

function TermsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold text-foreground sm:text-2xl">{title}</h2>
      {children}
    </section>
  );
}