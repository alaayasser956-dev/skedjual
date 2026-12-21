export type BookingTemplate = "classic" | "prism";

export const BOOKING_TEMPLATES: { id: BookingTemplate; name: string; hint: string }[] = [
  { id: "classic", name: "Classic", hint: "Simple cards on your theme's soft background." },
  { id: "prism", name: "Prism", hint: "Frosted glass on a soft grey glow, with bouncy, playful taps. Made for phones." },
];

export function parseBookingTemplate(value: unknown): BookingTemplate {
  return value === "prism" ? value : "classic";
}
