import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { NotificationsQuery } from '@app/shared/types';

/** `GET /notifications` query; any other field is refused (forbidNonWhitelisted). */
export class NotificationsQueryDto implements NotificationsQuery {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  limit?: number;
}
