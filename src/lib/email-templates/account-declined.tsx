import React from "react";
import { Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { ActionRow, EmailShell, styles } from "./_layout";

const Email = ({ businessName = "your business" }: { businessName?: string }) => (
  <EmailShell
    preview="An update on your Skedjual request."
    brandColor="#0a0a0a"
    businessName="Skedjual"
    title="We can't open this account."
    subtitle={`Thanks for your interest in Skedjual. We're not able to approve the request for ${businessName}. If you think this is a mistake, get in touch.`}
    footer={<Text style={styles.footer}>You asked for a Skedjual account with this email address.</Text>}
  >
    <ActionRow color="#0a0a0a" primary={{ href: "https://skedjual.com/contact", label: "Contact us" }} />
  </EmailShell>
);

export const template = {
  component: Email,
  subject: "About your Skedjual request",
  displayName: "Account declined",
  previewData: { businessName: "The Studio" },
} satisfies TemplateEntry;
