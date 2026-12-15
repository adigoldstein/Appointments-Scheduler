import { IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';
import {
  CreateRecurringAppointmentRequest,
  DATE_PATTERN,
  TIME_OF_DAY_PATTERN,
} from '@app/shared/types';

/** Real dates, "not in the past", the client, meeting type and weekday rules are checked in the service. */
export class CreateRecurringAppointmentDto implements CreateRecurringAppointmentRequest {
  @IsUUID()
  clientId!: string;

  @IsUUID()
  meetingTypeId!: string;

  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @Matches(TIME_OF_DAY_PATTERN, { message: 'startTime must be HH:MM' })
  startTime!: string;

  @Matches(DATE_PATTERN, { message: 'startDate must be YYYY-MM-DD' })
  startDate!: string;

  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'endDate must be YYYY-MM-DD' })
  endDate?: string;
}
