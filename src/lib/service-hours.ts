import { DEFAULT_WORKING_HOURS, type WorkingHours } from "@/lib/availability";

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const clock = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  const hour = h % 12 || 12;
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
};

/** One line for a weekly schedule, e.g. "Sun to Thu, 9 AM to 5 PM". */
export function summarizeHours(hours: WorkingHours, withTimes = true): string {
  const groups: { from: number; to: number; time: string }[] = [];
  for (let day = 0; day < 7; day++) {
    const d = hours[String(day)];
    if (!d?.enabled) continue;
    const time = withTimes ? `${clock(d.open)} to ${clock(d.close)}` : "";
    const last = groups[groups.length - 1];
    if (last && last.to === day - 1 && last.time === time) last.to = day;
    else groups.push({ from: day, to: day, time });
  }
  if (groups.length === 0) return "No days open";
  const days = (g: { from: number; to: number }) =>
    g.from === 0 && g.to === 6 ? "Every day"
      : g.from === g.to ? SHORT_DAYS[g.from]
      : `${SHORT_DAYS[g.from]}${g.to === g.from + 1 ? ", " : " to "}${SHORT_DAYS[g.to]}`;
  if (groups.every((g) => g.time === groups[0].time)) {
    return groups.map(days).join(", ") + (withTimes ? `, ${groups[0].time}` : "");
  }
  return groups.length <= 2 ? groups.map((g) => `${days(g)}, ${g.time}`).join(" · ") : "Different hours by day";
}

interface HoursSource {
  location_id: string | null;
  has_schedule?: boolean;
  has_time?: boolean;
  working_hours: WorkingHours | null;
}

/**
 * Hours a new service starts with: the ones most services at the same location
 * already use, then the ones used across the business, then a standard week
 * (Sunday to Thursday in Egypt, Monday to Friday elsewhere).
 */
export function startingHours(services: HoursSource[], locationId: string | null, timeZone: string): { hours: WorkingHours; inherited: boolean } {
  const mostUsed = (list: HoursSource[]) => {
    const counts = new Map<string, number>();
    for (const s of list) {
      if (!s.working_hours || s.has_schedule === false || s.has_time === false) continue;
      const key = JSON.stringify(s.working_hours);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const best = [...counts].sort((a, b) => b[1] - a[1])[0];
    return best ? (JSON.parse(best[0]) as WorkingHours) : null;
  };
  const found = mostUsed(services.filter((s) => s.location_id === locationId)) ?? mostUsed(services);
  if (found) return { hours: found, inherited: true };
  const hours = structuredClone(DEFAULT_WORKING_HOURS);
  if (timeZone === "Africa/Cairo") {
    hours["0"].enabled = true;
    hours["5"].enabled = false;
  }
  return { hours, inherited: false };
}
