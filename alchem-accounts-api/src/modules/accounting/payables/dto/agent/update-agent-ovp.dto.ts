
import {
  IsDateString,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateAgentOvpDto {
  @IsDateString()
  sent_date: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference_number?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}
