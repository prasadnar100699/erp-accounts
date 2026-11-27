import { Type } from 'class-transformer';
import {
  ArrayMinSize, ArrayUnique, IsArray, IsDateString, IsInt, IsNotEmpty,
  IsOptional, IsString, Matches, MaxLength,
} from 'class-validator';

export class MergeConfirmPaymentDto {
  @IsArray()
  @ArrayMinSize(2, { message: 'Select at least 2 STI expenses to merge' })
  @ArrayUnique()
  @Type(() => Number)
  @IsInt({ each: true })
  expenseIds: number[];

  @IsDateString({}, { message: 'paymentDate must be a valid date string' })
  paymentDate: string;

  @IsString()
  @IsNotEmpty({ message: 'Receiver name is required' })
  @Matches(/\S/, { message: 'Receiver name is required' })
  @MaxLength(255)
  receiverName: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  narration?: string;
}