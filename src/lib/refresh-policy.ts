/** Philippine Standard Time is UTC+8 all year. No timezone library. */
const PHT_OFFSET_MS = 8 * 60 * 60 * 1000;

const ROUTINE_HOURS = [7, 19] as const;
const ALERT_HOURS = [3, 7, 11, 15, 19, 23] as const;

export type RefreshMode = "routine" | "alert";

export function refreshMode(cycloneActive: boolean): RefreshMode {
  return cycloneActive ? "alert" : "routine";
}

function phtWall(instant: Date) {
  const shifted = new Date(instant.getTime() + PHT_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
  };
}

function atPht(year: number, month: number, day: number, hour: number) {
  return new Date(Date.UTC(year, month, day, hour, 0, 0, 0) - PHT_OFFSET_MS);
}

/**
 * Soonest Manila slot strictly after `now`.
 * An instant exactly on a slot is already due, so the following slot is returned.
 * Does not read the system clock.
 */
export function nextRefreshAt(now: Date, cycloneActive: boolean): Date {
  const hours = cycloneActive ? ALERT_HOURS : ROUTINE_HOURS;
  const wall = phtWall(now);
  for (const hour of hours) {
    const candidate = atPht(wall.year, wall.month, wall.day, hour);
    if (candidate.getTime() > now.getTime()) return candidate;
  }
  return atPht(wall.year, wall.month, wall.day + 1, hours[0]);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Manila clock label. Includes the calendar date when the slot is not today in PHT. */
export function formatNextRefresh(next: Date, now: Date): string {
  const slot = phtWall(next);
  const today = phtWall(now);
  const hour12 = slot.hour % 12 === 0 ? 12 : slot.hour % 12;
  const meridiem = slot.hour < 12 ? "AM" : "PM";
  const time = `${hour12}:00 ${meridiem} PHT`;
  const sameDay = slot.year === today.year && slot.month === today.month && slot.day === today.day;
  if (sameDay) return time;
  return `${time} ${MONTHS[slot.month]} ${slot.day}`;
}
