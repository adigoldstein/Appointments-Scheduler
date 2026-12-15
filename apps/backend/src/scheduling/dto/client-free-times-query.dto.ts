import { IsUUID, Matches } from 'class-validator';
import { ClientFreeTimesQuery, DATE_PATTERN } from '@app/shared/types';

/** No `providerId` / `clientId`: the Client's Provider comes from the logged-in user (forbidNonWhitelisted rejects extras). */
export class ClientFreeTimesQueryDto implements ClientFreeTimesQuery {
  @Matches(DATE_PATTERN, { message: 'from must be YYYY-MM-DD' })
  from!: string;

  @Matches(DATE_PATTERN, { message: 'to must be YYYY-MM-DD' })
  to!: string;

  @IsUUID()
  meetingTypeId!: string;
}
