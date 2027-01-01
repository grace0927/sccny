/**
 * Event times are entered in the admin form as New York clock time and stored
 * with that clock reading as UTC (7 pm is saved as 19:00Z). So compare them to
 * the New York clock read the same way, and format them with timeZone "UTC".
 */
export function churchClockAsUtc(now: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return new Date(
    Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"))
  );
}

/** Published events that haven't ended yet. */
export function upcomingEventsWhere(now?: Date) {
  return { status: "PUBLISHED" as const, endDate: { gte: churchClockAsUtc(now) } };
}
