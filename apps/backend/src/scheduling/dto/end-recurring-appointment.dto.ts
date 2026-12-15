import { Matches } from 'class-validator';
import { DATE_PATTERN, EndRecurringAppointmentRequest } from '@app/shared/types';

/** Format only; "a real date, not in the past, after the rule starts" are checked in the service. */
export class EndRecurringAppointmentDto implements EndRecurringAppointmentRequest {
  @Matches(DATE_PATTERN, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate!: string;
}
