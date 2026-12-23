import React from "react";
import { Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { ActionRow, DetailList, EmailShell, safeColor, styles } from "./_layout";

interface Props {
  businessName?: string;
  name?: string;
  email?: string;
  link?: string;
  /** Already joined: this is a new password link, not an invitation. */
  joined?: boolean;
  validDays?: number;
}

const Email = ({ businessName = "Skedjual", name = "", email = "", link, joined = false, validDays = 7 }: Props) => {
  const color = safeColor();
  return (
    <EmailShell
      preview={joined ? `Choose a new password for ${businessName}` : `${businessName} invited you to Skedjual`}
      brandColor={color}
      businessName={businessName}
      title={joined ? "Choose a new password." : `Join ${businessName}.`}
      subtitle={
        joined
          ? `${businessName} sent you a link to choose a new password.`
          : `${name ? `Hi ${name}, ` : ""}${businessName} invited you to its team on Skedjual. Choose a password to get started.`
      }
      footer={<Text style={styles.footer}>If you weren't expecting this email, you can ignore it.</Text>}
    >
      <DetailList items={[["Sign in with", email], ["Link works for", `${validDays} days`]]} />
      <ActionRow color={color} primary={link ? { href: link, label: joined ? "Choose password" : "Accept invitation" } : undefined} />
    </EmailShell>
  );
};

export const template = {
  component: Email,
  subject: (d: Record<string, any>) => (d?.joined ? `Choose a new password for ${d?.businessName ?? "Skedjual"}` : `Join ${d?.businessName ?? "your team"} on Skedjual`),
  displayName: "Team invitation",
  previewData: { businessName: "Acme Salon", name: "Mona", email: "mona@example.com", link: "https://skedjual.com/join?t=example", joined: false, validDays: 7 },
} satisfies TemplateEntry;
