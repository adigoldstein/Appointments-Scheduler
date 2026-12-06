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

/** What a Provider's booking would do, checked and not written (assistant proposals). */
export interface ProviderBookingPreview {
  date: string;
  start: string;
  end: string;
  meetingType: { id: string; name: string; lengthMinutes: number };
  client: { id: string; name: string };
}

/** What a Provider's cancellation would do, checked and not written (assistant proposals). */
export interface ProviderCancelPreview {
  id: string;
  date: string;
  start: string;
  end: string;
  meetingType: { id: string; name: string };
  client: { id: string; name: string };
}
