// src/features/chart-of-accounts/ChartOfAccounts.tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Input,
  Tag,
  Spin,
  Empty,
  Typography,
  Modal,
  Form,
  Checkbox,
  Popconfirm,
  message,
  Tooltip,
  Space,
  Select,
} from 'antd';
import {
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  EditOutlined,
  LockOutlined,
  DeleteOutlined,
  FolderOutlined,
  FileTextOutlined,
  CaretRightOutlined,
  CaretDownOutlined,
  HomeOutlined,
  CheckCircleOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import api from '@/lib/api';

const { Title } = Typography;

// ─── Types ────────────────────────────────────────────────────────────────────

interface Account {
  id: number;
  code: string;
  name: string;
  currency?: string;
  description?: string;
  account_type: string;
  is_group: boolean;
  is_active: boolean;
  is_locked: boolean;
  // ── FIX: the API (raw entity via CoaRepository.findTree()) returns
  // `system_account`, never `is_predefined`. The old field name meant this
  // was always undefined, so the "Sys" tag never rendered and canDelete's
  // `!is_predefined` check was a no-op. Renamed to match the real payload. ──
  system_account?: boolean;
  parent_id: number | null;
  children?: Account[];
}

// ── FIX: canonical account_type values, matching CoaService's DB casing
// (ASSET / LIABILITY / EQUITY / INCOME / EXPENSE). The old <Select.Option>
// list used Title-case values ('Asset', 'Liability', ...) — CREATE happened
// to survive that because the backend DTO uppercases before validating, but
// EDIT was broken: form.setFieldsValue() loads the real uppercase value from
// the API, which matched none of the Title-case options, so the dropdown
// rendered as unselected every time you opened an existing root account. ──
const ACCOUNT_TYPE_OPTIONS = [
  { value: 'ASSET', label: 'Asset' },
  { value: 'LIABILITY', label: 'Liability' },
  { value: 'EQUITY', label: 'Equity' },
  { value: 'INCOME', label: 'Income' },
  { value: 'EXPENSE', label: 'Expense' },
] as const;

// Top-level category accent colors
const CATEGORY_COLORS: Record<string, string> = {
  Assets:      '#3B8BD4',
  Liabilities: '#D85A30',
  Equity:      '#1D9E75',
  Income:      '#BA7517',
  Expenses:    '#D4537E',
};

function getCategoryColor(name: string): string {
  return CATEGORY_COLORS[name] ?? '#888';
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function countByType(nodes: Account[], isGroup: boolean): number {
  return nodes.reduce((acc, n) => {
    const self = n.is_group === isGroup ? 1 : 0;
    return acc + self + (n.children ? countByType(n.children, isGroup) : 0);
  }, 0);
}

function countAll(nodes: Account[]): number {
  return nodes.reduce((acc, n) => acc + 1 + (n.children ? countAll(n.children) : 0), 0);
}

function getAllIds(nodes: Account[]): number[] {
  return nodes.flatMap((n) => [n.id, ...(n.children ? getAllIds(n.children) : [])]);
}

function matchesSearch(node: Account, q: string): boolean {
  if (!q) return true;
  if (
    node.code.toLowerCase().includes(q) ||
    node.name.toLowerCase().includes(q) ||
    (node.currency || '').toLowerCase().includes(q) ||
    (node.is_group ? 'group' : 'account').includes(q)
  )
    return true;
  return node.children?.some((c) => matchesSearch(c, q)) ?? false;
}

function highlightText(text: string, q: string): React.ReactNode {
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q);
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark style={{ background: '#fde68a', color: '#78350f', borderRadius: 2, padding: '0 2px' }}>
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

// ─── AccountModal ─────────────────────────────────────────────────────────────

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editAccount?: Account | null;
  parentAccount?: Account | null;
  isRootMode: boolean;
}

const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  editAccount,
  parentAccount,
  isRootMode,
}) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);

  // 👁️ Watch the value of 'is_group' state from the form fields directly
  const isGroupChecked = Form.useWatch('is_group', form);

  const { data: currencies = [] } = useQuery({
    queryKey: ['currencies'],
    queryFn: async () => {
      const res = await api.get('/accounting/currencies');
      return res.data || [];
    },
    enabled: isOpen,
  });

  useEffect(() => {
    if (!isOpen) return;

    if (editAccount) {
      form.setFieldsValue({
        code: editAccount.code,
        name: editAccount.name,
        description: editAccount.description || '',
        is_group: editAccount.is_group,
        currency: editAccount.currency || undefined,
        // ── FIX: no longer needs a case-insensitive lookup — the value from
        // the API (uppercase) now matches ACCOUNT_TYPE_OPTIONS directly. ──
        account_type: editAccount.account_type,
      });
      return;
    }

    form.resetFields();
    form.setFieldsValue({
      code: '',
      is_group: isRootMode,
      currency: undefined,
    });
  }, [isOpen, editAccount, isRootMode, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);

      const payload: Record<string, any> = {
        name: values.name.trim(),
        description: values.description?.trim() || null,
        is_group: values.is_group,
        // Group accounts never carry a currency — enforced again here on top
        // of the disabled/cleared field, since CoaService is the real
        // authority on this rule regardless of what the form sends.
        currency: values.is_group ? undefined : values.currency || undefined,
      };

      if (!editAccount) {
        payload.code = values.code.trim();
      }

      if (isRootMode) {
        payload.account_type = values.account_type;
      } else if (parentAccount) {
        payload.account_type = parentAccount.account_type;
        payload.parent_id = parentAccount.id;
      }

      if (editAccount) {
        await api.patch(`/accounting/coa/${editAccount.id}`, payload);
        message.success('Account updated');
      } else {
        await api.post('/accounting/coa', payload);
        message.success('Account created');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      if (err?.errorFields) return;

      const nestMsg = err.response?.data?.message;
      let errorMsg = Array.isArray(nestMsg) ? nestMsg[0] : nestMsg;

      // Default fallback
      if (!errorMsg) {
        errorMsg = 'Failed to save account';
      }

      // Detect which field the error belongs to
      const isCodeError =
        /code already exists|unique code/i.test(errorMsg);
      const isNameError =
        /name already exists|same parent/i.test(errorMsg);

      if (isCodeError) {
        form.setFields([{ name: 'code', errors: [errorMsg] }]);
      } else if (isNameError) {
        form.setFields([{ name: 'name', errors: [errorMsg] }]);
      }

      message.error(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const title = editAccount
    ? 'Edit Account'
    : isRootMode
    ? 'New Root Account'
    : `New Account under "${parentAccount?.name}"`;

  return (
    <Modal
      title={title}
      open={isOpen}
      onCancel={onClose}
      onOk={handleSubmit}
      confirmLoading={loading}
      okText={editAccount ? 'Update' : 'Create'}
      destroyOnClose
      width={480}
    >
      <Form form={form} layout="vertical" className="mt-4">

        {/* Code */}
        <Form.Item
          label="Code"
          name="code"
          rules={[{ required: true, message: 'Code is required' }]}
        >
          <Input placeholder="Enter account code" className="font-mono" disabled={!!editAccount} />
        </Form.Item>

        {/* Name */}
        <Form.Item
          label="Name"
          name="name"
          rules={[{ required: true, message: 'Account name is required' }]}
        >
          <Input placeholder="Enter account name" autoFocus />
        </Form.Item>

        {/* Account Type dropdown */}
        {isRootMode && (
          <Form.Item
            label="Account Type"
            name="account_type"
            rules={[{ required: true, message: 'Account type is required' }]}
          >
            <Select placeholder="Select account type">
              {ACCOUNT_TYPE_OPTIONS.map((opt) => (
                <Select.Option key={opt.value} value={opt.value}>
                  {opt.label}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
        )}

        {/* Currency — Dynamically disabled if group account.
            ── FIX: was previously `required: !isGroupChecked`, forcing every
            ledger account to have a currency. The backend explicitly allows
            a ledger with no currency (it falls back to the base currency),
            so this only needs to be disabled for groups, never required. ── */}
        <Form.Item label="Currency" name="currency">
          <Select
            showSearch
            allowClear
            placeholder={
              isGroupChecked
                ? 'Group accounts cannot have currency'
                : 'Select currency (optional — defaults to base currency)'
            }
            disabled={isGroupChecked}
            optionFilterProp="children"
            filterOption={(input, option) =>
              String(option?.children ?? '').toLowerCase().includes(input.toLowerCase())
            }
          >
            {currencies.map((c: any) => (
              <Select.Option key={c.currency_code} value={c.currency_code}>
                {c.currency_code} — {c.currency_name}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>

        {/* Description */}
        <Form.Item label="Description" name="description">
          <Input.TextArea rows={2} placeholder="Optional description" />
        </Form.Item>

        {/* Is Group Checkbox */}
        <Form.Item name="is_group" valuePropName="checked">
          <Checkbox
            disabled={isRootMode || (!!editAccount && editAccount.parent_id === null)}
            onChange={(e) => {
              if (e.target.checked) {
                // Instantly clear field values down to payload safe states
                form.setFieldValue('currency', undefined);
              }
            }}
          >
            This is a Group (can have sub-accounts)
          </Checkbox>
        </Form.Item>

      </Form>
    </Modal>
  );
};

// ─── AccountRow ───────────────────────────────────────────────────────────────

interface AccountRowProps {
  account: Account;
  level: number;
  isOpen: boolean;
  catColor: string;
  searchQ: string;
  onToggle: (id: number) => void;
  onEdit: (acc: Account) => void;
  onDelete: (acc: Account) => void;
  onRestore: (acc: Account) => void;
  onLock: (acc: Account) => void;
  onAddChild: (parent: Account) => void;
}

const AccountRow: React.FC<AccountRowProps> = ({
  account,
  level,
  isOpen,
  catColor,
  searchQ,
  onToggle,
  onEdit,
  onDelete,
  onRestore,
  onLock,
  onAddChild,
}) => {
  const hasKids = !!(account.children && account.children.length > 0);
  // ── FIX: canDelete now checks the real `system_account` field (see Account
  // interface note above) instead of the always-undefined `is_predefined`. ──
  const canDelete = !account.is_locked && !account.system_account;
  // ── FIX: editing is blocked by the backend for locked AND system
  // accounts — the button should match that, not just `!is_locked`. ──
  const canEdit = !account.is_locked && !account.system_account;

  return (
    <div
      className="group flex items-center border-b border-gray-100 transition-colors hover:bg-blue-50"
      style={{
        paddingLeft: 8 + level * 20,
        paddingRight: 8,
        paddingTop: 5,
        paddingBottom: 5,
        background: level === 0 ? 'rgba(0,0,0,0.018)' : 'transparent',
        minHeight: 34,
        opacity: account.is_active ? 1 : 0.55,
      }}
    >
      {/* Caret */}
      <div className="w-6 flex-shrink-0 flex items-center justify-center">
        {hasKids ? (
          <button
            onClick={() => onToggle(account.id)}
            className="text-gray-400 hover:text-gray-700 leading-none p-0.5 rounded hover:bg-gray-200 transition-colors"
          >
            {isOpen ? (
              <CaretDownOutlined style={{ fontSize: 10 }} />
            ) : (
              <CaretRightOutlined style={{ fontSize: 10 }} />
            )}
          </button>
        ) : (
          <span style={{ width: 16 }} />
        )}
      </div>

      {/* Icon */}
      <div className="w-5 flex-shrink-0 flex items-center">
        {account.is_group ? (
          <FolderOutlined style={{ fontSize: 14, color: catColor, opacity: 0.85 }} />
        ) : (
          <FileTextOutlined style={{ fontSize: 13, color: '#d97706', opacity: 0.8 }} />
        )}
      </div>

      {/* Code */}
      <span
        className="font-mono text-xs text-gray-400 flex-shrink-0 ml-1"
        style={{ width: 72 }}
      >
        {searchQ ? highlightText(account.code, searchQ) : account.code}
      </span>

      {/* Name */}
      <span
        className={`flex-1 text-sm truncate ml-1 ${
          account.is_group ? 'font-medium text-gray-800' : 'font-normal text-gray-600'
        } ${!account.is_active ? 'line-through' : ''}`}
      >
        {searchQ ? highlightText(account.name, searchQ) : account.name}
      </span>

      {!account.is_active && (
        <Tag color="red" style={{ fontSize: 10, lineHeight: '14px', padding: '0 4px', margin: '0 4px', flexShrink: 0 }}>
          Inactive
        </Tag>
      )}

      {/* Currency badge */}
      <div className="flex-shrink-0 w-16 flex justify-center">
        {account.currency ? (
          <span className="font-mono text-xs text-gray-500 bg-gray-100 rounded px-1.5 py-0.5">
            {account.currency}
          </span>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </div>

      {/* Type badge */}
      <div className="flex-shrink-0 w-20 flex justify-center">
        {account.is_group ? (
          <Tag color="blue" style={{ fontSize: 10, lineHeight: '16px', padding: '0 5px', margin: 0 }}>
            Group
          </Tag>
        ) : (
          <Tag color="orange" style={{ fontSize: 10, lineHeight: '16px', padding: '0 5px', margin: 0 }}>
            Account
          </Tag>
        )}
      </div>

      {/* Status icon */}
      <div
        className="flex-shrink-0 flex items-center justify-center gap-1 flex-nowrap overflow-hidden"
        style={{ width: 64 }}
      >
        {account.system_account && (
          <Tooltip title="System account">
            <Tag color="default" style={{ fontSize: 9, lineHeight: '14px', padding: '0 4px', margin: 0 }}>
              Sys
            </Tag>
          </Tooltip>
        )}

        {account.is_locked ? (
          <Tooltip title="Locked">
            <LockOutlined style={{ fontSize: 11, color: '#ef4444', opacity: 0.7 }} />
          </Tooltip>
        ) : account.is_active ? (
          <Tooltip title="Active">
            <CheckCircleOutlined style={{ fontSize: 11, color: '#22c55e', opacity: 0.65 }} />
          </Tooltip>
        ) : (
          <Tooltip title="Inactive">
            <CheckCircleOutlined style={{ fontSize: 11, color: '#9ca3af', opacity: 0.6 }} />
          </Tooltip>
        )}
      </div>

      {/* Hover actions */}
      <div
        className="flex items-center gap-0.5 flex-shrink-0 justify-end"
        style={{ width: 140 }}
      >
        {!account.is_active && (
          <Tooltip title="Restore account">
            <Button
              type="text"
              size="small"
              style={{ padding: '0 4px', height: 22, fontSize: 11, color: '#16a34a' }}
              icon={<UndoOutlined style={{ fontSize: 12 }} />}
              onClick={(e) => { e.stopPropagation(); onRestore(account); }}
            />
          </Tooltip>
        )}

        {/* ── FIX: "Add sub-account" used to also require `!account.is_locked`.
            Locking protects the group's OWN fields from edits — it never
            gated CoaService.create() for a new child (the service only
            checks that the given parent_id exists, nothing about its lock
            state). That made it impossible to add anything under exactly the
            accounts you'd lock — your important top-level groups — via the
            UI, even though the API always allowed it. ── */}
        {account.is_active && account.is_group && (
          <Tooltip title="Add sub-account">
            <Button
              type="text"
              size="small"
              style={{ padding: '0 4px', height: 22, fontSize: 11, color: '#16a34a' }}
              onClick={(e) => {
                e.stopPropagation();
                onAddChild(account);
              }}
            >
              <PlusOutlined /> Add
            </Button>
          </Tooltip>
        )}

        {account.is_active && canEdit && (
          <Tooltip title="Edit">
            <Button
              type="text"
              size="small"
              style={{ padding: '0 4px', height: 22 }}
              icon={<EditOutlined style={{ fontSize: 12, color: '#2563eb' }} />}
              onClick={(e) => {
                e.stopPropagation();
                onEdit(account);
              }}
            />
          </Tooltip>
        )}

        {account.is_active && (
          <Popconfirm
            title={account.is_locked ? 'Unlock this account?' : 'Lock this account permanently?'}
            okText={account.is_locked ? 'Unlock' : 'Lock'}
            okButtonProps={{ danger: !account.is_locked }}
            onConfirm={(e) => { e?.stopPropagation(); onLock(account); }}
          >
            <Button
              type="text"
              size="small"
              style={{ padding: '0 4px', height: 22 }}
              icon={
                <LockOutlined
                  style={{
                    fontSize: 12,
                    color: account.is_locked ? '#dc2626' : '#16a34a',
                  }}
                />
              }
              onClick={(e) => e.stopPropagation()}
            />
          </Popconfirm>
        )}

        {account.is_active && canDelete && (
          <Popconfirm
            title={`Deactivate "${account.name}"?`}
            okText="Deactivate"
            cancelText="Cancel"
            okButtonProps={{ danger: true }}
            onConfirm={(e) => { e?.stopPropagation(); onDelete(account); }}
          >
            <Tooltip title="Deactivate">
              <Button
                type="text"
                size="small"
                danger
                style={{ padding: '0 4px', height: 22 }}
                icon={<DeleteOutlined style={{ fontSize: 12 }} />}
                onClick={(e) => e.stopPropagation()}
              />
            </Tooltip>
          </Popconfirm>
        )}
      </div>
    </div>
  );
};

// ─── Main ─────────────────────────────────────────────────────────────────────

type LevelFilter = 'all' | 1 | 2 | 3;

const ChartOfAccounts: React.FC = () => {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const [openNodes, setOpenNodes] = useState<Set<number>>(new Set());
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editAccount, setEditAccount] = useState<Account | null>(null);
  const [parentForNew, setParentForNew] = useState<Account | null>(null);
  const [isRootMode, setIsRootMode] = useState(false);

  const navigate = useNavigate();

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const fetchAccounts = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/accounting/coa/tree');
      const data: Account[] = res.data;
      setAccounts(data);
      const defaultOpen = new Set<number>();
      data.forEach((root) => {
        defaultOpen.add(root.id);
        root.children?.forEach((child) => defaultOpen.add(child.id));
      });
      setOpenNodes(defaultOpen);
    } catch {
      setError('Failed to load Chart of Accounts');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAccounts(); }, [fetchAccounts]);

  // ── Expand/collapse ────────────────────────────────────────────────────────

  const expandAll = useCallback(() => {
    setOpenNodes(new Set(getAllIds(accounts)));
  }, [accounts]);

  const collapseAll = useCallback(() => {
    setOpenNodes(new Set());
  }, []);

  const applyLevelFilter = (level: LevelFilter) => {
    setLevelFilter(level);
    if (level === 'all' || level === 3) {
      setOpenNodes(new Set(getAllIds(accounts)));
    } else if (level === 1) {
      setOpenNodes(new Set());
    } else if (level === 2) {
      const open = new Set<number>();
      accounts.forEach((root) => open.add(root.id));
      setOpenNodes(open);
    }
  };

  const toggleNode = (id: number) => {
    setOpenNodes((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  // ── Flat row list ──────────────────────────────────────────────────────────

  interface FlatRow {
    account: Account;
    level: number;
    isOpen: boolean;
    catColor: string;
  }

  const flatRows = useMemo((): FlatRow[] => {
    const q = search.trim().toLowerCase();
    const rows: FlatRow[] = [];

    function walk(nodes: Account[], level: number, catColor: string) {
      for (const node of nodes) {
        if (activeCat && level === 0 && node.name !== activeCat) continue;
        if (!matchesSearch(node, q)) continue;

        const isOpen = q ? true : openNodes.has(node.id);
        rows.push({ account: node, level, isOpen, catColor });

        if (node.children && isOpen) {
          const color = level === 0 ? getCategoryColor(node.name) : catColor;
          walk(node.children, level + 1, color);
        }
      }
    }

    walk(accounts, 0, '#888');
    return rows;
  }, [accounts, openNodes, search, activeCat]);

  // ── CRUD ───────────────────────────────────────────────────────────────────

  const handleDelete = async (account: Account) => {
    try {
      await api.delete(`/accounting/coa/${account.id}`);
      message.success('Account deactivated');
      fetchAccounts();
    } catch (err: any) {
      const nestMsg = err.response?.data?.message;
      const errorMsg = Array.isArray(nestMsg) ? nestMsg[0] : nestMsg;
      message.error(errorMsg || 'Unable to deactivate account');
    }
  };

  const handleRestore = async (account: Account) => {
    try {
      await api.post(`/accounting/coa/${account.id}/toggle-active`);
      message.success('Account restored');
      fetchAccounts();
    } catch (err: any) {
      const nestMsg = err.response?.data?.message;
      const errorMsg = Array.isArray(nestMsg) ? nestMsg[0] : nestMsg;
      message.error(errorMsg || 'Unable to restore account');
    }
  };

  const handleLock = async (account: Account) => {
    try {
      const res = await api.post(`/accounting/coa/${account.id}/toggle-lock`);
      message.success(res.data.is_locked ? 'Account locked' : 'Account unlocked');
      fetchAccounts();
    } catch (err: any) {
      const nestMsg = err.response?.data?.message;
      const errorMsg = Array.isArray(nestMsg) ? nestMsg[0] : nestMsg;
      message.error(errorMsg || 'Unable to update lock status');
    }
  };

  const openNewRoot = () => {
    setIsRootMode(true);
    setEditAccount(null);
    setParentForNew(null);
    setModalOpen(true);
  };

  const openNewChild = (parent: Account) => {
    setIsRootMode(false);
    setEditAccount(null);
    setParentForNew(parent);
    setModalOpen(true);
  };

  const openEdit = (acc: Account) => {
    setIsRootMode(acc.parent_id === null);
    setEditAccount(acc);
    setParentForNew(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setTimeout(() => {
      setEditAccount(null);
      setParentForNew(null);
      setIsRootMode(false);
    }, 200);
  };

  // ── Stats ──────────────────────────────────────────────────────────────────

  const totalGroups = countByType(accounts, true);
  const totalLeaves = countByType(accounts, false);

  if (error) {
    return (
      <div className="flex h-full items-center justify-center text-red-500">{error}</div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">
      {/* Page Header */}
      <div className="border-b bg-slate-50 px-6 py-2 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 flex-shrink-0">
        <div className="flex items-center gap-3">
          <Button type="text" icon={<HomeOutlined />} onClick={() => navigate('/dashboard')} />
          <div>
            <Title level={5} style={{ margin: 0 }}>Chart of Accounts</Title>
          </div>
        </div>
        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={async () => {
              try {
                await fetchAccounts();
                message.success('Chart of Accounts refreshed');
              } catch {
                // error already handled in fetchAccounts
              }
            }}
          >
            Refresh
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openNewRoot}>
            New Group
          </Button>
        </Space>
      </div>

      {/* Two-panel body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <div className="w-44 flex-shrink-0 border-r border-gray-100 bg-slate-50 flex flex-col overflow-hidden">
          <div className="px-3 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wider border-b border-gray-100">
            Categories
          </div>
          <div className="flex-1 overflow-y-auto py-1">
            <button
              onClick={() => setActiveCat(null)}
              className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-sm transition-colors border-l-2 ${
                !activeCat
                  ? 'border-blue-500 bg-white text-blue-600 font-medium'
                  : 'border-transparent text-gray-500 hover:bg-white hover:text-gray-700'
              }`}
            >
              <span className="w-2 h-2 rounded-sm flex-shrink-0 bg-gray-400" />
              <span className="flex-1 truncate">All</span>
              <span className="text-xs text-gray-400 bg-gray-200 rounded-full px-1.5 leading-5">
                {countAll(accounts)}
              </span>
            </button>

            {accounts.map((root) => {
              const color = getCategoryColor(root.name);
              const isActive = activeCat === root.name;
              return (
                <button
                  key={root.id}
                  onClick={() => setActiveCat(root.name)}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-sm transition-colors border-l-2 ${
                    isActive
                      ? 'border-blue-500 bg-white font-medium'
                      : 'border-transparent text-gray-500 hover:bg-white hover:text-gray-700'
                  }`}
                  style={isActive ? { color } : {}}
                >
                  <span
                    className="w-2 h-2 rounded-sm flex-shrink-0"
                    style={{ background: color }}
                  />
                  <span className="flex-1 truncate">{root.name}</span>
                  <span className="text-xs text-gray-400 bg-gray-200 rounded-full px-1.5 leading-5">
                    {countAll([root])}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main panel */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Toolbar */}
          <div className="px-4 py-2 border-b border-gray-100 bg-white flex flex-wrap items-center gap-2 flex-shrink-0">
            <Input
              placeholder="Search code, name, currency…"
              prefix={<SearchOutlined className="text-gray-400" style={{ fontSize: 13 }} />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              allowClear
              size="small"
              style={{ width: 220, fontSize: 13 }}
            />

            <div className="flex rounded overflow-hidden border border-gray-200">
              {([ 'all', 1, 2, 3 ] as LevelFilter[]).map((l) => (
                <button
                  key={String(l)}
                  onClick={() => applyLevelFilter(l)}
                  className={`px-2.5 py-1 text-xs border-r border-gray-200 last:border-r-0 transition-colors ${
                    levelFilter === l
                      ? 'bg-gray-700 text-white font-medium'
                      : 'bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-700'
                  }`}
                >
                  {l === 'all' ? 'All' : `L${l}`}
                </button>
              ))}
            </div>

            <Button size="small" style={{ fontSize: 12 }} onClick={expandAll}>
              Expand all
            </Button>
            <Button size="small" style={{ fontSize: 12 }} onClick={collapseAll}>
              Collapse
            </Button>

            <div className="ml-auto flex items-center gap-3 text-xs text-gray-400">
              <span>
                <FolderOutlined style={{ color: '#4f46e5', marginRight: 3 }} />
                <strong className="text-gray-600">{totalGroups}</strong> groups
              </span>
              <span>
                <FileTextOutlined style={{ color: '#d97706', marginRight: 3 }} />
                <strong className="text-gray-600">{totalLeaves}</strong> accounts
              </span>
              {activeCat && (
                <Tag color="blue" closable onClose={() => setActiveCat(null)} style={{ fontSize: 11, margin: 0 }}>
                  {activeCat}
                </Tag>
              )}
              {search && (
                <Tag color="orange" closable onClose={() => setSearch('')} style={{ fontSize: 11, margin: 0 }}>
                  "{search}"
                </Tag>
              )}
            </div>
          </div>

          {/* Column headers */}
          <div className="flex items-center border-b border-gray-100 bg-slate-50 flex-shrink-0 px-2 py-1.5">
            <div style={{ width: 24 }} />
            <div style={{ width: 20 }} />
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide ml-1" style={{ width: 72 }}>
              Code
            </div>
            <div className="flex-1 text-xs font-semibold text-gray-400 uppercase tracking-wide ml-1">
              Name
            </div>
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide text-center" style={{ width: 64 }}>
              Currency
            </div>
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide text-center" style={{ width: 80 }}>
              Type
            </div>
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide text-center" style={{ width: 64 }}>
              Status
            </div>
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide text-right" style={{ width: 140 }}>
              Actions
            </div>
          </div>

          {/* Tree rows */}
          <div className="flex-1 overflow-y-auto">
            <Spin spinning={loading}>
              {!loading && flatRows.length === 0 ? (
                <Empty
                  className="mt-16"
                  description={
                    search
                      ? 'No accounts match your search'
                      : activeCat
                      ? `No accounts in ${activeCat}`
                      : 'No accounts yet. Create your first group.'
                  }
                />
              ) : (
                flatRows.map(({ account, level, isOpen, catColor }) => (
                  <AccountRow
                    key={account.id}
                    account={account}
                    level={level}
                    isOpen={isOpen}
                    catColor={catColor}
                    searchQ={search.trim().toLowerCase()}
                    onToggle={toggleNode}
                    onEdit={openEdit}
                    onDelete={handleDelete}
                    onRestore={handleRestore}
                    onLock={handleLock}
                    onAddChild={openNewChild}
                  />
                ))
              )}
            </Spin>
          </div>

          {/* Status bar */}
          <div className="flex items-center gap-2 px-4 py-1.5 border-t border-gray-100 bg-slate-50 flex-shrink-0 text-xs text-gray-400">
            <span>{flatRows.length} rows shown</span>
            <span>·</span>
            <span>{totalGroups + totalLeaves} total</span>
            {search && <><span>·</span><span className="text-orange-500">Search active</span></>}
            {activeCat && <><span>·</span><span className="text-blue-500">Filtered: {activeCat}</span></>}
          </div>
        </div>
      </div>

      {/* Modal Setup */}
      <AccountModal
        isOpen={modalOpen}
        onClose={closeModal}
        onSuccess={fetchAccounts}
        editAccount={editAccount}
        parentAccount={parentForNew}
        isRootMode={isRootMode}
      />
    </div>
  );
};

export default ChartOfAccounts;