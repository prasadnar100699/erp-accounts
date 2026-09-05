// frontend/src/features/general-ledger/components/AccountTree/AccountNode.tsx
import React, { useState } from 'react';
import { ChevronRight, ChevronDown, Folder, FileText, Lock } from 'lucide-react';
import type { Account } from '../../types';

interface AccountNodeProps {
  account: Account;
  level: number;
  onRequestOpen: (account: Account) => void;
  activeAccountId?: number | null;
}

export const AccountNode: React.FC<AccountNodeProps> = React.memo(
  ({ account, level, onRequestOpen, activeAccountId }) => {
    const [isOpen, setIsOpen] = useState(level < 2);
    const paddingLeft = level * 14;
    const isActive = !account.is_group && activeAccountId === account.id;

    return (
      <div>
        <div
          className={[
            'group flex items-center py-1 px-2 cursor-pointer transition-colors text-[11px] border-b border-slate-100 last:border-none',
            account.is_group
              ? 'font-semibold text-slate-800 hover:bg-slate-50'
              : 'text-slate-700 hover:bg-blue-50/70',
            isActive ? 'bg-blue-50 border-l-2 border-l-blue-600' : '',
            !account.is_active ? 'opacity-50 line-through' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          style={{ paddingLeft: `${paddingLeft + 8}px` }}
          onClick={() => {
            if (!account.is_group) onRequestOpen(account);
            else setIsOpen((v) => !v);
          }}
        >
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            {account.is_group ? (
              <>
                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                )}
                <Folder className="w-3.5 h-3.5 text-blue-600 flex-shrink-0" />
              </>
            ) : (
              <span className="w-4 h-4 rounded flex items-center justify-center flex-shrink-0 bg-slate-100">
                <FileText className="w-2.5 h-2.5 text-slate-500" />
              </span>
            )}
            <span className="font-mono text-[10px] text-slate-400 w-12 flex-shrink-0">
              {account.code}
            </span>
            <span className="truncate flex-1">{account.name}</span>
            {account.currency && account.currency !== 'INR' && (
              <span className="text-[9px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded-full flex-shrink-0">
                {account.currency}
              </span>
            )}
            {account.is_locked && (
              <Lock
                className="w-3 h-3 text-red-400 flex-shrink-0"
                aria-label="Locked account"
                role="img"
              />
            )}
          </div>
        </div>

        {isOpen &&
          account.children?.map((child) => (
            <AccountNode
              key={child.id}
              account={child}
              level={level + 1}
              onRequestOpen={onRequestOpen}
              activeAccountId={activeAccountId}
            />
          ))}
      </div>
    );
  },
);
AccountNode.displayName = 'AccountNode';
