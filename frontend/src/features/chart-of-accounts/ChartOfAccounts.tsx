// src/features/chart-of-accounts/ChartOfAccounts.tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Input,
  InputNumber,
  Tag,
  Spin,
  Empty,
  Typography,
  Modal,
  Form,
  Checkbox,
  Divider,
  Popconfirm,
  message,
  Tooltip,
  Space,
  Select,
  Dropdown,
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
  MoreOutlined,
  FolderAddOutlined,
} from '@ant-design/icons';
import api from '@/lib/api';
import CoaHistoryDrawer from './CoaHistoryDrawer';
import CoaApprovalInboxModal from './CoaApprovalInboxModal';
import { useAuth } from '@/context/AuthContext';
import PartyLedgerFields, { buildPartyLedgerPayload } from '@/components/coa/PartyLedgerFields';
import LinkExistingPartyLedgerModal from '@/components/coa/LinkExistingPartyLedgerModal';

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
    (node.is_group ? 'group sub-group primary group' : 'ledger account').includes(q)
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
type CreateType = 'group' | 'subgroup' | 'ledger';

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editAccount?: Account | null;
  parentAccount?: Account | null;
  createType?: CreateType;
  accounts: Account[];
}

const AccountModal: React.FC<AccountModalProps> = ({
  isOpen, onClose, onSuccess, editAccount, parentAccount, createType = 'ledger', accounts,
}) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [editPartyMapping, setEditPartyMapping] = useState<any | null>(null);
  const [editOpeningBaseline, setEditOpeningBaseline] = useState<{
    debit: number;
    credit: number;
    historyId?: number;
    needsPosting: boolean;
    effectiveDate: string;
  } | null>(null);
  const [editOpeningLoading, setEditOpeningLoading] = useState(false);
  const { user } = useAuth();
  const companyKey = user?.company?.company_key;
  const fiscalPeriodId = Number(user?.fiscal?.fiscal_period_id || localStorage.getItem('current_fiscal_period_id')) || undefined;
  const primaryGroups = useMemo(() => accounts.filter(a => a.parent_id === null && a.system_account), [accounts]);
  const groups = useMemo(() => primaryGroups.flatMap(p => (p.children || []).filter(c => c.is_group).map(c => ({ ...c, primaryId: p.id }))), [primaryGroups]);
  const subGroups = useMemo(() => groups.flatMap(g => (g.children || []).filter(c => c.is_group).map(c => ({ ...c, groupId: g.id, primaryId: (g as any).primaryId }))), [groups]);

  useEffect(() => {
    if (!isOpen) return;
    if (editAccount) {
      setEditPartyMapping(null);
      setEditOpeningBaseline(null);
      setEditOpeningLoading(false);
      form.setFieldsValue({
        code: editAccount.code,
        name: editAccount.name,
        description: editAccount.description || '',
        is_group: editAccount.is_group,
        opening_debit: 0,
        opening_credit: 0,
      });
      if (editAccount.is_group || !companyKey) return;

      let cancelled = false;
      setEditOpeningLoading(true);
      const loadOpeningBalance = async () => {
        try {
          const mappingsResponse = await api.get('/accounting/party-ledger', {
            params: { company_key: companyKey },
          });
          const mappings = Array.isArray(mappingsResponse.data) ? mappingsResponse.data : [];
          const mapping = mappings.find(
            (row: any) => Number(row.coa_account_id) === Number(editAccount.id),
          );
          if (!mapping) return;

          const historyResponse = await api.get(
            `/accounting/coa/import/party-opening-balances/${mapping.party_type}/${mapping.party_id}`,
            { params: { company_key: companyKey } },
          );
          const historyRows = Array.isArray(historyResponse.data) ? historyResponse.data : [];
          const currentPeriodRows = historyRows
            .filter((row: any) => Number(row.fiscal_period_id) === fiscalPeriodId)
            .sort((a: any, b: any) =>
              Number(b.revision_no) - Number(a.revision_no) || Number(b.id) - Number(a.id),
            );
          const latest = currentPeriodRows[0];
          const baseline = {
            debit: Number(latest?.opening_debit ?? 0),
            credit: Number(latest?.opening_credit ?? 0),
            historyId: latest?.id ? Number(latest.id) : undefined,
            needsPosting: !!latest && !latest.journal_entry_id &&
              !['CANCELLED', 'REVERSED'].includes(String(latest.operation_status || '').toUpperCase()),
            effectiveDate: latest?.effective_date
              ? dayjs(latest.effective_date).format('YYYY-MM-DD')
              : dayjs().format('YYYY-MM-DD'),
          };
          if (!cancelled) {
            setEditPartyMapping(mapping);
            setEditOpeningBaseline(baseline);
            form.setFieldsValue({
              opening_debit: baseline.debit,
              opening_credit: baseline.credit,
            });
          }
        } catch {
          if (!cancelled) message.error('Unable to load party opening balance details');
        } finally {
          if (!cancelled) setEditOpeningLoading(false);
        }
      };
      void loadOpeningBalance();
      return () => { cancelled = true; };
    }
    setEditPartyMapping(null);
    setEditOpeningBaseline(null);
    setEditOpeningLoading(false);
    form.resetFields();
    if (createType === 'group') form.setFieldsValue({ primaryGroupId: parentAccount?.id });
    if (createType === 'subgroup' && parentAccount) {
      if (primaryGroups.some(p => p.id === parentAccount.id)) form.setFieldsValue({ primaryGroupId: parentAccount.id });
      else {
        const primary = primaryGroups.find(p => p.children?.some(g => g.id === parentAccount.id));
        form.setFieldsValue({ primaryGroupId: primary?.id, groupId: parentAccount.id });
      }
    }
    if (createType === 'ledger' && parentAccount) {
      if (primaryGroups.some(p => p.id === parentAccount.id)) form.setFieldsValue({ groupId: parentAccount.id });
      else if (parentAccount.parent_id == null) form.setFieldsValue({});
      else if (primaryGroups.some(p => p.children?.some(g => g.id === parentAccount.id))) {
        form.setFieldsValue({ groupId: parentAccount.id });
      } else {
        const parentGroup = groups.find(g => g.children?.some(sg => sg.id === parentAccount.id));
        if (parentGroup) form.setFieldsValue({ groupId: parentGroup.id, subGroupId: parentAccount.id });
      }
    }
  }, [isOpen, editAccount, form, createType, parentAccount, primaryGroups, groups, companyKey, fiscalPeriodId]);

  const selectedPrimaryId = Form.useWatch('primaryGroupId', form);
  const selectedGroupId = Form.useWatch('groupId', form);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);
      const isGroup = editAccount ? !!values.is_group : createType !== 'ledger';
      const payload: Record<string, any> = {
        name: values.name.trim(), description: values.description?.trim() || null,
        is_group: isGroup, allow_posting: !isGroup, currency: COA_CURRENCY,
      };
      if (editAccount) {
        if (editPartyMapping && editOpeningBaseline) {
          const debit = Number(values.opening_debit ?? 0);
          const credit = Number(values.opening_credit ?? 0);
          const amountsChanged =
            Math.round(debit * 100) !== Math.round(editOpeningBaseline.debit * 100) ||
            Math.round(credit * 100) !== Math.round(editOpeningBaseline.credit * 100);
          if (amountsChanged || editOpeningBaseline.needsPosting) {
            if (!companyKey) throw new Error('Company context is missing. Please re-login or select a company.');
            if (!fiscalPeriodId) throw new Error('Select a fiscal period before adding an opening balance.');
            payload.company_key = companyKey;
            payload.opening_balance = {
              enabled: true,
              debit,
              credit,
              effective_date: editOpeningBaseline.needsPosting
                ? editOpeningBaseline.effectiveDate
                : dayjs().format('YYYY-MM-DD'),
              fiscal_period_id: fiscalPeriodId,
              ...(editOpeningBaseline.needsPosting && editOpeningBaseline.historyId
                ? { history_id: editOpeningBaseline.historyId }
                : {}),
            };
          }
        }
        const response = await api.patch(`/accounting/coa/${editAccount.id}`, payload);
        if (response.data?.pending_approval) {
          message.success('Edit submitted for approval');
        } else if (response.data?.opening_balance_status === 'NO_CHANGE') {
          message.success('Opening balance already matches the General Ledger; no adjustment journal was needed.');
        } else if (response.data?.opening_balance_status === 'POSTED') {
          message.success('Account updated and opening balance adjustment posted to the General Ledger');
        } else {
          message.success('Account updated');
        }
      } else {
        let parentId: number | undefined;
        if (createType === 'group') parentId = values.primaryGroupId;
        if (createType === 'subgroup') parentId = values.groupId;
        if (createType === 'ledger') parentId = values.subGroupId || values.groupId;
        if (!parentId) { message.error('Select the parent group'); return; }
        payload.code = values.code.trim();
        payload.parent_id = parentId;
        Object.assign(payload, buildPartyLedgerPayload(values, companyKey));
        if (values.party_type && values.party_id) {
          if (!companyKey) throw new Error('Company context is missing. Please re-login or select a company.');
          try {
            const existing = await api.get(`/accounting/party-ledger/${values.party_type}/${values.party_id}`, { params: { company_key: companyKey } });
            if (existing.data?.coa_account_id) {
              throw new Error(`This party already has ledger ${existing.data.coa_code} - ${existing.data.coa_name}. Use the existing ledger instead.`);
            }
          } catch (checkError: any) {
            if (checkError?.message?.startsWith('This party already has ledger')) throw checkError;
            if (checkError?.response && checkError.response.status !== 404) throw checkError;
          }
        }
        const response = await api.post('/accounting/coa', payload);
        if (response.data?.pending_approval) {
          message.success('Creation submitted for approval');
        } else if (response.data?.opening_balance_status === 'POSTED') {
          message.success('Account and opening balance journal posted to the General Ledger');
        } else {
          message.success('Account created');
        }
      }
      onSuccess(); onClose();
    } catch (err: any) {
      if (err?.errorFields) return;
      const nestMsg = err.response?.data?.message;
      const errorMsg = Array.isArray(nestMsg) ? nestMsg[0] : nestMsg || err.message || 'Failed to save account';
      if (/code already exists|unique code/i.test(errorMsg)) form.setFields([{ name: 'code', errors: [errorMsg] }]);
      else if (/name already exists|same parent/i.test(errorMsg)) form.setFields([{ name: 'name', errors: [errorMsg] }]);
      message.error(errorMsg);
    } finally { setLoading(false); }
  };

  const title = editAccount ? 'Edit Account' : `Create ${createType === 'group' ? 'Group' : createType === 'subgroup' ? 'Sub-group' : 'Ledger Account'}`;
  const primaryOptions = primaryGroups.map(a => ({ value: a.id, label: `${a.code} · ${a.name}` }));
  const groupOptions = groups.filter(g => !selectedPrimaryId || (g as any).primaryId === selectedPrimaryId).map(g => ({ value: g.id, label: `${g.code} · ${g.name}` }));
  const ledgerGroupOptions = [
    ...primaryGroups.map(p => ({ value: p.id, label: `${p.code} · ${p.name} (Primary Group)` })),
    ...groups.map(g => ({ value: g.id, label: `${g.code} · ${g.name}` })),
  ];
  const subGroupOptions = subGroups.filter(g => g.groupId === selectedGroupId).map(g => ({ value: g.id, label: `${g.code} · ${g.name}` }));

  return (
    <Modal title={title} open={isOpen} onCancel={onClose} onOk={handleSubmit} confirmLoading={loading || editOpeningLoading}
      okText={editAccount ? 'Update' : 'Create'} destroyOnHidden width={500}>
      <Form form={form} layout="vertical" className="mt-4">
        {!editAccount && createType === 'group' && <Form.Item label="Primary Group" name="primaryGroupId" rules={[{ required: true, message: 'Select a primary group' }]}><Select showSearch optionFilterProp="label" placeholder="Select primary group" options={primaryOptions} onChange={() => form.setFieldValue('groupId', undefined)}/></Form.Item>}
        {!editAccount && createType === 'subgroup' && <>
          <Form.Item label="Primary Group" name="primaryGroupId" rules={[{ required: true, message: 'Select a primary group' }]}><Select showSearch optionFilterProp="label" placeholder="Select primary group" options={primaryOptions} onChange={() => form.setFieldValue('groupId', undefined)}/></Form.Item>
          <Form.Item label="Group" name="groupId" rules={[{ required: true, message: 'Select a group' }]}><Select showSearch optionFilterProp="label" placeholder="Select group" options={groupOptions}/></Form.Item>
        </>}
        {!editAccount && createType === 'ledger' && <>
          <Form.Item label="Group" name="groupId" rules={[{ required: true, message: 'Select a group' }]}><Select showSearch optionFilterProp="label" placeholder="Select group" options={ledgerGroupOptions} onChange={() => form.setFieldValue('subGroupId', undefined)}/></Form.Item>
          <Form.Item label="Sub-group" name="subGroupId"><Select allowClear showSearch optionFilterProp="label" placeholder="Optional – select sub-group" options={subGroupOptions} disabled={!selectedGroupId}/></Form.Item>
        </>}
        <Form.Item label="Code" name="code" rules={editAccount ? [] : [{ required: true, message: 'Code is required' }]}><Input placeholder="Enter account code" className="font-mono" disabled={!!editAccount}/></Form.Item>
        <Form.Item label="Name" name="name" rules={[{ required: true, message: 'Account name is required' }]}><Input placeholder="Enter account name" autoFocus/></Form.Item>
        <div className="flex gap-6 mb-4">
          <div><div className="text-xs text-gray-400 mb-1">Type</div><Tag color="blue" style={{ margin: 0 }}>{editAccount ? (editAccount.is_group ? 'Group' : 'Ledger Account') : createType === 'group' ? 'Group' : createType === 'subgroup' ? 'Sub-group' : 'Ledger Account'}</Tag></div>
          <div><div className="text-xs text-gray-400 mb-1">Currency</div><Tag style={{ margin: 0 }} className="font-mono">{COA_CURRENCY}</Tag><Text type="secondary" className="text-xs ml-2">all accounts use BIF</Text></div>
        </div>
        <Form.Item label="Description" name="description"><Input.TextArea rows={2} placeholder="Optional description"/></Form.Item>
        {!editAccount && createType === 'ledger' && <PartyLedgerFields form={form} enabled companyKey={companyKey} fiscalPeriodId={fiscalPeriodId} />}
        {editAccount && editPartyMapping && editOpeningBaseline && <>
          <Divider orientation="left" plain>Party opening balance</Divider>
          <Text type="secondary">Changes are posted as an Opening voucher adjustment using the entered debit and credit. Opening Balance Equity (3900) is not required.</Text>
          <Space size="middle" style={{ display: 'flex', marginTop: 12 }} align="start">
            <Form.Item label="Opening Debit" name="opening_debit" style={{ flex: 1 }}>
              <InputNumber min={0} precision={2} style={{ width: '100%' }} placeholder="0.00" />
            </Form.Item>
            <Form.Item label="Opening Credit" name="opening_credit" style={{ flex: 1 }}>
              <InputNumber min={0} precision={2} style={{ width: '100%' }} placeholder="0.00" />
            </Form.Item>
          </Space>
        </>}
        {editAccount && <Form.Item name="is_group" valuePropName="checked"><Checkbox>This is a Group (can have sub-accounts)</Checkbox></Form.Item>}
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
  onAddChild: (parent: Account, type: CreateType) => void;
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

      {/* Hierarchy type */}
      <div className="flex-shrink-0 w-28 flex justify-center">
        <Tag color={level === 0 ? 'geekblue' : !account.is_group ? 'orange' : level === 1 ? 'blue' : 'cyan'} style={{ fontSize: 10, lineHeight: '16px', padding: '0 5px', margin: 0 }}>
          {level === 0 ? 'Primary Group' : !account.is_group ? 'Ledger Account' : level === 1 ? 'Group' : 'Sub-group'}
        </Tag>
      </div>

      {/* Compact row actions: one Add dropdown and one More-actions popup */}
      <div className="flex items-center gap-1 flex-shrink-0 justify-end" style={{ width: 150 }}>
        {account.is_active && account.is_group && !isLegacy && (
          <Dropdown trigger={['click']} placement="bottomRight" menu={{
            items: [
              ...(isPrimary ? [{ key: 'group', icon: <FolderOutlined />, label: 'Group' }] : []),
              ...(level <= 1 ? [{ key: 'subgroup', icon: <FolderAddOutlined />, label: 'Sub-group' }] : []),
              { key: 'ledger', icon: <FileTextOutlined />, label: 'Ledger' },
            ],
            onClick: ({ key }) => onAddChild(account, key as CreateType),
          }}>
            <Tooltip title="Add Group, Sub-group or Ledger"><Button type="text" size="small" icon={<PlusOutlined style={{ color: '#16a34a' }} />} onClick={e => e.stopPropagation()}/></Tooltip>
          </Dropdown>
        )}
        <Dropdown trigger={['click']} placement="bottomRight" menu={{
          items: [
            { key: 'edit', icon: <EditOutlined />, label: 'Edit' },
            ...(!isRoot ? [{ key: 'move', icon: <SwapOutlined />, label: 'Move hierarchy' }] : []),
            { key: 'history', icon: <HistoryOutlined />, label: 'View history' },
            ...(account.is_active && !isRoot ? [{ key: 'lock', icon: <LockOutlined />, label: account.is_locked ? 'Unlock account' : 'Lock account' }] : []),
            ...(!account.is_active ? [{ key: 'restore', icon: <UndoOutlined />, label: 'Restore' }] : []),
            ...(account.is_active && canDelete ? [{ key: 'delete', danger: true, icon: <DeleteOutlined />, label: 'Delete (approval-controlled)' }] : []),
          ],
          onClick: ({ key }) => {
            if (key === 'edit') onEdit(account);
            if (key === 'move') onMove(account);
            if (key === 'history') onHistory(account);
            if (key === 'lock') onLock(account);
            if (key === 'restore') onRestore(account);
            if (key === 'delete') Modal.confirm({ title: `Submit deletion request for "${account.name}"?`, okText: 'Delete', okButtonProps: { danger: true }, onOk: () => onDelete(account) });
          },
        }}>
          <Tooltip title="More actions"><Button type="text" size="small" icon={<MoreOutlined />} onClick={e => e.stopPropagation()}/></Tooltip>
        </Dropdown>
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
  const [linkPartyModalOpen, setLinkPartyModalOpen] = useState(false);
  const [editAccount, setEditAccount] = useState<Account | null>(null);
  const [parentForNew, setParentForNew] = useState<Account | null>(null);
  const [historyAccount, setHistoryAccount] = useState<Account | null>(null);
  const [createType, setCreateType] = useState<CreateType>('ledger');
  const [moveAccount, setMoveAccount] = useState<Account | null>(null);
  const [moveTargetId, setMoveTargetId] = useState<number | undefined>(undefined);
  const [moving, setMoving] = useState(false);
  const [approvalInboxOpen, setApprovalInboxOpen] = useState(() => new URLSearchParams(window.location.search).get('approvals') === '1');
  const focusApprovalRequestId = new URLSearchParams(window.location.search).get('requestId');

  const moveTargetOptions = useMemo(() => {
    const flattened: Array<{ value: number; label: string }> = [];
    const visit = (nodes: Account[], depth = 0, path = '') => {
      nodes.forEach((node) => {
        const nodePath = path ? `${path} / ${node.name}` : node.name;
        if (node.is_group && node.is_active) {
          flattened.push({ value: node.id, label: `${'— '.repeat(depth)}${node.name} (${nodePath})` });
        }
        if (node.children?.length) visit(node.children, depth + 1, nodePath);
      });
    };
    visit(accounts);
    if (!moveAccount) return flattened;
    const excluded = new Set<number>();
    const collect = (node: Account) => {
      excluded.add(node.id);
      node.children?.forEach(collect);
    };
    collect(moveAccount);
    return flattened.filter((option) => !excluded.has(option.value) && option.value !== moveAccount.parent_id);
  }, [accounts, moveAccount]);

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
      const response = await api.delete(`/accounting/coa/${account.id}`);
      message.success(response.data?.pending_approval ? 'Deletion submitted for approval' : 'Account deactivated');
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

  const openNewChild = (parent: Account, type: CreateType) => {
    setEditAccount(null);
    setParentForNew(parent);
    setCreateType(type);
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
    setCreateType('ledger');
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setTimeout(() => {
      setEditAccount(null);
      setParentForNew(null);
      setCreateType('ledger');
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
          <Button onClick={() => setLinkPartyModalOpen(true)}>Link Existing Ledger</Button>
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
          <CoaApprovalInboxModal
            open={approvalInboxOpen}
            focusRequestId={focusApprovalRequestId}
            onActionSuccess={fetchAccounts}
            onClose={() => {
              setApprovalInboxOpen(false);
              if (window.location.search) navigate('/accounting/coa', { replace: true });
            }}
          />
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
            <Button size="small" type={approvalInboxOpen ? 'primary' : 'default'} style={{ fontSize: 12 }} onClick={() => setApprovalInboxOpen(v => !v)}>
              {approvalInboxOpen ? 'Hide Approval Center' : 'Approval Center'}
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
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide text-center" style={{ width: 112 }}>
              Type
            </div>
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide text-right" style={{ width: 150 }}>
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
      <LinkExistingPartyLedgerModal
        open={linkPartyModalOpen}
        onClose={() => setLinkPartyModalOpen(false)}
        onSuccess={fetchAccounts}
      />

      <AccountModal
        isOpen={modalOpen}
        onClose={closeModal}
        onSuccess={fetchAccounts}
        editAccount={editAccount}
        parentAccount={parentForNew}
        createType={createType}
        accounts={accounts}
      />

      <Modal
        title={`Move ${moveAccount?.is_group ? 'Group / Sub-group' : 'Ledger Account'} within Chart of Accounts`}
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
          <div className="text-xs text-gray-500">Current hierarchy: {(() => {
            if (!moveAccount) return '—';
            let current: Account | undefined = moveAccount;
            const map = new Map<number, Account>();
            const index = (nodes: Account[]) => nodes.forEach((node) => { map.set(node.id, node); if (node.children) index(node.children); });
            index(accounts);
            const seen = new Set<number>();
            while (current?.parent_id != null && !seen.has(current.id)) { seen.add(current.id); current = map.get(current.parent_id); }
            return current?.name ?? 'Unknown';
          })()}</div>
          <div className="text-xs font-medium text-gray-600">Destination group / sub-group</div>
          <Select
            className="w-full"
            showSearch
            optionFilterProp="label"
            placeholder="Select destination group or sub-group"
            value={moveTargetId}
            onChange={setMoveTargetId}
            options={moveTargetOptions}
          />
          <div className="text-xs text-amber-700 bg-amber-50 rounded p-2">Move a group, sub-group or ledger under any active group, including a group in another primary category. Moving a group also moves its entire descendant hierarchy. Account IDs and transaction references remain unchanged; account type and normal balance follow the destination primary group. A group cannot be moved into itself or one of its descendants.</div>
        </div>
      </Modal>

      <CoaHistoryDrawer account={historyAccount} onClose={() => setHistoryAccount(null)} />
    </div>
  );
};

export default ChartOfAccounts;