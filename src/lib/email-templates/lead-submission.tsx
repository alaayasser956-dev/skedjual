import React from "react";
import { Body, Container, Head, Heading, Hr, Html, Preview, Section, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";

interface Props {
  businessName?: string;
  name?: string;
  email?: string;
  phone?: string;
  preferredTime?: string;
  answers?: { question: string; answer: string }[];
}

const Email = ({ businessName = "", name = "", email = "", phone = "", preferredTime = "", answers = [] }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>New lead{name ? ` from ${name}` : ""}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>New lead request</Heading>
        <Text style={text}>
          Someone filled in the lead form on {businessName ? `${businessName}'s` : "your"} booking page.
        </Text>
        <Section style={card}>
          <Row label="Name" value={name || "—"} />
          <Row label="Email" value={email || "—"} />
          {phone ? <Row label="Phone" value={phone} /> : null}
          {preferredTime ? <Row label="Preferred meeting time" value={preferredTime} /> : null}
        </Section>
        {answers.length > 0 ? (
          <Section style={{ ...card, marginTop: "12px" }}>
            {answers.map((a, i) => (
              <Row key={i} label={a.question} value={a.answer} />
            ))}
          </Section>
        ) : null}
        <Hr style={hr} />
        <Text style={footer}>Reply to this email to contact {name || "them"} directly.</Text>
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
  subject: (d: Record<string, any>) => `New lead${d?.name ? `: ${d.name}` : ""}`,
  displayName: "Lead form request",
  previewData: {
    businessName: "Glow Studio",
    name: "Jane Doe",
    email: "jane@example.com",
    phone: "+20 100 000 0000",
    preferredTime: "Mon, Jan 5 · 2:00 PM",
    answers: [{ question: "Company", answer: "Acme" }, { question: "Team size", answer: "11-50" }],
  },
} satisfies TemplateEntry;

const main = { backgroundColor: "#ffffff", fontFamily: "Arial, sans-serif" };
const container = { padding: "24px", maxWidth: "560px" };
const h1 = { fontSize: "24px", margin: "0 0 16px", color: "#111" };
const text = { fontSize: "15px", lineHeight: "22px", color: "#222" };
const card = { padding: "16px", border: "1px solid #eee", borderRadius: "8px", marginTop: "16px" };
const row = { padding: "6px 0" };
const rowLabel = { fontSize: "13px", color: "#666", margin: 0 };
const rowValue = { fontSize: "15px", color: "#111", margin: 0, fontWeight: 600, whiteSpace: "pre-wrap" as const };
const hr = { borderColor: "#eee", margin: "24px 0 12px" };
const footer = { fontSize: "12px", color: "#888" };
