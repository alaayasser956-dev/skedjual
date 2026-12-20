import React from "react";
import {
  Body, Container, Head, Heading, Hr, Html, Img, Preview, Section, Text,
} from "@react-email/components";
import type { TemplateEntry } from "./registry";

interface Props {
  businessName?: string;
  customerName?: string;
  serviceName?: string;
  dateText?: string;
  timeText?: string;
  bookingCode?: string;
  ticketUrl?: string;
  qrImageUrl?: string;
  brandColor?: string;
}

const Email = ({
  businessName = "Skedjual",
  customerName,
  serviceName = "your appointment",
  dateText = "",
  timeText = "",
  bookingCode,
  ticketUrl,
  qrImageUrl,
  brandColor = "#111111",
}: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Reminder: {serviceName} with {businessName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={{ ...h1, color: brandColor }}>Appointment reminder</Heading>
        <Text style={text}>{customerName ? `Hi ${customerName},` : "Hi there,"}</Text>
        <Text style={text}>
          This is a friendly reminder of your upcoming appointment with{" "}
          <strong>{businessName}</strong>.
        </Text>

        <Section style={card}>
          <Row label="Service" value={serviceName} />
          {dateText && <Row label="Date" value={dateText} />}
          {timeText && <Row label="Time" value={timeText} />}
          {bookingCode && <Row label="Booking code" value={bookingCode} />}
        </Section>

        {qrImageUrl && (
          <Section style={{ textAlign: "center", marginTop: "24px" }}>
            <Text style={{ ...text, marginBottom: "12px" }}>Show this QR code on arrival:</Text>
            <Img src={qrImageUrl} alt="Booking QR code" width="220" height="220" style={qr} />
          </Section>
        )}

        {ticketUrl && (
          <Text style={{ ...text, textAlign: "center", marginTop: "16px" }}>
            View your ticket: <a href={ticketUrl} style={{ color: brandColor }}>{ticketUrl}</a>
          </Text>
        )}

        <Hr style={hr} />
        <Text style={footer}>See you soon. Reply to this email if you need to reschedule.</Text>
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
    `Reminder: ${d?.serviceName ?? "your appointment"}${d?.timeText ? ` at ${d.timeText}` : ""}`,
  displayName: "Booking reminder",
  previewData: {
    businessName: "Skedjual",
    customerName: "Jane",
    serviceName: "Haircut",
    dateText: "Tuesday, June 10, 2026",
    timeText: "2:30 PM",
    bookingCode: "BK-A1B2C",
  },
} satisfies TemplateEntry;

const main = { backgroundColor: "#ffffff", fontFamily: "Arial, sans-serif" };
const container = { padding: "24px", maxWidth: "560px" };
const h1 = { fontSize: "24px", margin: "0 0 16px" };
const text = { fontSize: "15px", lineHeight: "22px", color: "#222" };
const card = { padding: "16px", border: "1px solid #eee", borderRadius: "8px", marginTop: "16px" };
const row = { display: "flex", justifyContent: "space-between", padding: "6px 0" };
const rowLabel = { fontSize: "13px", color: "#666", margin: 0 };
const rowValue = { fontSize: "15px", color: "#111", margin: 0, fontWeight: 600 };
const qr = { border: "1px solid #eee", borderRadius: "8px" };
const hr = { borderColor: "#eee", margin: "24px 0 12px" };
const footer = { fontSize: "12px", color: "#888" };
