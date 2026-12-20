import React from "react";
import {
  Body, Container, Head, Heading, Hr, Html, Preview, Section, Text,
} from "@react-email/components";
import type { TemplateEntry } from "./registry";

interface Props {
  businessName?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  serviceName?: string;
  staffName?: string;
  locationName?: string;
  dateText?: string;
  timeText?: string;
  bookingCode?: string;
  cancelledBy?: string;
  dashboardUrl?: string;
  brandColor?: string;
}

const Email = ({
  businessName = "your business",
  customerName = "",
  customerEmail = "",
  customerPhone = "",
  serviceName = "an appointment",
  staffName = "",
  locationName = "",
  dateText = "",
  timeText = "",
  bookingCode,
  cancelledBy = "the client",
  dashboardUrl,
  brandColor = "#111111",
}: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Booking cancelled{customerName ? ` — ${customerName}` : ""}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={{ ...h1, color: brandColor }}>Booking cancelled</Heading>
        <Text style={text}>
          A booking on <strong>{businessName}</strong> was cancelled by {cancelledBy}.
        </Text>

        <Section style={card}>
          <Row label="Client" value={customerName || "—"} />
          <Row label="Email" value={customerEmail || "—"} />
          {customerPhone && <Row label="Phone" value={customerPhone} />}
          <Row label="Service" value={serviceName} />
          {staffName && <Row label="With" value={staffName} />}
          {locationName && <Row label="Location" value={locationName} />}
          {dateText && <Row label="Date" value={dateText} />}
          {timeText && <Row label="Time" value={timeText} />}
          {bookingCode && <Row label="Booking code" value={bookingCode} />}
        </Section>

        {dashboardUrl && (
          <Text style={{ ...text, textAlign: "center", marginTop: "20px" }}>
            <a href={dashboardUrl} style={{ color: brandColor, fontWeight: 600 }}>
              Open dashboard →
            </a>
          </Text>
        )}

        <Hr style={hr} />
        <Text style={footer}>
          This slot is now free again on {businessName}.
        </Text>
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
    `Booking cancelled${d?.customerName ? ` — ${d.customerName}` : ""}${d?.dateText ? ` (${d.dateText})` : ""}`,
  displayName: "Booking cancelled (business)",
  previewData: {
    businessName: "Acme Salon",
    customerName: "Jane Doe",
    customerEmail: "jane@example.com",
    customerPhone: "+20 100 123 4567",
    serviceName: "Haircut",
    staffName: "Sam",
    locationName: "Downtown",
    dateText: "Tuesday, June 10, 2026",
    timeText: "2:30 PM",
    bookingCode: "BK-A1B2C",
    cancelledBy: "the client",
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
const hr = { borderColor: "#eee", margin: "24px 0 12px" };
const footer = { fontSize: "12px", color: "#888" };
