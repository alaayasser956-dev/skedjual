import React from "react";
import { Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { ActionRow, DetailList, EmailShell, styles } from "./_layout";

interface Props {
  businessName?: string;
  fullName?: string;
  email?: string;
}

const Email = ({
  businessName = "New business",
  fullName = "Not provided",
  email = "Not provided",
}: Props) => (
  <EmailShell
    preview={`${businessName} has requested access to Skedjual.`}
    brandColor="#0a0a0a"
    businessName="Skedjual"
    title="New access request."
    subtitle={`${businessName} signed up and is waiting for your approval.`}
    footer={<Text style={styles.footer}>Skedjual admin notification</Text>}
  >
    <DetailList
      items={[
        ["Business", businessName],
        ["Name", fullName],
        ["Email", email],
      ]}
    />
    <ActionRow
      color="#0a0a0a"
      primary={{ href: "https://skedjual.com/admin", label: "Review account" }}
    />
  </EmailShell>
);

export const template = {
  component: Email,
  subject: "New Skedjual access request",
  displayName: "New access request",
  previewData: { businessName: "The Studio", fullName: "Alex Morgan", email: "alex@example.com" },
} satisfies TemplateEntry;
