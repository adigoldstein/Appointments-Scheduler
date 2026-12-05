import type { UiIconName } from '@app/ui/icons';
import { addDays, type NotificationItem, type NotificationKind } from '@app/shared/types';
import { shortDate, weekdayName } from './calendar-format';
import type { NotificationDayGroup } from './notification-visuals.types';

/** The icon for each kind of notification. */
const KIND_ICONS: Readonly<Record<NotificationKind, UiIconName>> = {
  BOOKED: 'plus',
  CANCELLED: 'prohibit',
  CHANGED: 'edit',
};

/** Used when a kind arrives that this screen does not know: an attention mark, so it is not hidden. */
export const FALLBACK_NOTIFICATION_ICON: UiIconName = 'warning';

/**
 * The icon for one notification. A series gets the repeat icon, except a cancelled one, which keeps
 * the cancel mark so the meaning is not lost. An unknown kind gets the fallback.
 */
export function notificationIcon(item: Pick<NotificationItem, 'kind' | 'series'>): UiIconName {
  if (item.series && item.kind !== 'CANCELLED') {
    return 'repeat';
  }

  return KIND_ICONS[item.kind] ?? FALLBACK_NOTIFICATION_ICON;
}

const israelDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' });

/** The Israel date (YYYY-MM-DD) of an ISO instant. */
export function israelDateOf(instant: string): string {
  return israelDate.format(new Date(instant));
}

/** Groups notifications by the Israel date they were written on, keeping their order (newest first). */
export function groupNotificationsByDay(items: readonly NotificationItem[]): NotificationDayGroup[] {
  const groups: NotificationDayGroup[] = [];

  for (const item of items) {
    const date = israelDateOf(item.createdAt);
    const last = groups[groups.length - 1];

    if (last && last.date === date) {
      last.items.push(item);
    } else {
      groups.push({ date, items: [item] });
    }
  }

  return groups;
}

/** "היום", "אתמול", or the weekday and date for anything older. */
export function notificationDayLabel(date: string, today: string): string {
  if (date === today) {
    return 'היום';
  }

  if (date === addDays(today, -1)) {
    return 'אתמול';
  }

  return `${weekdayName(date)}, ${shortDate(date)}`;
}

const israelClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jerusalem',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** The Israel time (HH:MM) of an ISO instant. */
export function israelTimeOf(instant: string): string {
  return israelClock.format(new Date(instant));
}
