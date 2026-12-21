import React from "react";
import { Link, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { DetailList, EmailShell, PrimaryButton, safeColor, styles } from "./_layout";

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
      eyebrow={businessName}
      title={updated ? "Booking updated" : "New booking"}
      subtitle={`${who} · ${serviceName}`}
      footer={
        <Text style={styles.footer}>
          You're getting booking notifications for {businessName} from Skedjual.
        </Text>
      }
    >
      <Text style={styles.text}>
        {updated ? (
          <>
            <strong>{who}</strong> has a booking that was changed. Here are the latest details.
          </>
        ) : (
          <>
            <strong>{who}</strong> just booked <strong>{serviceName}</strong>
            {when ? <> for {when}</> : null}.
          </>
        )}
      </Text>

      <DetailList
        items={[
          ["Service", serviceName],
          ["Date", dateText],
          ["Time", timeText],
          ["Client", customerName || "—"],
          ["Email", customerEmail || "—"],
          ["Phone", customerPhone],
          ["Booking code", bookingCode],
        ]}
      />

      {notes && (
        <>
          <Text
            style={{
              ...styles.qrCaption,
              margin: "24px 0 6px",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              fontSize: "12px",
              fontWeight: 600,
            }}
          >
            Notes from the client
          </Text>
          <Text
            style={{
              ...styles.text,
              backgroundColor: "#f9fafb",
              borderLeft: `3px solid ${color}`,
              padding: "12px 16px",
              borderRadius: "6px",
              whiteSpace: "pre-wrap",
            }}
          >
            {notes}
          </Text>
        </>
      )}

      {dashboardUrl && (
        <PrimaryButton href={dashboardUrl} color={color}>
          Open in dashboard
        </PrimaryButton>
      )}
      {customerEmail && (
        <Text
          style={{ textAlign: "center", margin: "14px 0 0", fontSize: "14px", color: "#6b7280" }}
        >
          or{" "}
          <Link href={`mailto:${customerEmail}`} style={{ color: "#374151", fontWeight: 600 }}>
            email {customerName || "the client"}
          </Link>
        </Text>
      )}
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
    brandColor: "#4f46e5",
  },
} satisfies TemplateEntry;
