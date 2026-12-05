import { IsOptional, IsString, IsNumberString, IsDateString } from 'class-validator';

export class CreditNoteListQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsNumberString()
  companyKey?: string;

  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;
}