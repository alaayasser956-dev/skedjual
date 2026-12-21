import React from "react";
import { Img, Section, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { DetailList, EmailShell, PrimaryButton, SecondaryLink, safeColor, styles } from "./_layout";

interface Props {
  businessName?: string;
  customerName?: string;
  serviceName?: string;
  dateText?: string;
  timeText?: string;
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
  customerName,
  serviceName = "your appointment",
  dateText = "",
  timeText = "",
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

  return (
    <EmailShell
      preview={`${rescheduled ? "Your booking was moved" : "You're booked"}: ${serviceName}${when ? `, ${when}` : ""}`}
      brandColor={color}
      eyebrow={businessName}
      title={rescheduled ? "Your booking has been updated" : "You're booked!"}
      subtitle={when ? `${serviceName} · ${when}` : serviceName}
      footer={
        <>
          <Text style={styles.footer}>
            Need to change something? Just reply to this email and {businessName} will help.
          </Text>
          <Text style={styles.footer}>Booked with Skedjual</Text>
        </>
      }
    >
      <Text style={styles.text}>{customerName ? `Hi ${customerName},` : "Hi there,"}</Text>
      <Text style={styles.text}>
        {rescheduled ? (
          <>
            Your booking with <strong>{businessName}</strong> has been moved. Here are the new
            details.
          </>
        ) : (
          <>
            Thanks for booking with <strong>{businessName}</strong>. Your spot is confirmed and
            we're looking forward to seeing you.
          </>
        )}
      </Text>

      <DetailList
        items={[
          ["Service", serviceName],
          ["Date", dateText],
          ["Time", timeText],
          ["Duration", durationMinutes ? `${durationMinutes} min` : undefined],
          ["Location", locationAddress],
          ["Booking code", bookingCode],
        ]}
      />

      {ticketUrl && (
        <PrimaryButton href={ticketUrl} color={color}>
          View your booking
        </PrimaryButton>
      )}
      {mapsHref && (
        <SecondaryLink href={mapsHref} color={color}>
          Get directions →
        </SecondaryLink>
      )}

      {qrImageUrl && (
        <Section style={styles.qrBox}>
          <Text style={styles.qrCaption}>Show this code when you arrive</Text>
          <Img
            src={qrImageUrl}
            alt="Booking QR code"
            width="180"
            height="180"
            style={{ margin: "0 auto", display: "block" }}
          />
          {bookingCode && <Text style={styles.code}>{bookingCode}</Text>}
        </Section>
      )}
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
    customerName: "Jane",
    serviceName: "Haircut",
    dateText: "Tuesday, June 10, 2026",
    timeText: "2:30 PM",
    durationMinutes: 45,
    bookingCode: "BK-A1B2C",
    ticketUrl: "https://skedjual.com/ticket?b=example",
    locationAddress: "Main branch — 12 Tahrir St, Cairo",
    brandColor: "#4f46e5",
  },
} satisfies TemplateEntry;
