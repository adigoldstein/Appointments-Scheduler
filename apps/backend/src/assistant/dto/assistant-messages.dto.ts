import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  ASSISTANT_MAX_MESSAGES,
  ASSISTANT_MAX_TEXT_LENGTH,
  AssistantMessagesRequest,
  AssistantTurn,
} from '@app/shared/types';

export class AssistantTurnDto implements AssistantTurn {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @Matches(/\S/, { message: 'text must not be empty' })
  @MaxLength(ASSISTANT_MAX_TEXT_LENGTH)
  text!: string;
}

export class AssistantMessagesDto implements AssistantMessagesRequest {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ASSISTANT_MAX_MESSAGES)
  @ValidateNested({ each: true })
  @Type(() => AssistantTurnDto)
  messages!: AssistantTurnDto[];

  @IsOptional()
  @IsUUID()
  conversationId?: string;
}
