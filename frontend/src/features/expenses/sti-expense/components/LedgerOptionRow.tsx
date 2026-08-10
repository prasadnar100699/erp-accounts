// src/features/expense/components/LedgerOptionRow.tsx
//
// Reusable row renderer for a ledger/account option inside the Journal
// Lines "Particulars" Select — Code, Ledger Name, Current Balance. Pulled
// out so both NewJournalVoucher.tsx and ExpenseJournalEntryModal.tsx can
// render identical option rows without duplicating the JSX.

import React from 'react';
import type { AccountOption } from '../types/expenseJournal.types';
import { formatBalance } from '../utils/expenseJournal.utils';

interface LedgerOptionRowProps {
  account: AccountOption;
}

const LedgerOptionRow: React.FC<LedgerOptionRowProps> = ({ account }) => {
  const codeStr = account.code != null ? String(account.code) : '';
  const nameStr = account.name != null ? String(account.name) : '';
  const balance = account.balance || 0;

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        width: '100%',
      }}
    >
      <span>
        {codeStr ? `${codeStr} - ` : ''}
        {nameStr}
      </span>
      <span
        style={{
          color: balance < 0 ? '#ff4d4f' : '#52c41a',
          fontWeight: 600,
          marginLeft: 16,
          whiteSpace: 'nowrap',
        }}
      >
        {formatBalance(balance, account.currency || 'INR')}
      </span>
    </div>
  );
};

export default LedgerOptionRow;