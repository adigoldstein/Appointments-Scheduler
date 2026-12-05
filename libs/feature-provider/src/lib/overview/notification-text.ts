import { shortDate, weekdayName } from '@app/shared/schedule-components';
import { addDays, type NotificationItem } from '@app/shared/types';

/** A Sunday, so `addDays(SUNDAY, n)` is weekday `n` (0 = Sunday) for the Hebrew weekday name. */
const A_SUNDAY = '2023-01-01';

/** The Provider-side Hebrew sentence for one notification. `CHANGED` is for the Client's side only. */
export function notificationText(item: NotificationItem): string {
  const name = item.otherPartyName;
  const { appointment, series } = item;

  if (series) {
    const weekday = weekdayName(addDays(A_SUNDAY, series.weekday));
    if (item.kind === 'CANCELLED') {
      return series.endsFrom
        ? `${name} ביטל/ה את הסדרה מ-${shortDate(series.endsFrom)}`
        : `${name} ביטל/ה את הסדרה`;
    }
    return `${name} קבע/ה סדרה: ${weekday} בשעה ${series.startTime}`;
  }

  if (!appointment) {
    return name;
  }

  const when = `${shortDate(appointment.date)} בשעה ${appointment.start}`;
  return item.kind === 'CANCELLED' ? `${name} ביטל/ה את התור ב-${when}` : `${name} קבע/ה תור ל-${when}`;
}
