import { User } from '../../auth/entities/user.entity';
import type { MinuteRange } from '../availability/availability.types';
import { MeetingTypeEntity } from '../entities/meeting-type.entity';

/** A booking that passed every check and is ready to be written. */
export interface CheckedBooking {
  client: User;
  meetingType: MeetingTypeEntity;
  date: string;
  startMinutes: number;
  range: MinuteRange;
}
