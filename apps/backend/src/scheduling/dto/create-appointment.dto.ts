import { IsBoolean, IsOptional, IsUUID, Matches } from 'class-validator';
import { CreateAppointmentRequest, DATE_PATTERN, TIME_OF_DAY_PATTERN } from '@app/shared/types';

/** Real date and "not in the past" are checked in the service. */
export class CreateAppointmentDto implements CreateAppointmentRequest {
  @IsUUID()
  clientId!: string;

  @IsUUID()
  meetingTypeId!: string;

  @Matches(DATE_PATTERN, { message: 'date must be YYYY-MM-DD' })
  date!: string;

  @Matches(TIME_OF_DAY_PATTERN, { message: 'start must be HH:MM' })
  start!: string;

  @IsOptional()
  @IsBoolean()
  confirm?: boolean;
}
