import { useEffect, useRef } from "react";
import QRCode from "qrcode";

interface Props {
  value: string;
  size?: number;
  className?: string;
}

export function BookingQRCode({ value, size = 220, className }: Props) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    QRCode.toCanvas(ref.current, value, {
      width: size,
      margin: 1,
      color: { dark: "#000000", light: "#ffffff" },
      errorCorrectionLevel: "M",
    }).catch(() => {});
  }, [value, size]);

  return <canvas ref={ref} className={className} aria-label="Booking QR code" />;
}

export function encodeBookingQR(bookingId: string, token: string) {
  return `slottr://check-in/${bookingId}/${token}`;
}

export function decodeBookingQR(raw: string): { bookingId: string; token: string } | null {
  const trimmed = raw.trim();
  const m = trimmed.match(/^slottr:\/\/check-in\/([0-9a-f-]{16,})\/([0-9a-f]+)$/i);
  if (m) return { bookingId: m[1], token: m[2] };
  // Fallback: accept bare "<uuid>|<token>" or JSON
  const pipe = trimmed.match(/^([0-9a-f-]{16,})\|([0-9a-f]+)$/i);
  if (pipe) return { bookingId: pipe[1], token: pipe[2] };
  try {
    const json = JSON.parse(trimmed);
    if (json?.bookingId && json?.token) return { bookingId: String(json.bookingId), token: String(json.token) };
  } catch {
    /* ignore */
  }
  return null;
}
