import type { RecurringAppointment, ScheduleDay } from '@app/shared/types';
import type { OverviewStats } from './overview-stats.types';

export function overviewStats(
  input: { days: readonly ScheduleDay[]; rules: readonly RecurringAppointment[] },
  today: string,
): OverviewStats {
  return {
    upcomingCount: input.days.reduce((sum, day) => sum + day.appointments.length, 0),
    activeSeries: input.rules.filter((rule) => rule.endDate === null || rule.endDate >= today).length,
  };
}
