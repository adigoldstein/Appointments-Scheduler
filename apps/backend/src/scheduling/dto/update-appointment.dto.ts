import { IsBoolean, IsOptional, IsUUID, Matches } from 'class-validator';
import { DATE_PATTERN, TIME_OF_DAY_PATTERN, UpdateAppointmentRequest } from '@app/shared/types';

/** Every field is optional: what is left out stays as it is. Real date and "not in the past" are checked in the service. */
export class UpdateAppointmentDto implements UpdateAppointmentRequest {
  @IsOptional()
  @IsUUID()
  clientId?: string;

  @IsOptional()
  @IsUUID()
  meetingTypeId?: string;

  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'date must be YYYY-MM-DD' })
  date?: string;

  @IsOptional()
  @Matches(TIME_OF_DAY_PATTERN, { message: 'start must be HH:MM' })
  start?: string;

  @IsOptional()
  @IsBoolean()
  confirm?: boolean;
}
