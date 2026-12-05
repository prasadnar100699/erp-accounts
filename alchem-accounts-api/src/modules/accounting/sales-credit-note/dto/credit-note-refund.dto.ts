import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export class CreditNoteRefundListQueryDto {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsIn(['PENDING', 'PAID']) status?: 'PENDING' | 'PAID';
  @IsOptional() @IsIn(['CASH', 'BANK', 'CHEQUE', 'WALLET']) modeCategory?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) fromDate?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) toDate?: string;
  @IsOptional() @Type(() => Number) @IsInt() companyKey?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number = 20;
}

export class PayCreditNoteRefundDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  receiverName: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  narration?: string;

}

/** @deprecated Use PayCreditNoteRefundDto. */
export class PayCashRefundDto extends PayCreditNoteRefundDto {}