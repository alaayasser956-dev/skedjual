/** Date and time lines for an email, on the business's clock. A service without a time or date leaves that line empty. */
export function bookingWhen(start: Date, timeZone: string, service?: { has_time?: boolean | null; has_schedule?: boolean | null } | null) {
  const dated = service?.has_schedule !== false;
  return {
    dateText: dated ? start.toLocaleDateString("en-US", { timeZone, weekday: "long", year: "numeric", month: "long", day: "numeric" }) : "",
    timeText: dated && service?.has_time !== false ? start.toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" }) : "",
  };
}
