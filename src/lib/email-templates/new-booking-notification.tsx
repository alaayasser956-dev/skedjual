import React from "react";
import { Section, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { ActionRow, DetailList, EmailShell, safeColor, styles } from "./_layout";

interface Props {
  businessName?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  serviceName?: string;
  dateText?: string;
  timeText?: string;
  bookingCode?: string;
  notes?: string;
  dashboardUrl?: string;
  brandColor?: string;
  updated?: boolean;
}

const Email = ({
  businessName = "your business",
  customerName = "",
  customerEmail = "",
  customerPhone = "",
  serviceName = "an appointment",
  dateText = "",
  timeText = "",
  bookingCode,
  notes,
  dashboardUrl,
  brandColor,
  updated = false,
}: Props) => {
  const color = safeColor(brandColor);
  const when = [dateText, timeText].filter(Boolean).join(" at ");
  const who = customerName || "A client";

  return (
    <EmailShell
      preview={`${updated ? "Booking updated" : "New booking"}: ${who}${when ? `, ${when}` : ""}`}
      brandColor={color}
      businessName={businessName}
      title={updated ? "Booking updated." : "New booking."}
      subtitle={
        updated
          ? `${who}'s ${serviceName} booking changed${when ? `. It's now ${when}` : ""}.`
          : `${who} booked ${serviceName}${when ? ` for ${when}` : ""}.`
      }
      footer={
        <Text style={styles.footer}>
          You're getting booking notifications for {businessName} from Skedjual.
        </Text>
      }
    >
      <DetailList
        items={[
          ["Client", customerName || "—"],
          ["Email", customerEmail || "—"],
          ["Phone", customerPhone],
          ["Service", serviceName],
          ["Date", dateText],
          ["Time", timeText],
          ["Booking code", bookingCode],
        ]}
      />

      {notes && (
        <Section style={notesBox}>
          <Text style={notesLabel}>Client note</Text>
          <Text style={notesText}>{notes}</Text>
        </Section>
      )}

      <ActionRow
        color={color}
        primary={dashboardUrl ? { href: dashboardUrl, label: "Open dashboard" } : undefined}
        secondary={
          customerEmail ? { href: `mailto:${customerEmail}`, label: "Email client" } : undefined
        }
      />
    </EmailShell>
  );
};

export const template = {
  component: Email,
  subject: (d: Record<string, any>) =>
    `${d?.updated ? "Booking updated" : "New booking"}${d?.customerName ? ` — ${d.customerName}` : ""}${d?.dateText ? ` (${d.dateText})` : ""}`,
  displayName: "New booking notification (business)",
  previewData: {
    businessName: "Acme Salon",
    customerName: "Jane Doe",
    customerEmail: "jane@example.com",
    customerPhone: "+1 555 123 4567",
    serviceName: "Haircut",
    dateText: "Tuesday, June 10, 2026",
    timeText: "2:30 PM",
    bookingCode: "BK-A1B2C",
    notes: "First time here, please allow a few extra minutes.",
    dashboardUrl: "https://skedjual.com/dashboard/bookings",
    brandColor: "#0a0a0a",
  },
} satisfies TemplateEntry;

const notesBox = {
  backgroundColor: "#f4f4f5",
  borderRadius: "14px",
  padding: "14px 18px",
  marginTop: "20px",
};
const notesLabel = {
  fontSize: "11px",
  letterSpacing: "0.1em",
  textTransform: "uppercase" as const,
  color: "#71717a",
  fontWeight: 600,
  margin: "0 0 4px",
};
const notesText = {
  fontSize: "14px",
  lineHeight: "22px",
  color: "#27272a",
  margin: 0,
  whiteSpace: "pre-wrap" as const,
};
