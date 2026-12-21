import React from "react";
import { Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { ActionRow, DetailList, EmailShell, safeColor, styles } from "./_layout";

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
  brandColor,
}: Props) => {
  const color = safeColor(brandColor);
  const who = customerName || "A client";
  const when = [dateText, timeText].filter(Boolean).join(" at ");
  return (
    <EmailShell
      preview={`Cancelled: ${who}${when ? `, ${when}` : ""}`}
      brandColor={color}
      businessName={businessName}
      title="Booking cancelled."
      subtitle={`${who}'s ${serviceName}${when ? ` on ${when}` : ""} was cancelled by ${cancelledBy}. The slot is free again.`}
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
          ["With", staffName],
          ["Location", locationName],
          ["Date", dateText],
          ["Time", timeText],
          ["Booking code", bookingCode],
        ]}
      />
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
    dashboardUrl: "https://skedjual.com/dashboard/bookings",
  },
} satisfies TemplateEntry;
