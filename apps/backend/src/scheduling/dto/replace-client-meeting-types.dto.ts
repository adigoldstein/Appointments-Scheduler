import { ArrayMaxSize, ArrayUnique, IsArray, IsUUID } from 'class-validator';
import { MEETING_TYPES_MAX_COUNT, ReplaceClientMeetingTypesRequest } from '@app/shared/types';

export class ReplaceClientMeetingTypesDto implements ReplaceClientMeetingTypesRequest {
  @IsArray()
  @ArrayMaxSize(MEETING_TYPES_MAX_COUNT)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  meetingTypeIds!: string[];
}
