// src/features/general-ledger/voucher-drilldown/services/voucher.service.ts
import api from '../../../../lib/api';
import { VoucherDetails, VoucherFxDetails, VoucherLine } from '../types/voucher';

interface GetVoucherDetailsOptions {
  forceRefresh?: boolean;
}

// Raw shape returned by GET /journals/:id (VoucherService.getJournalDetail)
interface RawJournalDetail {
  id: number;
  date: string;
  voucher_number: string;
  voucher_type: string;
  description: string | null;
  narration: string | null;
  reference_type: string | null;
  reference_id: number | null;
  reference_number: string | null;
  source: string | null;
  is_posted: boolean;
  is_system_generated: boolean;
  is_reversal: boolean;
  status: 'draft' | 'posted' | 'reversed';
  posted_at: string | null;
  posted_by: number | null;
  amount: number;
  fiscal_period_id: number | null;
  company_id: number | null;
  branch_id: number | null;
  currency: string | null;
  fx: VoucherFxDetails | null;
  lines: Array<{
    id: number;
    account_id: number;
    account_code: string | null;
    account_name: string | null;
    debit: number;
    credit: number;
    description: string;
    line_narration: string;
  }>;
}

function mapVoucherDetails(raw: RawJournalDetail): VoucherDetails {
  const lines: VoucherLine[] = (raw.lines || []).map((l) => ({
    line_id: l.id,
    account_id: l.account_id,
    account_code: l.account_code || '',
    account_name: l.account_name || '',
    debit: Number(l.debit || 0),
    credit: Number(l.credit || 0),
  }));

  const total_debit = lines.reduce((sum, l) => sum + l.debit, 0);
  const total_credit = lines.reduce((sum, l) => sum + l.credit, 0);

  return {
    journal_id: raw.id,
    voucher_no: raw.voucher_number,
    voucher_type: raw.voucher_type,
    posting_date: raw.date,
    reference_number: raw.reference_number,
    reference_type: raw.reference_type,
    created_by: raw.posted_by != null ? String(raw.posted_by) : null,
    approval_status: raw.status,
    currency: raw.currency,
    description: raw.description,
    narration: raw.narration ?? raw.description,
    total_debit,
    total_credit,
    is_balanced: Math.abs(total_debit - total_credit) < 0.01,
    lines,
    fx: raw.fx ?? null, // ← passthrough
  };
}

export const voucherService = {
  async getVoucherDetails(
    journalId: number,
    options: GetVoucherDetailsOptions = {},
  ): Promise<VoucherDetails> {
    const { data } = await api.get<RawJournalDetail>(`/journals/${journalId}`, {
      params: options.forceRefresh ? { _t: Date.now() } : undefined,
    });
    return mapVoucherDetails(data);
  },
};