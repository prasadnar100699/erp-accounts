import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class RejectFromBankDto {
  @IsString() @MinLength(5) @MaxLength(2000) reason!: string;

  @IsOptional() @IsString() @MaxLength(500) remarks?: string;
}