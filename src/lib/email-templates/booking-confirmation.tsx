import React from "react";
import { Column, Img, Row, Section, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";
import { ActionRow, EmailShell, MONO, safeColor, styles } from "./_layout";

interface Props {
  businessName?: string;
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
  const timeLine = [timeText, durationMinutes ? `${durationMinutes} min` : ""]
    .filter(Boolean)
    .join("  ·  ");
  const hasTile = !!(monthShort && dayNumber);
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
          <Text style={styles.footer}>Need to change something? Just reply to this email.</Text>
          <Text style={styles.footer}>Booked with Skedjual</Text>
        </>
      }
    >
      <Section style={ticket}>
        <Row>
          {hasTile && (
            <Column style={{ width: "76px", verticalAlign: "top", padding: "24px 0 22px 24px" }}>
              <div style={tile}>
                <div style={tileMonth}>{monthShort}</div>
                <div style={tileDay}>{dayNumber}</div>
                {weekdayShort && <div style={tileWeekday}>{weekdayShort}</div>}
              </div>
            </Column>
          )}
          <Column
            style={{
              verticalAlign: "top",
              padding: hasTile ? "24px 24px 22px 18px" : "24px 24px 22px",
            }}
          >
            <Text style={tService}>{serviceName}</Text>
            {!hasTile && dateText && <Text style={tLine}>{dateText}</Text>}
            {timeLine && <Text style={tLine}>{timeLine}</Text>}
            {locationAddress && <Text style={tMuted}>{locationAddress}</Text>}
          </Column>
        </Row>

        {(bookingCode || qrImageUrl) && (
          <>
            <Row>
              <Column style={{ padding: "0 24px" }}>
                <div style={perforation} />
              </Column>
            </Row>
            <Row>
              <Column style={{ verticalAlign: "middle", padding: "20px 12px 24px 24px" }}>
                {bookingCode && (
                  <>
                    <Text style={tLabel}>Booking code</Text>
                    <Text style={tCode}>{bookingCode}</Text>
                  </>
                )}
                {qrImageUrl && (
                  <Text style={{ ...tMuted, marginTop: "10px" }}>Show this at check-in</Text>
                )}
              </Column>
              {qrImageUrl && (
                <Column
                  style={{ width: "120px", verticalAlign: "middle", padding: "20px 24px 24px 0" }}
                >
                  <div style={qrFrame}>
                    <Img
                      src={qrImageUrl}
                      alt="Booking QR code"
                      width="96"
                      height="96"
                      style={{ display: "block" }}
                    />
                  </div>
                </Column>
              )}
            </Row>
          </>
        )}
      </Section>

      <ActionRow
        color={color}
        primary={ticketUrl ? { href: ticketUrl, label: "View booking" } : undefined}
        secondary={mapsHref ? { href: mapsHref, label: "Directions" } : undefined}
      />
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

const ticket = {
  backgroundColor: "#0a0a0a",
  borderRadius: "20px",
  marginTop: "32px",
};
const tile = {
  backgroundColor: "#1f1f23",
  borderRadius: "14px",
  textAlign: "center" as const,
  padding: "10px 0 9px",
  width: "60px",
};
const tileMonth = {
  fontSize: "11px",
  fontWeight: 600,
  letterSpacing: "0.1em",
  textTransform: "uppercase" as const,
  color: "#f87171",
  lineHeight: "14px",
};
const tileDay = {
  fontSize: "28px",
  fontWeight: 700,
  color: "#ffffff",
  lineHeight: "32px",
  letterSpacing: "-0.02em",
};
const tileWeekday = { fontSize: "11px", color: "#a1a1aa", lineHeight: "14px" };
const tService = {
  fontSize: "18px",
  lineHeight: "24px",
  fontWeight: 600,
  color: "#ffffff",
  margin: "2px 0 6px",
  letterSpacing: "-0.01em",
};
const tLine = { fontSize: "15px", lineHeight: "22px", color: "#e4e4e7", margin: "0 0 4px" };
const tMuted = { fontSize: "13px", lineHeight: "20px", color: "#a1a1aa", margin: "0" };
const tLabel = {
  fontSize: "11px",
  letterSpacing: "0.1em",
  textTransform: "uppercase" as const,
  color: "#71717a",
  margin: "0 0 4px",
  fontWeight: 600,
};
const tCode = {
  fontSize: "20px",
  fontFamily: MONO,
  color: "#ffffff",
  letterSpacing: "0.06em",
  margin: 0,
};
const perforation = {
  borderTop: "1px dashed #3f3f46",
  height: "1px",
  lineHeight: "1px",
  fontSize: "1px",
};
const qrFrame = { backgroundColor: "#ffffff", borderRadius: "12px", padding: "6px", width: "96px" };
