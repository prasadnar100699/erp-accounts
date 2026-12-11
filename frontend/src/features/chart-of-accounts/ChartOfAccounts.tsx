// src/features/chart-of-accounts/ChartOfAccounts.tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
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
  HistoryOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import api from '@/lib/api';
import CoaHistoryDrawer from './CoaHistoryDrawer';

const { Title, Text } = Typography;

/** Every account is held in BIF (enforced by the API as well). */
const COA_CURRENCY = 'BIF';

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

// Top-level category accent colors
const CATEGORY_COLORS: Record<string, string> = {
  'CURRENT ASSETS':      '#3B8BD4',
  'CURRENT LIABILITIES': '#D85A30',
  'CAPITAL & EQUITY':    '#1D9E75',
  'DIRECT INCOME':       '#BA7517',
  'INDIRECT INCOME':     '#C9A227',
  'DIRECT EXPENSES':     '#D4537E',
  'INDIRECT EXPENSES':   '#8E5BD4',
};

// The ONLY categories shown in the sidebar, in this order.
const PRIMARY_GROUP_ORDER = [
  'CURRENT ASSETS',
  'CURRENT LIABILITIES',
  'CAPITAL & EQUITY',
  'DIRECT INCOME',
  'INDIRECT INCOME',
  'DIRECT EXPENSES',
  'INDIRECT EXPENSES',
];

function getCategoryColor(name: string): string {
  return CATEGORY_COLORS[name.trim().toUpperCase()] ?? '#888';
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
// New accounts are always created UNDER an existing group (one of the 7 fixed
// primary groups or a sub-group). Type is inherited from the parent and the
// currency is always BIF, so neither is editable here.

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editAccount?: Account | null;
  parentAccount?: Account | null;
  forceGroup?: boolean;
}

const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  editAccount,
  parentAccount,
  forceGroup = false,
}) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    if (editAccount) {
      form.setFieldsValue({
        code: editAccount.code,
        name: editAccount.name,
        description: editAccount.description || '',
        is_group: editAccount.is_group,
      });
      return;
    }

    form.resetFields();
    form.setFieldsValue({ code: '', is_group: forceGroup });
  }, [isOpen, editAccount, form, forceGroup]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);

      const payload: Record<string, any> = {
        name: values.name.trim(),
        description: values.description?.trim() || null,
        is_group: forceGroup || !!values.is_group,
        allow_posting: !(forceGroup || !!values.is_group), // ledgers can post, groups cannot
        currency: COA_CURRENCY,
      };

      if (editAccount) {
        await api.patch(`/accounting/coa/${editAccount.id}`, payload);
        message.success('Account updated');
      } else {
        if (!parentAccount) {
          message.error('Pick a parent group first');
          return;
        }
        payload.code = values.code.trim();
        payload.parent_id = parentAccount.id;
        await api.post('/accounting/coa', payload);
        message.success('Account created');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      if (err?.errorFields) return;

      const nestMsg = err.response?.data?.message;
      let errorMsg = Array.isArray(nestMsg) ? nestMsg[0] : nestMsg;
      if (!errorMsg) errorMsg = 'Failed to save account';

      const isCodeError = /code already exists|unique code/i.test(errorMsg);
      const isNameError = /name already exists|same parent/i.test(errorMsg);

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
    : `${forceGroup ? 'New Group' : 'New Account'} under "${parentAccount?.name}"`;

  const inheritedType = editAccount?.account_type ?? parentAccount?.account_type;

  return (
    <Modal
      title={title}
      open={isOpen}
      onCancel={onClose}
      onOk={handleSubmit}
      confirmLoading={loading}
      okText={editAccount ? 'Update' : 'Create'}
      destroyOnHidden
      width={480}
    >
      <Form form={form} layout="vertical" className="mt-4">
        <Form.Item
          label="Code"
          name="code"
          rules={[{ required: true, message: 'Code is required' }]}
        >
          <Input placeholder="Enter account code" className="font-mono" disabled={!!editAccount} />
        </Form.Item>

        <Form.Item
          label="Name"
          name="name"
          rules={[{ required: true, message: 'Account name is required' }]}
        >
          <Input placeholder="Enter account name" autoFocus />
        </Form.Item>

        <div className="flex gap-6 mb-4">
          <div>
            <div className="text-xs text-gray-400 mb-1">Type (from parent)</div>
            <Tag color="blue" style={{ margin: 0 }}>{inheritedType ?? '—'}</Tag>
          </div>
          <div>
            <div className="text-xs text-gray-400 mb-1">Currency</div>
            <Tag style={{ margin: 0 }} className="font-mono">{COA_CURRENCY}</Tag>
            <Text type="secondary" className="text-xs ml-2">all accounts use BIF</Text>
          </div>
        </div>

        <Form.Item label="Description" name="description">
          <Input.TextArea rows={2} placeholder="Optional description" />
        </Form.Item>

        <Form.Item name="is_group" valuePropName="checked">
          <Checkbox disabled={forceGroup}>This is a Group (can have sub-accounts)</Checkbox>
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
  primaryGroupName: string;
  searchQ: string;
  onToggle: (id: number) => void;
  onEdit: (acc: Account) => void;
  onDelete: (acc: Account) => void;
  onRestore: (acc: Account) => void;
  onLock: (acc: Account) => void;
  onAddChild: (parent: Account, asGroup?: boolean) => void;
  onHistory: (acc: Account) => void;
  onMove: (acc: Account) => void;
}

const AccountRow: React.FC<AccountRowProps> = ({
  account,
  level,
  isOpen,
  catColor,
  primaryGroupName,
  searchQ,
  onToggle,
  onEdit,
  onDelete,
  onRestore,
  onLock,
  onAddChild,
  onHistory,
  onMove,
}) => {
  const hasKids = !!(account.children && account.children.length > 0);
  // ── FIX: canDelete now checks the real `system_account` field (see Account
  // interface note above) instead of the always-undefined `is_predefined`. ──
  // Top-level rows: a system_account root is one of the 7 fixed primary groups
  // (read-only). Any other root is legacy data that must be re-parented.
  const isRoot = account.parent_id === null;
  const isPrimary = isRoot && !!account.system_account;
  const isLegacy = isRoot && !account.system_account;
  const canDelete = !isRoot && !account.is_locked && !account.system_account;
  // Edit is available for every account row, including locked/system rows.
  // Backend permissions and accounting safeguards remain authoritative.
  const canEdit = true;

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

      {/* Primary group (top-level ancestor) */}
      <div className="flex-shrink-0 truncate px-2" style={{ width: 190 }}>
        <Tag color="geekblue" style={{ margin: 0, fontSize: 10, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {primaryGroupName || '—'}
        </Tag>
      </div>

      {/* {isPrimary && (
        <Tag color="geekblue" style={{ fontSize: 10, lineHeight: '14px', padding: '0 4px', margin: '0 4px', flexShrink: 0 }}>
          Primary
        </Tag>
      )} */}
      {isLegacy && (
        <Tooltip title="Not one of the 7 primary groups. Re-parent its accounts under a primary group.">
          <Tag color="warning" style={{ fontSize: 10, lineHeight: '14px', padding: '0 4px', margin: '0 4px', flexShrink: 0 }}>
            Legacy
          </Tag>
        </Tooltip>
      )}

      {!account.is_active && (
        <Tag color="red" style={{ fontSize: 10, lineHeight: '14px', padding: '0 4px', margin: '0 4px', flexShrink: 0 }}>
          Inactive
        </Tag>
      )}

      {/* Currency badge */}
      {/* <div className="flex-shrink-0 w-16 flex justify-center">
        {account.currency ? (
          <span className="font-mono text-xs text-gray-500 bg-gray-100 rounded px-1.5 py-0.5">
            {account.currency}
          </span>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </div> */}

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
        style={{ width: 210 }}
      >
        {!isRoot && (
          <Tooltip title="Move to another primary group">
            <Button type="text" size="small" style={{ padding: '0 4px', height: 22 }} icon={<SwapOutlined style={{ fontSize: 12, color: '#7c3aed' }} />} onClick={(e) => { e.stopPropagation(); onMove(account); }} />
          </Tooltip>
        )}
        <Tooltip title="History">
          <Button
            type="text"
            size="small"
            style={{ padding: '0 4px', height: 22 }}
            icon={<HistoryOutlined style={{ fontSize: 12, color: '#6b7280' }} />}
            onClick={(e) => { e.stopPropagation(); onHistory(account); }}
          />
        </Tooltip>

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
        {isPrimary && account.is_active && (
          <Tooltip title="Add a group directly under this primary group">
            <Button type="text" size="small" style={{ padding: '0 4px', height: 22, fontSize: 11, color: '#16a34a' }} onClick={(e) => { e.stopPropagation(); onAddChild(account, true); }}>
              <PlusOutlined /> Group
            </Button>
          </Tooltip>
        )}
        {!isPrimary && account.is_active && account.is_group && !isLegacy && (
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

        {canEdit && (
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

        {account.is_active && !isRoot && (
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
  const [historyAccount, setHistoryAccount] = useState<Account | null>(null);
  const [forceGroup, setForceGroup] = useState(false);
  const [moveAccount, setMoveAccount] = useState<Account | null>(null);
  const [moveTargetId, setMoveTargetId] = useState<number | undefined>(undefined);
  const [moving, setMoving] = useState(false);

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
    primaryGroupName: string;
  }

  const flatRows = useMemo((): FlatRow[] => {
    const q = search.trim().toLowerCase();
    const rows: FlatRow[] = [];

    function walk(nodes: Account[], level: number, catColor: string, primaryGroupName = '') {
      for (const node of nodes) {
        if (activeCat && level === 0 && node.name !== activeCat) continue;
        if (!matchesSearch(node, q)) continue;

        const isOpen = q ? true : openNodes.has(node.id);
        const rootName = level === 0 ? (node.system_account ? node.name : 'Unassigned (legacy)') : primaryGroupName;
        rows.push({ account: node, level, isOpen, catColor, primaryGroupName: rootName });

        if (node.children && isOpen) {
          const color = level === 0 ? getCategoryColor(node.name) : catColor;
          walk(node.children, level + 1, color, rootName);
        }
      }
    }

    walk(accounts, 0, '#888');
    return rows;
  }, [accounts, openNodes, search, activeCat]);

  // Sidebar: exactly the 7 fixed primary groups (system roots), never legacy roots.
  const primaryGroups = useMemo(
    () =>
      PRIMARY_GROUP_ORDER.map((n) =>
        accounts.find(
          (a) =>
            a.parent_id === null &&
            !!a.system_account &&
            a.name.trim().toUpperCase() === n,
        ),
      ).filter((a): a is Account => !!a),
    [accounts],
  );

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

  const openNewChild = (parent: Account, asGroup = false) => {
    setEditAccount(null);
    setParentForNew(parent);
    setForceGroup(asGroup);
    setModalOpen(true);
  };

  const openMove = (account: Account) => {
    setMoveAccount(account);
    setMoveTargetId(undefined);
  };

  const handleMove = async () => {
    if (!moveAccount || !moveTargetId) return;
    try {
      setMoving(true);
      await api.post(`/accounting/coa/${moveAccount.id}/transfer`, { parent_id: moveTargetId });
      message.success(`"${moveAccount.name}" transferred successfully. Its complete hierarchy has been retained.`);
      setMoveAccount(null);
      setMoveTargetId(undefined);
      await fetchAccounts();
    } catch (err: any) {
      const nestMsg = err.response?.data?.message;
      message.error(Array.isArray(nestMsg) ? nestMsg[0] : nestMsg || 'Unable to transfer account/group');
    } finally {
      setMoving(false);
    }
  };

  const openEdit = (acc: Account) => {
    setEditAccount(acc);
    setParentForNew(null);
    setForceGroup(false);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setTimeout(() => {
      setEditAccount(null);
      setParentForNew(null);
      setForceGroup(false);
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
          <Tag color="geekblue" style={{ margin: 0 }}>7 fixed primary groups</Tag>
        </Space>
      </div>

      {/* Two-panel body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <div className="w-44 flex-shrink-0 border-r border-gray-100 bg-slate-50 flex flex-col overflow-hidden">
          <div className="px-3 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wider border-b border-gray-100">
            Primary Groups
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

            {primaryGroups.map((root) => {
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
              Account / Group
            </div>
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide px-2" style={{ width: 190 }}>
              Primary Group
            </div>
            {/* <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide text-center" style={{ width: 64 }}>
              Currency
            </div> */}
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide text-center" style={{ width: 80 }}>
              Type
            </div>
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide text-center" style={{ width: 64 }}>
              Status
            </div>
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide text-right" style={{ width: 210 }}>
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
                      : 'No primary groups found. Restart the API so they are created.'
                  }
                />
              ) : (
                flatRows.map(({ account, level, isOpen, catColor, primaryGroupName }) => (
                  <AccountRow
                    key={account.id}
                    account={account}
                    level={level}
                    isOpen={isOpen}
                    catColor={catColor}
                    primaryGroupName={primaryGroupName}
                    searchQ={search.trim().toLowerCase()}
                    onToggle={toggleNode}
                    onEdit={openEdit}
                    onDelete={handleDelete}
                    onRestore={handleRestore}
                    onLock={handleLock}
                    onAddChild={openNewChild}
                    onHistory={setHistoryAccount}
                    onMove={openMove}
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
        forceGroup={forceGroup}
      />

      <Modal
        title={`Move ${moveAccount?.is_group ? 'Group / Sub-group' : 'Ledger Account'} to another Primary Group`}
        open={!!moveAccount}
        onCancel={() => { if (!moving) { setMoveAccount(null); setMoveTargetId(undefined); } }}
        onOk={handleMove}
        okText="Transfer"
        confirmLoading={moving}
        okButtonProps={{ disabled: !moveTargetId }}
        destroyOnHidden
      >
        <div className="py-2 space-y-3">
          <div className="text-sm text-gray-600">{moveAccount?.code} · {moveAccount?.name}</div>
          <div className="text-xs text-gray-500">Current primary group: {(() => {
            if (!moveAccount) return '—';
            let current: Account | undefined = moveAccount;
            const map = new Map<number, Account>();
            const index = (nodes: Account[]) => nodes.forEach((node) => { map.set(node.id, node); if (node.children) index(node.children); });
            index(accounts);
            const seen = new Set<number>();
            while (current?.parent_id != null && !seen.has(current.id)) { seen.add(current.id); current = map.get(current.parent_id); }
            return current?.name ?? 'Unknown';
          })()}</div>
          <Select
            className="w-full"
            placeholder="Select destination primary group"
            value={moveTargetId}
            onChange={setMoveTargetId}
            options={primaryGroups.filter((group) => {
              if (!moveAccount) return true;
              let current: Account | undefined = moveAccount;
              const map = new Map<number, Account>();
              const index = (nodes: Account[]) => nodes.forEach((node) => { map.set(node.id, node); if (node.children) index(node.children); });
              index(accounts);
              const seen = new Set<number>();
              while (current?.parent_id != null && !seen.has(current.id)) { seen.add(current.id); current = map.get(current.parent_id); }
              return current?.id !== group.id;
            }).map((group) => ({ value: group.id, label: group.name }))}
          />
          <div className="text-xs text-amber-700 bg-amber-50 rounded p-2">Works for groups, sub-groups and ledger accounts. Moving a group/sub-group also moves its complete descendant hierarchy. Cross-type transfers (for example ASSET to EQUITY) are supported; account IDs and transaction references remain unchanged, while account type and normal balance are reclassified to the destination primary group.</div>
        </div>
      </Modal>

      <CoaHistoryDrawer account={historyAccount} onClose={() => setHistoryAccount(null)} />
    </div>
  );
};

export default ChartOfAccounts;