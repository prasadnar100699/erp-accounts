// src/features/chart-of-accounts/ChartOfAccounts.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  ChevronDown,
  ChevronRight,
  Edit2,
  ToggleLeft,
  ToggleRight,
  Lock,
  Folder,
  FileText,
  AlertCircle,
  Home,
} from 'lucide-react';
import api from '@/lib/api';

interface Account {
  id: number;
  code: string;
  name: string;
  description?: string;
  account_type: string;
  is_group: boolean;
  currency?: string;
  is_active: boolean;
  is_locked: boolean;
  parent_id: number | null;
  children?: Account[];
}

interface AccountFormData {
  code: string;
  name: string;
  description?: string;
  account_type: string;
  is_group: boolean;
  currency?: string;
  parent_id: number | null;
}

// ── Infer account type from root code range ───────────────────────────────
function inferAccountTypeFromCode(code: string): string {
  const rootCode = code.split('-')[0];
  const num = parseInt(rootCode, 10);
  if (isNaN(num)) return 'Asset';
  if (num >= 1000 && num < 2000) return 'Asset';
  if (num >= 2000 && num < 3000) return 'Liability';
  if (num >= 3000 && num < 4000) return 'Equity';
  if (num >= 4000 && num < 5000) return 'Income';
  if (num >= 5000 && num < 6000) return 'Expense';
  return 'Asset';
}

// ── Account Tree Node ─────────────────────────────────────────────────────
const AccountNode: React.FC<{
  account: Account;
  level: number;
  isCompact: boolean;
  onEdit: (account: Account) => void;
  onToggleActive: (id: number) => void;
  onLock: (id: number) => void;
  onAddChild: (parent: Account) => void;
}> = ({ 
  account, 
  level, 
  isCompact,
  onEdit, 
  onToggleActive, 
  onLock, 
  onAddChild,
}) => {
  const [isOpen, setIsOpen] = useState(level < 2);
  const indent = level * 20;

  return (
    <div>
      <div
        className={`
          group flex items-center justify-between px-3 rounded-md transition-all
          py-2
          hover:bg-gray-50 dark:hover:bg-gray-800/60 text-gray-900 dark:text-gray-100
          ${!account.is_active && 'opacity-60'}
        `}
        style={{ paddingLeft: `${indent + 12}px` }}
        onClick={() => {
          account.is_group && setIsOpen(!isOpen);
        }}
      >
        <div className="flex items-center flex-1 gap-2 min-w-0">
          {/* Expand/Collapse Toggle */}
          {account.is_group ? (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen(!isOpen);
                }}
                className="p-0.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors flex-shrink-0"
              >
                {isOpen ? (
                  <ChevronDown size={14} className="text-gray-600 dark:text-gray-400" />
                ) : (
                  <ChevronRight size={14} className="text-gray-500 dark:text-gray-500" />
                )}
              </button>
              <Folder size={14} className="text-indigo-500 flex-shrink-0" />
            </>
          ) : (
            <div className="flex items-center gap-2">
              <div className="w-4" />
              <FileText size={14} className="text-amber-500 flex-shrink-0" />
            </div>
          )}

          {/* Account Code and Name */}
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span className="font-mono text-xs text-gray-500 dark:text-gray-400 flex-shrink-0 w-16">
              {account.code}
            </span>
            <span className={`truncate flex-1 ${account.is_group ? 'font-medium text-gray-900 dark:text-gray-50' : 'text-gray-700 dark:text-gray-200'}`}>
              {account.name}
            </span>
          </div>

          {/* Status Badges */}
          <div className="flex items-center gap-1 flex-shrink-0 ml-2">
            {account.currency && (
              <span className="text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-100 dark:bg-blue-900/40 px-1.5 py-0.5 rounded">
                {account.currency}
              </span>
            )}
            {!account.is_active && (
              <span className="text-xs font-medium text-gray-600 dark:text-gray-400 bg-gray-200 dark:bg-gray-700 px-1.5 py-0.5 rounded">
                Inactive
              </span>
            )}
            {account.is_locked && (
              <Lock size={12} className="text-red-500 flex-shrink-0" />
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="hidden group-hover:flex items-center gap-0.5 pl-2 flex-shrink-0">
          {account.is_group && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onAddChild(account);
              }}
              className="p-1 rounded hover:bg-green-100 dark:hover:bg-green-900/30 text-green-600 dark:text-green-400 transition-colors"
              title="Add child account"
            >
              <Plus size={14} />
            </button>
          )}

          <button
            onClick={(e) => {
              e.stopPropagation();
              onEdit(account);
            }}
            className={`p-1 rounded transition-colors ${
              account.is_locked 
                ? 'opacity-40 cursor-not-allowed text-gray-400' 
                : 'hover:bg-blue-100 dark:hover:bg-blue-900/30 text-blue-600 dark:text-blue-400'
            }`}
            title={account.is_locked ? 'Locked (view only)' : 'Edit'}
            disabled={account.is_locked}
          >
            <Edit2 size={14} />
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleActive(account.id);
            }}
            className={`p-1 rounded transition-colors ${
              account.is_active
                ? 'hover:bg-amber-100 dark:hover:bg-amber-900/30 text-amber-600 dark:text-amber-400'
                : 'hover:bg-green-100 dark:hover:bg-green-900/30 text-green-600 dark:text-green-400'
            }`}
            title={account.is_active ? 'Deactivate' : 'Activate'}
          >
            {account.is_active ? <ToggleLeft size={14} /> : <ToggleRight size={14} />}
          </button>

          {!account.is_locked && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onLock(account.id);
              }}
              className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400 transition-colors"
              title="Lock account"
            >
              <Lock size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Recursively Render Children */}
      {isOpen &&
        account.children?.map((child) => (
          <AccountNode
            key={child.id}
            account={child}
            level={level + 1}
            isCompact={isCompact}
            onEdit={onEdit}
            onToggleActive={onToggleActive}
            onLock={onLock}
            onAddChild={onAddChild}
          />
        ))}
    </div>
  );
};

// ── Modal Component ────────────────────────────────────────────────────────
const AccountModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editAccount?: Account | null;
  parentAccount?: Account | null;
  isRootMode: boolean;
}> = ({ isOpen, onClose, onSuccess, editAccount, parentAccount, isRootMode }) => {
  const [formData, setFormData] = useState<AccountFormData>({
    code: '',
    name: '',
    description: '',
    account_type: 'Asset',
    is_group: true,
    currency: undefined,
    parent_id: null,
  });
  const [loading, setLoading] = useState(false);
  const [nextCode, setNextCode] = useState<string | null>(null);
  const [codeLoading, setCodeLoading] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    if (editAccount) {
      setFormData({
        code: editAccount.code,
        name: editAccount.name,
        description: editAccount.description || '',
        account_type: editAccount.account_type,
        is_group: editAccount.is_group,
        currency: editAccount.currency,
        parent_id: editAccount.parent_id,
      });
      setNextCode(null);
      return;
    }

    setCodeLoading(true);
    setCodeError(null);

    let url = '/accounting/coa/next-code';
    if (!isRootMode && parentAccount) {
      url += `?parent_id=${parentAccount.id}`;
      setFormData(prev => ({
        ...prev,
        account_type: parentAccount.account_type,
        currency: parentAccount.currency,
        parent_id: parentAccount.id,
      }));
    } else {
      // Root mode - parent null + currency undefined
      setFormData(prev => ({
        ...prev,
        parent_id: null,
        currency: undefined,
      }));
    }

    api.get(url)
      .then((res) => {
        const code = res.data.nextCode;
        setNextCode(code);
        if (isRootMode) {
          setFormData(prev => ({
            ...prev,
            account_type: inferAccountTypeFromCode(code),
          }));
        }
      })
      .catch((err) => {
        console.error('Failed to get next code:', err);
        setCodeError('Could not calculate next code');
      })
      .finally(() => setCodeLoading(false));

    setFormData(prev => ({
      ...prev,
      code: '',
      name: '',
      description: '',
      is_group: true,
    }));
  }, [isOpen, editAccount, parentAccount, isRootMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      // Build payload excluding code if creating (backend generates it)
      const { code, ...payloadData } = formData;
      const payload = !editAccount ? payloadData : formData;
      
      if (isRootMode && !editAccount) {
        payload.is_group = true;
        payload.parent_id = null;
        payload.currency = undefined;
        // account_type will be set by backend based on code
      }
      if (editAccount) {
        await api.patch(`/accounting/coa/${editAccount.id}`, payload);
      } else {
        await api.post('/accounting/coa', payload);
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Failed to save account');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const isEdit = !!editAccount;
  const title = isEdit
    ? 'Edit Account'
    : isRootMode
      ? 'New Account Class (Root)'
      : `New Account under ${parentAccount?.name}`;

  const canHaveCurrency = ['Asset', 'Liability'].includes(formData.account_type) && !formData.is_group;
  const isRootEdit = isEdit && editAccount?.parent_id === null;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl w-full max-w-md">
        <div className="px-6 pt-5 pb-3 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white">{title}</h2>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-sm">
          {/* Parent */}
          {!isRootMode && parentAccount && (
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                Parent
              </label>
              <div className="px-3 py-2 bg-gray-50 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700">
                {parentAccount.code} — {parentAccount.name}
              </div>
            </div>
          )}

          {/* Code */}
          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
              Account Code
              {isEdit && <span className="text-amber-600 text-xs ml-1">(cannot be changed after creation)</span>}
            </label>

            <div className="px-3 py-2 bg-gray-50 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700 text-sm font-mono text-gray-700 dark:text-gray-300">
              {isEdit ? (
                formData.code || '—'
              ) : codeLoading ? (
                <span className="animate-pulse text-indigo-600">Generating code...</span>
              ) : codeError ? (
                <span className="text-red-600">{codeError}</span>
              ) : nextCode ? (
                <>
                  <strong className="text-indigo-700 dark:text-indigo-300">{nextCode}</strong>
                  <span className="text-xs opacity-70 ml-2">(auto-generated)</span>
                </>
              ) : (
                <span className="text-gray-500">—</span>
              )}
            </div>

            {/* Hidden input - still send the original code during update */}
            {isEdit && (
              <input
                type="hidden"
                name="code"
                value={formData.code}
              />
            )}
          </div>

          {/* Name */}
          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Name</label>
            <input
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-blue-500"
              placeholder="e.g. Current Assets"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Description</label>
            <textarea
              value={formData.description || ''}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              rows={2}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-blue-500"
              placeholder="Optional"
            />
          </div>

          {/* ── IMPORTANT CHANGE: Hide Account Type for new root classes ── */}
          {isEdit && (
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                Type {editAccount?.parent_id === null ? '(fixed for root class)' : '(inherited from parent)'}
              </label>
              <div className="px-3 py-2 bg-gray-50 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700 font-medium">
                {formData.account_type}
              </div>
            </div>
          )}

          {/* Currency - only for Asset/Liability posting accounts */}
          {canHaveCurrency && (
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                Currency (optional)
              </label>
              <input
                value={formData.currency || ''}
                onChange={(e) => setFormData({ ...formData, currency: e.target.value.toUpperCase() || undefined })}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-blue-500"
                placeholder="e.g. INR"
                maxLength={3}
              />
            </div>
          )}

          {/* Is Group */}
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="is_group"
              checked={formData.is_group}
              onChange={(e) => setFormData({ ...formData, is_group: e.target.checked })}
              disabled={isRootMode || isRootEdit} // roots must be groups
              className="h-4 w-4 text-blue-600 rounded border-gray-300"
            />
            <label htmlFor="is_group" className="text-sm text-gray-700 dark:text-gray-300">
              This is a group account (can have children accounts Uncheck if you want to post a leaf)
            </label>
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-60 transition"
            >
              {loading ? 'Saving...' : isEdit ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ── Main Component ─────────────────────────────────────────────────────────
const ChartOfAccounts: React.FC = () => {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [parentForNewChild, setParentForNewChild] = useState<Account | null>(null);
  const [isRootMode, setIsRootMode] = useState(false);

  const navigate = useNavigate();

  const fetchAccounts = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/accounting/coa/tree');
      setAccounts(res.data);
      setError(null);
    } catch (err) {
      setError('Failed to load chart of accounts');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  const handleToggleActive = async (id: number) => {
    try {
      const res = await api.post(`/accounting/coa/${id}/toggle-active`);
      setAccounts((prev) => {
        const update = (nodes: Account[]): Account[] =>
          nodes.map((n) => ({
            ...n,
            is_active: n.id === id ? res.data.is_active : n.is_active,
            children: n.children ? update(n.children) : undefined,
          }));
        return update(prev);
      });
      // Update selected account if it's the one being toggled
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Failed to toggle active status');
    }
  };

  const handleLock = async (id: number) => {
    if (!confirm('Permanently lock this account? This action cannot be undone.')) return;
    try {
      await api.post(`/accounting/coa/${id}/lock`);
      fetchAccounts();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Failed to lock account');
    }
  };

  const openRootModal = () => {
    setIsRootMode(true);
    setEditingAccount(null);
    setParentForNewChild(null);
    setModalOpen(true);
  };

  const openChildModal = (parent: Account) => {
    setIsRootMode(false);
    setEditingAccount(null);
    setParentForNewChild(parent);
    setModalOpen(true);
  };

  const handleEdit = (account: Account) => {
    setIsRootMode(account.parent_id === null);
    setEditingAccount(account);
    setParentForNewChild(null);
    setModalOpen(true);
  };

  if (loading) {
    return (
      <div className="flex flex-col h-screen bg-gradient-to-br from-gray-50 to-white dark:from-gray-900 dark:to-gray-950">
        <div className="flex items-center justify-center h-full">
          <div className="text-center">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mb-4"></div>
            <p className="text-gray-600 dark:text-gray-400 font-medium">Loading Chart of Accounts...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col h-screen bg-gradient-to-br from-gray-50 to-white dark:from-gray-900 dark:to-gray-950">
        <div className="flex items-center justify-center h-full px-4">
          <div className="text-center max-w-md">
            <AlertCircle size={48} className="mx-auto mb-4 text-red-500 opacity-75" />
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">Failed to Load</h2>
            <p className="text-gray-600 dark:text-gray-400 text-sm mb-4">{error}</p>
            <button
              onClick={() => fetchAccounts()}
              className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors"
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-gradient-to-br from-gray-50 to-white dark:from-gray-900 dark:to-gray-950">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900/50 backdrop-blur-sm">
        <nav className="flex items-center gap-2">
          <button
            onClick={() => navigate('/dashboard')}
            className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-800 transition text-gray-600 dark:text-gray-400"
            title="Home"
          >
            <Home size={16} />
          </button>
          <ChevronRight size={14} className="text-gray-400 dark:text-gray-600" />
          <h1 className="text-sm font-medium text-gray-900 dark:text-white">Chart of Accounts</h1>
        </nav>

        <button
          onClick={openRootModal}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 active:bg-indigo-800 transition-colors shadow-lg hover:shadow-xl"
        >
          <Plus size={16} />
          New Account Class
        </button>
      </div>

      {/* Main Content - Master/Detail Layout */}
      <div className="flex-1 flex gap-6 px-6 py-6 overflow-hidden">
        {/* Left Panel - Tree View */}
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-lg overflow-hidden flex-1 flex flex-col">
            {accounts.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-gray-500 dark:text-gray-400 p-8">
                <Folder size={48} className="mb-4 opacity-30" />
                <p className="font-medium text-lg">No accounts yet</p>
                <p className="text-sm mt-1 mb-4">Create your first Account Class to get started</p>
                <button
                  onClick={openRootModal}
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors"
                >
                  <Plus size={16} />
                  Create Account Class
                </button>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto">
                {accounts.map((acc) => (
                  <AccountNode
                    key={acc.id}
                    account={acc}
                    level={0}
                    isCompact={false}
                    onEdit={handleEdit}
                    onToggleActive={handleToggleActive}
                    onLock={handleLock}
                    onAddChild={openChildModal}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <AccountModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setTimeout(() => {
            setEditingAccount(null);
            setParentForNewChild(null);
            setIsRootMode(false);
          }, 200);
        }}
        onSuccess={fetchAccounts}
        editAccount={editingAccount}
        parentAccount={parentForNewChild}
        isRootMode={isRootMode}
      />
    </div>
  );
};

export default ChartOfAccounts;