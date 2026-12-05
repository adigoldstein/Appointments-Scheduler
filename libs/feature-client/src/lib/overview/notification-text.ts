import { shortDate, weekdayName } from '@app/shared/schedule-components';
import { addDays, type NotificationItem } from '@app/shared/types';

/** A Sunday, so `addDays(SUNDAY, n)` is weekday `n` (0 = Sunday) for the Hebrew weekday name. */
const A_SUNDAY = '2023-01-01';

/** The Client-side Hebrew sentence for one notification; `otherPartyName` is the Provider. */
export function notificationText(item: NotificationItem): string {
  const name = item.otherPartyName;
  const { appointment, series } = item;

  if (series) {
    const weekday = weekdayName(addDays(A_SUNDAY, series.weekday));
    if (item.kind === 'CANCELLED') {
      return series.endsFrom
        ? `${name} ביטל את הסדרה שלך מ-${shortDate(series.endsFrom)}`
        : `${name} ביטל את הסדרה שלך`;
    }
    return `${name} קבע לך סדרה: ${weekday} בשעה ${series.startTime}`;
  }

  if (!appointment) {
    return name;
  }

  const when = `${shortDate(appointment.date)} בשעה ${appointment.start}`;

  switch (item.kind) {
    case 'CANCELLED':
      return `${name} ביטל את התור שלך ב-${when}`;
    case 'CHANGED':
      return `${name} העביר את התור שלך ל-${when}`;
    default:
      return `${name} קבע לך תור ל-${when}`;
  }
}
