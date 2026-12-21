import React from "react";
import { Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { ActionRow, EmailShell, safeColor, styles } from "./_layout";

interface Props {
  businessName?: string;
  link?: string;
  brandColor?: string;
}

const Email = ({
  businessName = "your studio",
  link = "https://skedjual.com",
  brandColor,
}: Props) => {
  const color = safeColor(brandColor);
  return (
    <EmailShell
      preview={`Your classes at ${businessName}`}
      brandColor={color}
      businessName={businessName}
      title="Your classes."
      subtitle={`See your upcoming classes and remaining sessions at ${businessName}. You can also cancel or move a class from there.`}
      footer={
        <>
          <Text style={styles.footer}>
            This link works for 24 hours. Didn't ask for it? You can ignore this email.
          </Text>
          <Text style={styles.footer}>Powered by Skedjual</Text>
        </>
      }
    >
      <ActionRow color={color} primary={{ href: link, label: "View my classes" }} />
    </EmailShell>
  );
};

export const template = {
  component: Email,
  subject: (data: Record<string, any>) => `Your classes at ${data.businessName ?? "your studio"}`,
  displayName: "Studio: my classes link",
  previewData: { businessName: "Core Pilates", link: "https://skedjual.com/my-classes?t=example" },
} satisfies TemplateEntry;
