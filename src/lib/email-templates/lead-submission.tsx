import React from "react";
import { Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { ActionRow, DetailList, EmailShell, styles } from "./_layout";

interface Props {
  businessName?: string;
  name?: string;
  email?: string;
  phone?: string;
  preferredTime?: string;
  answers?: { question: string; answer: string }[];
}

const Email = ({
  businessName = "",
  name = "",
  email = "",
  phone = "",
  preferredTime = "",
  answers = [],
}: Props) => (
  <EmailShell
    preview={`New lead${name ? ` from ${name}` : ""}`}
    brandColor="#0a0a0a"
    businessName={businessName || "Skedjual"}
    title="New lead."
    subtitle={`${name || "Someone"} filled in the lead form on ${businessName ? `${businessName}'s` : "your"} booking page.`}
    footer={
      <Text style={styles.footer}>Reply to this email to contact {name || "them"} directly.</Text>
    }
  >
    <DetailList
      items={[
        ["Name", name || "—"],
        ["Email", email || "—"],
        ["Phone", phone],
        ["Preferred time", preferredTime],
        ...answers.map((a): [string, string] => [a.question, a.answer || "—"]),
      ]}
    />
    <ActionRow
      color="#0a0a0a"
      primary={email ? { href: `mailto:${email}`, label: `Email ${name || "lead"}` } : undefined}
    />
  </EmailShell>
);

export const template = {
  component: Email,
  subject: (d: Record<string, any>) => `New lead${d?.name ? `: ${d.name}` : ""}`,
  displayName: "Lead form request",
  previewData: {
    businessName: "Glow Studio",
    name: "Jane Doe",
    email: "jane@example.com",
    phone: "+20 100 000 0000",
    preferredTime: "Mon, Jan 5 · 2:00 PM",
    answers: [
      { question: "Company", answer: "Acme" },
      { question: "Team size", answer: "11-50" },
    ],
  },
} satisfies TemplateEntry;
