export interface PostingLine {
  sequence: number;

  accountId: number;

  entryType: 'DEBIT' | 'CREDIT';

  amount: number;

  description?: string;
}