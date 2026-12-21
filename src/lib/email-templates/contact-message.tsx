import React from "react";
import { Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { ActionRow, DetailList, EmailShell, NoteBox, styles } from "./_layout";

interface Props {
  name?: string;
  email?: string;
  subject?: string;
  message?: string;
}

const Email = ({ name = "", email = "", subject = "", message = "" }: Props) => (
  <EmailShell
    preview={`New message${name ? ` from ${name}` : ""}${subject ? `: ${subject}` : ""}`}
    brandColor="#0a0a0a"
    businessName="Skedjual"
    title="New message."
    subtitle={`${name || "Someone"} wrote in through the Skedjual contact form.`}
    footer={
      <Text style={styles.footer}>Reply to this email to answer {name || "them"} directly.</Text>
    }
  >
    <DetailList
      items={[
        ["Name", name || "—"],
        ["Email", email || "—"],
        ["Subject", subject || "—"],
      ]}
    />
    <NoteBox label="Message">{message || "—"}</NoteBox>
    <ActionRow
      color="#0a0a0a"
      primary={
        email ? { href: `mailto:${email}`, label: `Reply to ${name || "sender"}` } : undefined
      }
    />
  </EmailShell>
);

export const template = {
  component: Email,
  subject: (d: Record<string, any>) =>
    `Contact form: ${d?.subject || "New message"}${d?.name ? ` — ${d.name}` : ""}`,
  displayName: "Contact form message",
  to: "alaayasser115@yahoo.com",
  previewData: {
    name: "Jane Doe",
    email: "jane@example.com",
    subject: "Question about pricing",
    message: "Hi! I'd like to learn more about your plans.",
  },
} satisfies TemplateEntry;
