export type BookingTemplate = "classic" | "glass" | "editorial" | "aurora";

export const BOOKING_TEMPLATES: { id: BookingTemplate; name: string; hint: string }[] = [
  { id: "classic", name: "Classic", hint: "Simple cards on your theme's soft background." },
  { id: "glass", name: "Glass Bento", hint: "Frosted glass panels, a soft glow in your brand color and springy cards." },
  { id: "editorial", name: "Editorial", hint: "Airy and minimal: serif headings, thin lines and gentle fade-ins." },
  { id: "aurora", name: "Aurora", hint: "A slowly drifting color glow behind rounded, friendly cards." },
];

export function parseBookingTemplate(value: unknown): BookingTemplate {
  return value === "glass" || value === "editorial" || value === "aurora" ? value : "classic";
}

const HEX_RE = /^#([0-9a-f]{6})$/i;

/** Inline CSS variables that recolor a template with the business brand color. */
export function brandStyleVars(brand: string | null | undefined): Record<string, string> {
  if (!brand || !HEX_RE.test(brand)) return {};
  const n = parseInt(brand.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return {
    "--tpl-brand": brand,
    "--primary": brand,
    "--primary-foreground": lum > 0.6 ? "#111111" : "#ffffff",
    "--gradient-primary": `linear-gradient(135deg, ${brand}, color-mix(in oklab, ${brand} 70%, white))`,
    "--shadow-glow": `0 12px 40px -12px color-mix(in oklab, ${brand} 60%, transparent)`,
  };
}
