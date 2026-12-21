import React from "react";
import { Text } from "@react-email/components";
import { Ticket } from "./ticket";
import type { TemplateEntry } from "./registry";
import { ActionRow, ContactLine, EmailShell, safeColor, styles } from "./_layout";

interface Props {
  businessName?: string;
  businessEmail?: string;
  customerName?: string;
  serviceName?: string;
  dateText?: string;
  timeText?: string;
  /** e.g. "Jun", "10", "Tue" — drive the calendar tile; it falls back to dateText. */
  monthShort?: string;
  dayNumber?: string;
  weekdayShort?: string;
  durationMinutes?: number;
  bookingCode?: string;
  ticketUrl?: string;
  qrImageUrl?: string;
  brandColor?: string;
  locationAddress?: string;
  googleMapsUrl?: string;
  rescheduled?: boolean;
}

const Email = ({
  businessName = "Skedjual",
  businessEmail,
  customerName,
  serviceName = "your appointment",
  dateText = "",
  timeText = "",
  monthShort,
  dayNumber,
  weekdayShort,
  durationMinutes,
  bookingCode,
  ticketUrl,
  qrImageUrl,
  brandColor,
  locationAddress,
  googleMapsUrl,
  rescheduled = false,
}: Props) => {
  const color = safeColor(brandColor);
  const when = [dateText, timeText].filter(Boolean).join(" at ");
  const mapsHref =
    googleMapsUrl ||
    (locationAddress
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locationAddress)}`
      : "");
  const first = customerName?.trim().split(/\s+/)[0];

  return (
    <EmailShell
      preview={`${rescheduled ? "New time" : "Confirmed"}: ${serviceName}${when ? `, ${when}` : ""}`}
      brandColor={color}
      businessName={businessName}
      title={rescheduled ? "Your booking moved." : "You're booked."}
      subtitle={
        rescheduled
          ? `${first ? `${first}, here` : "Here"} are your new details with ${businessName}.`
          : `${first ? `${first}, your` : "Your"} spot with ${businessName} is confirmed. See you soon.`
      }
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
        durationMinutes={durationMinutes}
        location={locationAddress}
        monthShort={monthShort}
        dayNumber={dayNumber}
        weekdayShort={weekdayShort}
        bookingCode={bookingCode}
        qrImageUrl={qrImageUrl}
      />

      <ActionRow
        color={color}
        primary={ticketUrl ? { href: ticketUrl, label: "View booking" } : undefined}
        secondary={mapsHref ? { href: mapsHref, label: "Directions" } : undefined}
      />
      <ContactLine businessName={businessName} email={businessEmail} />
    </EmailShell>
  );
};

export const template = {
  component: Email,
  subject: (d: Record<string, any>) =>
    `${d?.rescheduled ? "Booking updated" : "Booking confirmed"}${d?.businessName ? ` — ${d.businessName}` : ""}`,
  displayName: "Booking confirmation",
  previewData: {
    businessName: "Acme Salon",
    businessEmail: "hello@acmesalon.com",
    customerName: "Jane Doe",
    serviceName: "Haircut & Style",
    dateText: "Tuesday, June 10, 2026",
    timeText: "2:30 PM",
    monthShort: "Jun",
    dayNumber: "10",
    weekdayShort: "Tue",
    durationMinutes: 45,
    bookingCode: "BK-A1B2C",
    ticketUrl: "https://skedjual.com/ticket?b=example",
    locationAddress: "Main branch, 12 Tahrir St, Cairo",
    brandColor: "#0a0a0a",
  },
} satisfies TemplateEntry;
