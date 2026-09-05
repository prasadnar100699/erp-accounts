// frontend/src/features/general-ledger/components/AccountTree/AccountTreeSidebar.tsx
import React from 'react';
import { Search, X } from 'lucide-react';
import { AccountNode } from './AccountNode';
import type { Account } from '../../types';

interface AccountTreeSidebarProps {
  sidebarWidth: number;
  sidebarOpen: boolean;
  onCloseMobile: () => void;
  onStartResize: (e: React.MouseEvent) => void;
  searchMode: boolean;
  onToggleSearchMode: () => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  loadingTree: boolean;
  filteredAccounts: Account[];
  onRequestOpen: (account: Account) => void;
  activeAccountId?: number | null;
}

export const AccountTreeSidebar: React.FC<AccountTreeSidebarProps> = ({
  sidebarWidth,
  sidebarOpen,
  onCloseMobile,
  onStartResize,
  searchMode,
  onToggleSearchMode,
  searchQuery,
  onSearchQueryChange,
  loadingTree,
  filteredAccounts,
  onRequestOpen,
  activeAccountId,
}) => {
  return (
    <>
      <aside
        style={{ width: sidebarWidth }}
        className={`fixed inset-y-0 left-0 z-40 bg-white border-r border-slate-200 transform transition-transform duration-200 lg:relative lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col h-full relative">
          {/* Mobile close */}
          <div className="p-3 border-b flex items-center justify-between lg:hidden bg-slate-50 flex-shrink-0">
            <h3 className="text-sm font-semibold text-slate-800">Chart of Accounts</h3>
            <button onClick={onCloseMobile} className="p-1.5 hover:bg-slate-100 rounded">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Sticky search */}
          <div className="flex-shrink-0 sticky top-0 z-10 bg-white border-b border-slate-200">
            <div className="p-2.5 flex items-center justify-between bg-slate-50">
              <h3 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                Chart of Accounts
              </h3>
              <button onClick={onToggleSearchMode} className="p-1 hover:bg-slate-200 rounded">
                <Search className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </div>
            {searchMode && (
              <div className="p-2.5 bg-white border-t border-slate-100">
                <div className="flex gap-2 items-center">
                  <input
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => onSearchQueryChange(e.target.value)}
                    className="flex-1 text-sm border px-2 py-1 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                    placeholder="Search accounts..."
                  />
                  <button
                    className="p-1.5 text-xs hover:bg-slate-100 rounded text-slate-500"
                    onClick={() => onSearchQueryChange('')}
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Scrollable tree */}
          <div className="flex-1 overflow-hidden">
            <div className="h-full overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent hover:scrollbar-thumb-slate-400">
              <div className="py-1 min-h-[200px]">
                {loadingTree ? (
                  <div className="p-6 text-center text-slate-400">Loading...</div>
                ) : filteredAccounts.length === 0 ? (
                  <div className="p-6 text-center text-slate-500 text-sm">
                    {searchQuery ? 'No matches' : 'No accounts'}
                  </div>
                ) : (
                  filteredAccounts.map((acc) => (
                    <AccountNode
                      key={acc.id}
                      account={acc}
                      level={0}
                      onRequestOpen={onRequestOpen}
                      activeAccountId={activeAccountId}
                    />
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Drag resizer */}
          <div
            onMouseDown={onStartResize}
            className="hidden lg:block absolute top-0 right-0 h-full w-1 cursor-col-resize hover:bg-blue-400 transition-colors"
          />
        </div>
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/30 z-30 lg:hidden" onClick={onCloseMobile} />
      )}
    </>
  );
};
