import React from "react";
import { Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { ActionRow, ContactLine, EmailShell, safeColor, styles } from "./_layout";
import { Ticket } from "./ticket";

interface Props {
  businessName?: string;
  businessEmail?: string;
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
  businessEmail,
  customerName,
  serviceName = "your appointment",
  dateText = "",
  timeText = "",
  bookingCode,
  ticketUrl,
  qrImageUrl,
  brandColor,
}: Props) => {
  const color = safeColor(brandColor);
  const first = customerName?.trim().split(/\s+/)[0];
  const when = [dateText, timeText].filter(Boolean).join(" at ");
  return (
    <EmailShell
      preview={`Reminder: ${serviceName}${when ? `, ${when}` : ""} with ${businessName}`}
      brandColor={color}
      businessName={businessName}
      title="See you soon."
      subtitle={`${first ? `${first}, just` : "Just"} a reminder of your upcoming booking with ${businessName}.`}
      footer={
        <>
          <Text style={styles.footer}>Booked with Skedjual</Text>
        </>
      }
    >
      <Ticket
        serviceName={serviceName}
        dateText={dateText}
        timeText={timeText}
        bookingCode={bookingCode}
        qrImageUrl={qrImageUrl}
      />
      <ActionRow
        color={color}
        primary={ticketUrl ? { href: ticketUrl, label: "View booking" } : undefined}
      />
      <ContactLine businessName={businessName} email={businessEmail} />
    </EmailShell>
  );
};

export const template = {
  component: Email,
  subject: (d: Record<string, any>) =>
    `Reminder: ${d?.serviceName ?? "your appointment"}${d?.timeText ? ` at ${d.timeText}` : ""}`,
  displayName: "Booking reminder",
  previewData: {
    businessName: "Acme Salon",
    businessEmail: "hello@acmesalon.com",
    customerName: "Jane",
    serviceName: "Haircut & Style",
    dateText: "Tuesday, June 10, 2026",
    timeText: "2:30 PM",
    bookingCode: "BK-A1B2C",
    ticketUrl: "https://skedjual.com/ticket?b=example",
  },
} satisfies TemplateEntry;
