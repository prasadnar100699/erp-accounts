// src/modules/accounting/general-ledger/dto/general-ledger-query.dto.ts
import { IsOptional, IsString, IsNumber, IsArray, IsBoolean, IsIn } from 'class-validator';
import { Transform, Type } from 'class-transformer';

const toBool = ({ value }: { value: unknown }) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.toLowerCase() === 'true';
  return undefined;
};

export class GeneralLedgerQueryDto {
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsString()
  period?: string = 'current_fiscal';

  // ── Voucher type (multi-select, Tally-style) ────────────────────────────
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => (Array.isArray(value) ? value : value ? [value] : undefined))
  voucherTypes?: string[];

  // ── Amount range ─────────────────────────────────────────────────────────
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  min_amount?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  max_amount?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  fiscal_period_id?: number;

  // NOTE: General Ledger is a running-balance VIEW, not a paged list.
  // Pagination (limit/offset) is kept only as a safety valve for very
  // large accounts — it is applied server-side but the running balance
  // is always computed over the *full filtered* result set first, then
  // sliced, so DR/CR totals and closing balance stay correct regardless
  // of page size. Default is intentionally large.
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  limit?: number = 5000;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  offset?: number = 0;

  // ── Free-text search across particulars / voucher no / reference ───────
  @IsOptional()
  @IsString()
  search?: string;

  // ── Narration-only search (separate from `search`, matches Tally) ──────
  @IsOptional()
  @IsString()
  narration?: string;

  // ── Invoice / source reference search ─────────────────────────────────
  @IsOptional()
  @IsString()
  invoice?: string;

  // ── Currency / forex filters ────────────────────────────────────────────
  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsBoolean()
  @Transform(toBool)
  foreign_only?: boolean;

  // ── Voucher number range (Tally "Range of Vouchers") ────────────────────
  @IsOptional()
  @IsString()
  voucher_no_from?: string;

  @IsOptional()
  @IsString()
  voucher_no_to?: string;

  // ── Debit-only / Credit-only (Tally "Only show Dr/Cr entries") ─────────
  @IsOptional()
  @IsIn(['ALL', 'DEBIT', 'CREDIT'])
  entry_side?: 'ALL' | 'DEBIT' | 'CREDIT' = 'ALL';

  // ── Exclude zero-value rows (rare, but present in Tally's filter set) ──
  @IsOptional()
  @IsBoolean()
  @Transform(toBool)
  exclude_zero?: boolean;

  // ── Sort order ───────────────────────────────────────────────────────────
  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  sort_order?: 'ASC' | 'DESC' = 'ASC';
}
