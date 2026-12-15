import { IsUUID, Matches } from 'class-validator';
import { ClientCreateAppointmentRequest, DATE_PATTERN, TIME_OF_DAY_PATTERN } from '@app/shared/types';

/** Real date, "not in the past" and "open date" are checked in the service. */
export class ClientCreateAppointmentDto implements ClientCreateAppointmentRequest {
  @IsUUID()
  meetingTypeId!: string;

  @Matches(DATE_PATTERN, { message: 'date must be YYYY-MM-DD' })
  date!: string;

  @Matches(TIME_OF_DAY_PATTERN, { message: 'start must be HH:MM' })
  start!: string;
}
