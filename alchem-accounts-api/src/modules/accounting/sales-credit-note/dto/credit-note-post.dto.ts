// src/modules/accounting/sales-credit-note/dto/credit-note-post.dto.ts
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';

export class CreditNoteRefundDto {
  @Type(() => Number) @IsInt()
  payment_mode_id: number;

  /** When true, the refund is routed to Cashier for confirmation. When false, it is settled immediately in the CNV. */
  @IsBoolean()
  cashier_payee: boolean;

  /** Bank / wallet ledger for non-cash modes (must be a mapped bank ledger). */
  @IsOptional() @Type(() => Number) @IsInt()
  ledger_account_id?: number;

  @IsOptional() @IsString() reference_no?: string;
  @IsOptional() @IsString() bank_name?: string;
  @IsOptional() @IsString() cheque_no?: string;
  @IsOptional() @IsDateString() cheque_date?: string;
  @IsOptional() @IsString() narration?: string;
}

export class CreditNotePostingLineDto {
  @IsInt()
  account_id: number;

  @IsNumber()
  @Min(0)
  debit: number;

  @IsNumber()
  @Min(0)
  credit: number;

  @IsOptional()
  @IsString()
  line_narration?: string;
}

/**
 * Body for POST /sales-credit-notes/:id/post
 *
 * `lines` is now REQUIRED — the credit note screen only ever *suggests*
 * entries (via GET .../accounting-preview); the user must confirm/edit them
 * in the modal before this endpoint is called. There is no fallback path
 * that derives lines automatically from an event mapping anymore.
 */
export class PostCreditNoteDto {
  @IsOptional()
  @IsDateString()
  date?: string;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsString()
  @MinLength(1)
  narration: string;

  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => CreditNotePostingLineDto)
  lines: CreditNotePostingLineDto[];

  /** Required only when the credit note is "Direct Payment". */
  @IsOptional()
  @ValidateNested()
  @Type(() => CreditNoteRefundDto)
  refund?: CreditNoteRefundDto;
}