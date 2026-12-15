import { Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  CreateUserRequest,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_PATTERN,
  Role,
} from '@app/shared/types';
import { IsIsraelLocalityCityIdOptional } from '../validators/israel-locality-city-id-optional.validator';
import { IsIsraeliMobileCellOptional } from '../validators/israeli-mobile-cell-optional.validator';

export class CreateUserDto implements CreateUserRequest {
  @IsString()
  @IsNotEmpty() 
  @MinLength(2, {message: 'First name must be at least 2 characters long'})
  @MaxLength(100, {message: 'First name must be less than 100 characters long'})
  firstName!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2, {message: 'Last name must be at least 2 characters long'})
  @MaxLength(100, {message: 'Last name must be less than 100 characters long'})
  lastName!: string;

  @IsEmail({},{message: 'Invalid email'})
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(PASSWORD_MIN_LENGTH, { message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long` })
  @MaxLength(PASSWORD_MAX_LENGTH, { message: `Password must be at most ${PASSWORD_MAX_LENGTH} characters long` })
  @Matches(PASSWORD_PATTERN, {
    message: 'password must use English letters, digits and symbols only, with at least one letter and one digit',
  })
  password!: string;

  @IsEnum(Role)
  role!: Role;

  @IsOptional()
  @IsString()
  @IsIsraeliMobileCellOptional()
  phone?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIsraelLocalityCityIdOptional()
  cityId?: number;
}
