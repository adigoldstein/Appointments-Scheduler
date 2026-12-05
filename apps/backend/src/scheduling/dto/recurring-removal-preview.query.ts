import { IsOptional, Matches } from 'class-validator';
import { DATE_PATTERN, RecurringRemovalPreviewQuery } from '@app/shared/types';

/** Query of the removal preview: an optional first date to count from. */
export class RecurringRemovalPreviewQueryDto implements RecurringRemovalPreviewQuery {
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate?: string;
}
