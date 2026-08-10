// src/modules/accounting/expense/interfaces/expense-accounting.interface.ts
import { AccountingStatus } from '../../entities/sti_expense_details.entity';

/** Payload used to refresh the sti_expense_details summary after a booking. */
export interface UpdateExpenseSummaryPayload {
  journalEntryId: number;
  voucherNumber: string;
  postedAmount: number;
  remainingAmount: number;
  accountingStatus: AccountingStatus;
  postedBy: number;
  postedByName: string;
  postedAt: Date;
  accountingNarration: string;
}
