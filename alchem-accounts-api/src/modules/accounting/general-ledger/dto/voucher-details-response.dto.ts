// src/modules/accounting/general-ledger/dto/voucher-details-response.dto.ts
// Dedicated DTOs for the Voucher Drill-Down feature.
// Intentionally NOT reused from general-ledger-query/response DTOs —
// this represents a full journal voucher, not a per-account ledger row.

export class VoucherLineResponseDto {
  line_id: number;
  account_id: number;
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  cost_center?: string | null;
  department?: string | null;
  project?: string | null;
  remarks?: string | null;
}

export class VoucherDetailsResponseDto {
  journal_id: number;
  voucher_no: string;
  voucher_type: string;
  posting_date: string;
  reference_number?: string | null;
  reference_type?: string | null;
  created_by?: string | null;
  approval_status?: string | null;
  currency?: string | null;
  exchange_rate?: number | null;
  description?: string | null;
  narration?: string | null;
  total_debit: number;
  total_credit: number;
  is_balanced: boolean;
  lines: VoucherLineResponseDto[];
}