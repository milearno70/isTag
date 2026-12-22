const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const formatterCache = new Map<string, Intl.DateTimeFormat>();
type LocalParts = { date: string; time: string; year: number; month: number; day: number; hour: number; minute: number };
function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let value = formatterCache.get(timeZone);
  if (!value) {
    value = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    formatterCache.set(timeZone, value);
  }
  return value;
}
export function isValidTimeZone(value: string): boolean {
  try { getFormatter(value).format(new Date(0)); return true; } catch { return false; }
}
export function isValidOpeningTimeRange(opensAt: unknown, closesAt: unknown): opensAt is string {
  return typeof opensAt === "string" && typeof closesAt === "string" && TIME_RE.test(opensAt) && TIME_RE.test(closesAt) && opensAt !== closesAt;
}
function partsAt(instant: Date, timeZone: string): LocalParts {
  const parts = getFormatter(timeZone).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  const year = Number(get("year")), month = Number(get("month")), day = Number(get("day"));
  const hour = Number(get("hour")), minute = Number(get("minute"));
  return {
    date: String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0"),
    time: String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0"),
    year, month, day, hour, minute,
  };
}
export function localDateInTimeZone(value: Date, timeZone: string): string { return partsAt(value, timeZone).date; }
export function localTimeInTimeZone(value: Date, timeZone: string): string { return partsAt(value, timeZone).time; }
export function addCalendarDays(date: string, days: number): string {
  const p = date.split("-").map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + days)).toISOString().slice(0, 10);
}
/** Non-existent DST wall times return null; ambiguous fall-back times choose the earlier instant. */
export function localDateTimeToUtc(date: string, time: string, timeZone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !TIME_RE.test(time) || !isValidTimeZone(timeZone)) return null;
  const d = date.split("-").map(Number), t = time.split(":").map(Number);
  const target = Date.UTC(d[0], d[1] - 1, d[2], t[0], t[1]);
  const offsets = new Set<number>();
  for (const delta of [-36, -12, 0, 12, 36]) {
    const probe = new Date(target + delta * 3600000), local = partsAt(probe, timeZone);
    offsets.add(Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute) - probe.getTime());
  }
  const candidates: number[] = [];
  for (const offset of offsets) {
    const candidate = target - offset, actual = partsAt(new Date(candidate), timeZone);
    if (actual.year === d[0] && actual.month === d[1] && actual.day === d[2] && actual.hour === t[0] && actual.minute === t[1]) candidates.push(candidate);
  }
  return candidates.length ? new Date(Math.min(...candidates)) : null;
}
export function openingIntervalMinutes(opensAt: string, closesAt: string): { open: number; close: number } | null {
  if (!isValidOpeningTimeRange(opensAt, closesAt)) return null;
  const toMinutes = (value: string) => { const p = value.split(":").map(Number); return p[0] * 60 + p[1]; };
  const open = toMinutes(opensAt);
  let close = toMinutes(closesAt);
  if (close <= open) close += 1440;
  return { open, close };
}
export function isWithinOpeningHours(reservationDate: string, startsAt: Date, endsAt: Date, opensAt: string, closesAt: string, timeZone: string, openingDateOffset = 0): boolean {
  const interval = openingIntervalMinutes(opensAt, closesAt);
  if (!interval || endsAt <= startsAt || !isValidTimeZone(timeZone)) return false;
  const start = partsAt(startsAt, timeZone), end = partsAt(endsAt, timeZone);
  if (start.date !== reservationDate) return false;
  const endDayOffset = end.date === reservationDate ? 0 : end.date === addCalendarDays(reservationDate, 1) ? 1 : -1;
  if (endDayOffset < 0) return false;
  const toMinutes = (value: string) => { const p = value.split(":").map(Number); return p[0] * 60 + p[1]; };
  const startMinute = toMinutes(start.time), endMinute = endDayOffset * 1440 + toMinutes(end.time);
  const openingOffset = openingDateOffset * 1440;
  return startMinute >= interval.open + openingOffset && endMinute <= interval.close + openingOffset && endMinute > startMinute;
}
export function timeAtOffset(value: number): string {
  const m = ((value % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
}
export function localDayBounds(date: string, timeZone: string): { start: Date; end: Date } | null {
  const start = localDateTimeToUtc(date, "00:00", timeZone), end = localDateTimeToUtc(addCalendarDays(date, 1), "00:00", timeZone);
  return start && end ? { start, end } : null;
}

export type DayHours = { isClosed: boolean; opensAt: string | null; closesAt: string | null } | null | undefined;
/** A visit fits if it is inside today's hours or the after-midnight tail of yesterday's (even when today has special hours). */
export function fitsOpeningSchedule(date: string, startsAt: Date, endsAt: Date, today: DayHours, yesterday: DayHours, timeZone: string): boolean {
  const fits = (hours: DayHours, offset: number) => Boolean(hours && !hours.isClosed && hours.opensAt && hours.closesAt &&
    isWithinOpeningHours(date, startsAt, endsAt, hours.opensAt, hours.closesAt, timeZone, offset));
  return fits(today, 0) || fits(yesterday, -1);
}
