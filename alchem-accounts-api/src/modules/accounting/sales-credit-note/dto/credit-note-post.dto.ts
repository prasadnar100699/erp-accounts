// src/modules/accounting/sales-credit-note/dto/credit-note-post.dto.ts
import { Type } from 'class-transformer';
import {
  IsArray,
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
}