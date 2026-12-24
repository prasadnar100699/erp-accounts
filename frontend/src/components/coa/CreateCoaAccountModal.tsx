import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Form, Input, Select, Checkbox, Tag, message } from 'antd';
import { BookOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import PartyLedgerFields, { buildPartyLedgerPayload, SectionTitle } from './PartyLedgerFields';

/** Every account is held in BIF (enforced by the API as well). */
const COA_CURRENCY = 'BIF';

export const ACCOUNT_TYPE_OPTIONS = [
  { value: 'ASSET', label: 'Asset' },
  { value: 'LIABILITY', label: 'Liability' },
  { value: 'EQUITY', label: 'Equity' },
  { value: 'INCOME', label: 'Income' },
  { value: 'EXPENSE', label: 'Expense' },
] as const;

export type CreatedCoaAccount = {
  id: number;
  code: string;
  name: string;
  account_type: string;
  is_group: boolean;
  currency?: string | null;
  parent_id?: number | null;
};

type CoaTreeNode = {
  id: number;
  code: string;
  name: string;
  account_type: string;
  is_group: boolean;
  is_active?: boolean;
  parent_id: number | null;
  children?: CoaTreeNode[];
};

export interface CreateCoaAccountModalProps {
  open: boolean;
  onClose: () => void;
  /** Called after successful create with the new account */
  onSuccess: (account: CreatedCoaAccount) => void;
  /** Prefer creating under this parent (group). Type is inherited. */
  defaultParentId?: number | null;
  /** Default account type when no parent (e.g. EXPENSE for PE lines) */
  defaultAccountType?: string;
  /** Force ledger (not group), typical for journal line pickers */
  forceLedger?: boolean;
  title?: string;
  initialValues?: Record<string, any>;
}

function flattenGroups(nodes: CoaTreeNode[], level = 0): { id: number; label: string; account_type: string }[] {
  return nodes.flatMap((n) => {
    const isGroup = n.is_group && n.is_active !== false;
    const self = isGroup
      ? [{ id: n.id, label: `${'— '.repeat(level)}${n.code ? `${n.code} - ` : ''}${n.name}`, account_type: n.account_type }]
      : [];
    return [...self, ...flattenGroups(n.children ?? [], isGroup ? level + 1 : level)];
  });
}

/**
 * Reusable modal to create a Chart of Accounts account.
 * API: POST /accounting/coa  (same as Chart of Accounts page)
 */
export default function CreateCoaAccountModal({
  open,
  onClose,
  onSuccess,
  defaultParentId = null,
  defaultAccountType = 'EXPENSE',
  forceLedger = true,
  title = 'Create COA Account',
  initialValues,
}: CreateCoaAccountModalProps) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const { user } = useAuth();
  const companyKey = user?.company?.company_key;
  const fiscalPeriodId = Number(user?.fiscal?.fiscal_period_id || localStorage.getItem('current_fiscal_period_id')) || undefined;
  const isGroupChecked = Form.useWatch('is_group', form);
  const parentIdWatch = Form.useWatch('parent_id', form);

  const { data: tree = [], isLoading: treeLoading } = useQuery({
    queryKey: ['coa-tree'],
    queryFn: async () => ((await api.get('/accounting/coa/tree')).data || []) as CoaTreeNode[],
    enabled: open,
  });

  const parentOptions = useMemo(() => flattenGroups(tree), [tree]);

  const selectedParent = useMemo(() => {
    const id = parentIdWatch ?? defaultParentId;
    if (id == null) return null;
    return parentOptions.find((p) => p.id === Number(id)) ?? null;
  }, [parentIdWatch, defaultParentId, parentOptions]);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue({
      code: '',
      name: '',
      description: '',
      is_group: false,
      parent_id: defaultParentId ?? undefined,
      account_type: defaultAccountType,
      ...(initialValues ?? {}),
    });
  }, [open, defaultParentId, defaultAccountType, form, initialValues]);

  // Inherit type from parent when parent changes
  useEffect(() => {
    if (selectedParent?.account_type) form.setFieldValue('account_type', selectedParent.account_type);
  }, [selectedParent, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);

      const isGroup = forceLedger ? false : !!values.is_group;
      const payload: Record<string, any> = {
        code: values.code.trim(),
        name: values.name.trim(),
        description: values.description?.trim() || null,
        is_group: isGroup,
        allow_posting: !isGroup,
        currency: COA_CURRENCY,
        parent_id: values.parent_id != null && values.parent_id !== '' ? Number(values.parent_id) : null,
        account_type: String(selectedParent?.account_type || values.account_type || defaultAccountType).toUpperCase(),
        ...buildPartyLedgerPayload(values, companyKey),
      };

      if (values.party_type && values.party_id) {
        if (!companyKey) throw new Error('Company context is missing. Please re-login or select a company.');
        try {
          const existing = await api.get(`/accounting/party-ledger/${values.party_type}/${values.party_id}`, { params: { company_key: companyKey } });
          if (existing.data?.coa_account_id) {
            throw new Error(`This party already has ledger ${existing.data.coa_code} - ${existing.data.coa_name}. Select the existing ledger instead.`);
          }
        } catch (checkError: any) {
          if (checkError?.message?.startsWith('This party already has ledger')) throw checkError;
          // A 404 means no mapping exists; other API errors are surfaced.
          if (checkError?.response && checkError.response.status !== 404) throw checkError;
        }
      }

      const { data: created } = await api.post('/accounting/coa', payload);
      message.success(
        created.opening_balance_status === 'POSTED'
          ? 'Account and opening balance journal posted to the General Ledger'
          : 'Account created',
      );
      onSuccess({
        id: Number(created.id),
        code: created.code,
        name: created.name,
        account_type: created.account_type,
        is_group: !!created.is_group,
        currency: created.currency ?? null,
        parent_id: created.parent_id ?? null,
      });
      onClose();
    } catch (err: any) {
      if (err?.errorFields) return;
      const nestMsg = err?.response?.data?.message ?? (err?.response ? undefined : err?.message);
      const errorMsg = (Array.isArray(nestMsg) ? nestMsg[0] : nestMsg) || 'Failed to create account';
      if (/code already exists|unique code/i.test(errorMsg)) form.setFields([{ name: 'code', errors: [errorMsg] }]);
      else if (/name already exists|same parent/i.test(errorMsg)) form.setFields([{ name: 'name', errors: [errorMsg] }]);
      message.error(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title={
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-lg text-blue-700">
            <BookOutlined />
          </span>
          <div>
            <div className="text-base font-semibold text-slate-800">{title}</div>
            <div className="text-xs font-normal text-slate-500">Add the account, link its party and set the opening balance.</div>
          </div>
        </div>
      }
      open={open}
      onCancel={onClose}
      onOk={handleSubmit}
      confirmLoading={loading}
      okText="Create ledger"
      destroyOnClose
      centered
      width={680}
      zIndex={1100}
      styles={{ body: { maxHeight: 'calc(100vh - 210px)', overflowY: 'auto', overflowX: 'hidden', paddingRight: 6 } }}
    >
      <Form form={form} layout="vertical" requiredMark="optional" className="mt-3">
        <section className="rounded-xl border border-slate-200 p-4 pb-0">
          <SectionTitle
            title="Account details"
            extra={<Tag className="m-0 font-mono">{COA_CURRENCY}</Tag>}
          />
          <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-3">
            <Form.Item label="Code" name="code" rules={[{ required: true, message: 'Code is required' }]}>
              <Input placeholder="Account code" className="font-mono" />
            </Form.Item>
            <Form.Item className="sm:col-span-2" label="Name" name="name" rules={[{ required: true, message: 'Account name is required' }]}>
              <Input placeholder="Account name" autoFocus />
            </Form.Item>
          </div>
          <Form.Item label="Parent group" name="parent_id">
            <Select
              allowClear
              showSearch
              loading={treeLoading}
              placeholder="Select parent group"
              optionFilterProp="label"
              options={parentOptions.map((p) => ({ value: p.id, label: p.label }))}
            />
          </Form.Item>
          {!selectedParent && (
            <Form.Item label="Account type" name="account_type" rules={[{ required: true, message: 'Account type is required' }]}>
              <Select placeholder="Select account type" options={[...ACCOUNT_TYPE_OPTIONS]} />
            </Form.Item>
          )}
          {!forceLedger && (
            <Form.Item name="is_group" valuePropName="checked">
              <Checkbox>This is a group (can have sub-accounts)</Checkbox>
            </Form.Item>
          )}
          <Form.Item label="Description" name="description">
            <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} placeholder="Add a note" />
          </Form.Item>
        </section>

        <PartyLedgerFields form={form} enabled={!isGroupChecked} companyKey={companyKey} fiscalPeriodId={fiscalPeriodId} />
      </Form>
    </Modal>
  );
} 