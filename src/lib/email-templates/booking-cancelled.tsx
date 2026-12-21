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
  brandColor?: string;
  rebookUrl?: string;
}

const Email = ({
  businessName = "Skedjual",
  businessEmail,
  customerName,
  serviceName = "your appointment",
  dateText = "",
  timeText = "",
  bookingCode,
  brandColor,
  rebookUrl,
}: Props) => {
  const color = safeColor(brandColor);
  const first = customerName?.trim().split(/\s+/)[0];
  return (
    <EmailShell
      preview={`Your ${serviceName} booking with ${businessName} was cancelled`}
      brandColor={color}
      businessName={businessName}
      title="Booking cancelled."
      subtitle={`${first ? `${first}, your` : "Your"} booking with ${businessName} has been cancelled.${rebookUrl ? " You can pick a new time whenever you like." : ""}`}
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
        muted
      />
      <ActionRow
        color={color}
        primary={rebookUrl ? { href: rebookUrl, label: "Book a new time" } : undefined}
      />
      <ContactLine businessName={businessName} email={businessEmail} />
    </EmailShell>
  );
};

export const template = {
  component: Email,
  subject: (d: Record<string, any>) =>
    `Booking cancelled${d?.businessName ? ` — ${d.businessName}` : ""}`,
  displayName: "Booking cancellation",
  previewData: {
    businessName: "Acme Salon",
    businessEmail: "hello@acmesalon.com",
    customerName: "Jane",
    serviceName: "Haircut & Style",
    dateText: "Tuesday, June 10, 2026",
    timeText: "2:30 PM",
    bookingCode: "BK-A1B2C",
    rebookUrl: "https://skedjual.com/book/acme",
  },
} satisfies TemplateEntry;
