import { shortDate } from '@app/shared/schedule-components';
import type { RecurringAppointment } from '@app/shared/types';
import { WEEKDAY_NAMES } from '../settings/schedule-settings.constants';

/** "כל רביעי ב-15:00" (the time is isolated so it keeps its order inside Hebrew text). */
export function ruleWhen(rule: Pick<RecurringAppointment, 'weekday' | 'startTime'>): string {
  return `כל ${WEEKDAY_NAMES[rule.weekday]} ב-⁦${rule.startTime}⁩`;
}

/** "מ-24.12", or "מ-24.12 עד 31.3" when the rule ends. */
export function ruleRange(rule: Pick<RecurringAppointment, 'startDate' | 'endDate'>): string {
  return rule.endDate
    ? `מ-${shortDate(rule.startDate)} עד ${shortDate(rule.endDate)}`
    : `מ-${shortDate(rule.startDate)}`;
}
