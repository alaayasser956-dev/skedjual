import React from "react";
import { Body, Container, Head, Heading, Hr, Html, Preview, Section, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";

interface Props {
  name?: string;
  email?: string;
  subject?: string;
  message?: string;
}

const Email = ({ name = "", email = "", subject = "", message = "" }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>New contact message{name ? ` from ${name}` : ""}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>New contact message</Heading>
        <Text style={text}>Someone just sent a message through the Skedjual contact form.</Text>

        <Section style={card}>
          <Row label="Name" value={name || "—"} />
          <Row label="Email" value={email || "—"} />
          <Row label="Subject" value={subject || "—"} />
        </Section>

        <Section style={{ marginTop: "16px" }}>
          <Text style={rowLabel}>Message</Text>
          <Text style={{ ...text, whiteSpace: "pre-wrap" }}>{message || "—"}</Text>
        </Section>

        <Hr style={hr} />
        <Text style={footer}>Reply directly to {email || "the sender"} to respond.</Text>
      </Container>
    </Body>
  </Html>
);

const Row = ({ label, value }: { label: string; value: string }) => (
  <Section style={row}>
    <Text style={rowLabel}>{label}</Text>
    <Text style={rowValue}>{value}</Text>
  </Section>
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

const main = { backgroundColor: "#ffffff", fontFamily: "Arial, sans-serif" };
const container = { padding: "24px", maxWidth: "560px" };
const h1 = { fontSize: "24px", margin: "0 0 16px", color: "#111" };
const text = { fontSize: "15px", lineHeight: "22px", color: "#222" };
const card = { padding: "16px", border: "1px solid #eee", borderRadius: "8px", marginTop: "16px" };
const row = { padding: "6px 0" };
const rowLabel = { fontSize: "13px", color: "#666", margin: 0 };
const rowValue = { fontSize: "15px", color: "#111", margin: 0, fontWeight: 600 };
const hr = { borderColor: "#eee", margin: "24px 0 12px" };
const footer = { fontSize: "12px", color: "#888" };
