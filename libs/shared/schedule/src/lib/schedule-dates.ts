/**
 * Israel's "today" for the calendar. The app is Israel-only and the browser may be in another
 * time zone, so it's read for Asia/Jerusalem explicitly. Date arithmetic (addDays, weekStartOf…)
 * is shared with the backend in @app/shared/types.
 */
const israelDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' });

export function israelToday(): string {
  return israelDate.format(new Date());
}

const israelClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jerusalem',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** True once an appointment on `date` starting at `start` (`HH:MM`, Israel time) is not in the future. */
export function hasStarted(date: string, start: string, now: Date = new Date()): boolean {
  const today = israelDate.format(now);

  if (date !== today) {
    return date < today;
  }

  return start <= israelClock.format(now);
}

/** Minutes since midnight, now, in Israel. */
export function israelNowMinutes(now: Date = new Date()): number {
  const [hours, minutes] = israelClock.format(now).split(':').map(Number);
  return hours * 60 + minutes;
}
