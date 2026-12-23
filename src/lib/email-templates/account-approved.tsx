import React from "react";
import { Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { ActionRow, DetailList, EmailShell, styles } from "./_layout";

interface Props {
  businessName?: string;
  email?: string;
}

const Email = ({ businessName = "Your business", email = "" }: Props) => (
  <EmailShell
    preview={`${businessName} can now take bookings on Skedjual.`}
    brandColor="#0a0a0a"
    businessName="Skedjual"
    title="You're in."
    subtitle={`${businessName} is approved. Sign in with the email and password you signed up with.`}
    footer={<Text style={styles.footer}>You asked for a Skedjual account with this email address.</Text>}
  >
    <DetailList
      items={[
        ["Sign in with", email],
        ["First", "Add your services and hours"],
        ["Then", "Share your booking link"],
      ]}
    />
    <ActionRow color="#0a0a0a" primary={{ href: "https://skedjual.com/login", label: "Sign in" }} />
  </EmailShell>
);

export const template = {
  component: Email,
  subject: "Your Skedjual account is ready",
  displayName: "Account approved",
  previewData: { businessName: "The Studio", email: "alex@example.com" },
} satisfies TemplateEntry;
