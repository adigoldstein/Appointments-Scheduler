import type { WeeklyWindow } from '@app/shared/types';
import type { User } from '../../../backend/src/auth/entities/user.entity';
import type { MeetingTypeEntity } from '../../../backend/src/scheduling/entities/meeting-type.entity';

export interface SeedProviderOptions {
  weeklyWindows: WeeklyWindow[];
  /** `YYYY-MM-DD`, or null when nothing is open yet. */
  openUntil: string | null;
  /** The Provider's cancellation window in minutes. Default 0, so a Client's lead time never gets in the way. */
  cancellationWindowMinutes?: number;
}

export interface SeededProvider {
  provider: User;
  meetingType: MeetingTypeEntity;
  /** A Client of this Provider. */
  client: User;
}
