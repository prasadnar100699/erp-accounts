export interface PostingResult {
  status: string;

  journalEntryId?: number;

  voucherNumber?: string;

  glEntries?: number;

  message?: string;

  errors?: string[];
}