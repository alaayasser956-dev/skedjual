import React from "react";
import { Column, Img, Row, Section, Text } from "@react-email/components";
import { MONO } from "./_layout";
import { lengthLabel } from "@/lib/salon";

/** "Tuesday, June 10, 2026" -> { month: "Jun", day: "10", weekday: "Tue" }. */
export function tileFromDateText(dateText?: string) {
  const m = /^([A-Za-z]+),\s+([A-Za-z]+)\s+(\d{1,2}),\s+\d{4}$/.exec((dateText ?? "").trim());
  if (!m) return null;
  return { weekday: m[1].slice(0, 3), month: m[2].slice(0, 3), day: m[3] };
}

/**
 * Boarding-pass style booking card: calendar tile, service, time, location,
 * then a perforated stub with the booking code and QR. `muted` is the light,
 * struck-through version used for cancellations.
 */
export const Ticket = ({
  serviceName,
  dateText,
  timeText,
  durationMinutes,
  location,
  monthShort,
  dayNumber,
  weekdayShort,
  bookingCode,
  qrImageUrl,
  qrCaption = "Show this at check-in",
  muted = false,
}: {
  serviceName: string;
  dateText?: string;
  timeText?: string;
  durationMinutes?: number;
  location?: string;
  monthShort?: string;
  dayNumber?: string;
  weekdayShort?: string;
  bookingCode?: string;
  qrImageUrl?: string;
  qrCaption?: string;
  muted?: boolean;
}) => {
  const parsed = tileFromDateText(dateText);
  const month = monthShort || parsed?.month;
  const day = dayNumber || parsed?.day;
  const weekday = weekdayShort || parsed?.weekday;
  const hasTile = !!(month && day);
  const timeLine = [timeText, durationMinutes ? lengthLabel(durationMinutes) : ""]
    .filter(Boolean)
    .join("  ·  ");
  const c = muted ? light : dark;
  const strike = muted ? { textDecoration: "line-through" } : {};

  return (
    <Section
      style={{ ...ticket, backgroundColor: c.bg, border: muted ? "1px solid #ececee" : "none" }}
    >
      <Row>
        {hasTile && (
          <Column style={{ width: "76px", verticalAlign: "top", padding: "24px 0 22px 24px" }}>
            <div style={{ ...tile, backgroundColor: c.tileBg }}>
              <div style={{ ...tileMonth, color: muted ? "#a1a1aa" : "#d4d4d8" }}>{month}</div>
              <div style={{ ...tileDay, color: c.strong, ...strike }}>{day}</div>
              {weekday && <div style={tileWeekday}>{weekday}</div>}
            </div>
          </Column>
        )}
        <Column
          style={{
            verticalAlign: "top",
            padding: hasTile ? "24px 24px 22px 18px" : "24px 24px 22px",
          }}
        >
          <Text style={{ ...tService, color: c.strong }}>{serviceName}</Text>
          {!hasTile && dateText && (
            <Text style={{ ...tLine, color: c.body, ...strike }}>{dateText}</Text>
          )}
          {timeLine && <Text style={{ ...tLine, color: c.body, ...strike }}>{timeLine}</Text>}
          {location && <Text style={tMuted}>{location}</Text>}
        </Column>
      </Row>

      {(bookingCode || qrImageUrl) && (
        <>
          <Row>
            <Column style={{ padding: "0 24px" }}>
              <div style={{ ...perforation, borderTopColor: c.perf }} />
            </Column>
          </Row>
          <Row>
            <Column style={{ verticalAlign: "middle", padding: "20px 12px 24px 24px" }}>
              {bookingCode && (
                <>
                  <Text style={tLabel}>Booking code</Text>
                  <Text style={{ ...tCode, color: c.strong }}>{bookingCode}</Text>
                </>
              )}
              {qrImageUrl && <Text style={{ ...tMuted, marginTop: "10px" }}>{qrCaption}</Text>}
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
  );
};

const dark = {
  bg: "#0a0a0a",
  tileBg: "#1f1f23",
  strong: "#ffffff",
  body: "#e4e4e7",
  perf: "#3f3f46",
};
const light = {
  bg: "#fafafa",
  tileBg: "#f0f0f2",
  strong: "#71717a",
  body: "#71717a",
  perf: "#e4e4e7",
};

const ticket = { borderRadius: "20px", marginTop: "32px" };
const tile = {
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
  lineHeight: "14px",
};
const tileDay = { fontSize: "28px", fontWeight: 700, lineHeight: "32px", letterSpacing: "-0.02em" };
const tileWeekday = { fontSize: "11px", color: "#a1a1aa", lineHeight: "14px" };
const tService = {
  fontSize: "18px",
  lineHeight: "24px",
  fontWeight: 600,
  margin: "2px 0 6px",
  letterSpacing: "-0.01em",
};
const tLine = { fontSize: "15px", lineHeight: "22px", margin: "0 0 4px" };
const tMuted = { fontSize: "13px", lineHeight: "20px", color: "#a1a1aa", margin: "0" };
const tLabel = {
  fontSize: "11px",
  letterSpacing: "0.1em",
  textTransform: "uppercase" as const,
  color: "#71717a",
  margin: "0 0 4px",
  fontWeight: 600,
};
const tCode = { fontSize: "20px", fontFamily: MONO, letterSpacing: "0.06em", margin: 0 };
const perforation = { borderTop: "1px dashed", height: "1px", lineHeight: "1px", fontSize: "1px" };
const qrFrame = { backgroundColor: "#ffffff", borderRadius: "12px", padding: "6px", width: "96px" };
