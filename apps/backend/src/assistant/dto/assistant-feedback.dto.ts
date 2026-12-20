import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  ASSISTANT_FEEDBACK_MAX_COMMENT_LENGTH,
  ASSISTANT_FEEDBACK_RATINGS,
  ASSISTANT_FEEDBACK_REASONS,
  AssistantFeedbackRating,
  AssistantFeedbackReason,
  AssistantFeedbackRequest,
} from '@app/shared/types';

export class AssistantFeedbackDto implements AssistantFeedbackRequest {
  @IsIn(ASSISTANT_FEEDBACK_RATINGS)
  rating!: AssistantFeedbackRating;

  @IsOptional()
  @IsIn(ASSISTANT_FEEDBACK_REASONS)
  reason?: AssistantFeedbackReason;

  @IsOptional()
  @IsString()
  @MaxLength(ASSISTANT_FEEDBACK_MAX_COMMENT_LENGTH)
  comment?: string;
}
