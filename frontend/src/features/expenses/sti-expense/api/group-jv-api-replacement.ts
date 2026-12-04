// Replace the group JV request types and bookStiGroup function in
// frontend/src/features/expenses/sti-expense/api/expenseApi.ts.
// The group journal request is now group-level; no allocations array.

export interface BookStiGroupRequest {
  voucher_date: string;
  fiscal_period_id: number;
  narration: string;
  lines: Array<{
    account_id: number;
    debit: number;
    credit: number;
    line_narration?: string;
  }>;
}

export async function bookStiGroup(groupId: number, payload: BookStiGroupRequest) {
  const { data } = await api.post<BookExpenseResponse>(
    `/accounting/sti/groups/${groupId}/book`,
    payload,
  );
  return data;
}
