import type { PendingActionPreview } from '@app/shared/types';
import { ASSISTANT_TEXT } from './assistant-messages';

/** "8.12": the date `YYYY-MM-DD` as day.month, read as UTC so the browser's time zone never shifts it. */
const dayMonth = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });

/** "קביעת תור: <type>, <weekday> <date> בשעה <start>" (or "ביטול תור: ..."): the exact details of a proposal. */
export function cardDetails(preview: PendingActionPreview): string {
  const label = preview.kind === 'booking' ? ASSISTANT_TEXT.bookingCard : ASSISTANT_TEXT.cancelCard;
  const date = dayMonth.format(new Date(`${preview.date}T00:00:00Z`));
  return `${label}: ${preview.meetingType}, ${preview.otherDetails.weekday} ${date} ${ASSISTANT_TEXT.atTime} ${preview.start}`;
}
