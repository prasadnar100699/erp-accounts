import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Form,
  Input,
  Select,
  Checkbox,
  message,
} from 'antd';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import PartyLedgerFields, { buildPartyLedgerPayload } from './PartyLedgerFields';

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
  /** Force ledger (not group) — typical for journal line pickers */
  forceLedger?: boolean;
  title?: string;
}

function flattenGroups(
  nodes: CoaTreeNode[],
  level = 0,
): { id: number; label: string; account_type: string }[] {
  const out: { id: number; label: string; account_type: string }[] = [];
  for (const n of nodes) {
    if (n.is_group && n.is_active !== false) {
      const pad = level > 0 ? `${'— '.repeat(level)}` : '';
      out.push({
        id: n.id,
        label: `${pad}${n.code ? `${n.code} - ` : ''}${n.name}`,
        account_type: n.account_type,
      });
      if (n.children?.length) {
        out.push(...flattenGroups(n.children, level + 1));
      }
    } else if (n.children?.length) {
      out.push(...flattenGroups(n.children, level));
    }
  }
  return out;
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
}: CreateCoaAccountModalProps) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const { user } = useAuth();
  const companyKey = user?.company?.company_key;
  const fiscalPeriodId = Number(user?.fiscal?.fiscal_period_id || localStorage.getItem('current_fiscal_period_id')) || undefined;
  const partyTypeWatch = Form.useWatch('party_type', form);
  const partyIdWatch = Form.useWatch('party_id', form);
  const isGroupChecked = Form.useWatch('is_group', form);
  const parentIdWatch = Form.useWatch('parent_id', form);

  const { data: currencies = [] } = useQuery({
    queryKey: ['currencies'],
    queryFn: async () => {
      const res = await api.get('/accounting/currencies');
      return res.data || [];
    },
    enabled: open,
  });

  const { data: tree = [], isLoading: treeLoading } = useQuery({
    queryKey: ['coa-tree'],
    queryFn: async () => {
      const res = await api.get('/accounting/coa/tree');
      return (res.data || []) as CoaTreeNode[];
    },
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
      is_group: forceLedger ? false : false,
      currency: undefined,
      parent_id: defaultParentId ?? undefined,
      account_type: defaultAccountType,
    });
  }, [open, defaultParentId, defaultAccountType, forceLedger, form]);

  // Inherit type from parent when parent changes
  useEffect(() => {
    if (selectedParent?.account_type) {
      form.setFieldValue('account_type', selectedParent.account_type);
    }
  }, [selectedParent, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);

      const isGroup = forceLedger ? false : !!values.is_group;
      const parentId =
        values.parent_id != null && values.parent_id !== ''
          ? Number(values.parent_id)
          : null;

      const payload: Record<string, any> = {
        code: values.code.trim(),
        name: values.name.trim(),
        description: values.description?.trim() || null,
        is_group: isGroup,
        allow_posting: !isGroup,
        currency: isGroup ? undefined : values.currency || undefined,
        parent_id: parentId,
        account_type: (
          selectedParent?.account_type ||
          values.account_type ||
          defaultAccountType
        )
          .toString()
          .toUpperCase(),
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
          // A 404/empty mapping response means no mapping exists; other network errors are surfaced.
          if (checkError?.response && checkError.response.status !== 404) throw checkError;
        }
      }

      const res = await api.post('/accounting/coa', payload);
      const created = res.data;
      const account: CreatedCoaAccount = {
        id: Number(created.id),
        code: created.code,
        name: created.name,
        account_type: created.account_type,
        is_group: !!created.is_group,
        currency: created.currency ?? null,
        parent_id: created.parent_id ?? null,
      };

      if (created.opening_balance_status === 'POSTED') {
        message.success('Account and opening balance journal posted to the General Ledger');
      } else {
        message.success('Account created');
      }
      onSuccess(account);
      onClose();
    } catch (err: any) {
      if (err?.errorFields) return;

      const nestMsg = err?.response?.data?.message;
      let errorMsg = Array.isArray(nestMsg) ? nestMsg[0] : nestMsg;
      if (!errorMsg) errorMsg = 'Failed to create account';

      if (/code already exists|unique code/i.test(errorMsg)) {
        form.setFields([{ name: 'code', errors: [errorMsg] }]);
      } else if (/name already exists|same parent/i.test(errorMsg)) {
        form.setFields([{ name: 'name', errors: [errorMsg] }]);
      }
      message.error(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const needsAccountType = !selectedParent;

  return (
    <Modal
      title={title}
      open={open}
      onCancel={onClose}
      onOk={handleSubmit}
      confirmLoading={loading}
      okText="Create"
      destroyOnClose
      width={480}
      zIndex={1100}
    >
      <Form form={form} layout="vertical" className="mt-4">
        <Form.Item
          label="Code"
          name="code"
          rules={[{ required: true, message: 'Code is required' }]}
        >
          <Input placeholder="Enter account code" className="font-mono" />
        </Form.Item>

        <Form.Item
          label="Name"
          name="name"
          rules={[{ required: true, message: 'Account name is required' }]}
        >
          <Input placeholder="Enter account name" autoFocus />
        </Form.Item>

        <Form.Item label="Parent group (optional)" name="parent_id">
          <Select
            allowClear
            showSearch
            loading={treeLoading}
            placeholder="Select parent group"
            optionFilterProp="label"
            options={parentOptions.map((p) => ({
              value: p.id,
              label: p.label,
            }))}
          />
        </Form.Item>

        {needsAccountType && (
          <Form.Item
            label="Account Type"
            name="account_type"
            rules={[{ required: true, message: 'Account type is required' }]}
          >
            <Select placeholder="Select account type" options={[...ACCOUNT_TYPE_OPTIONS]} />
          </Form.Item>
        )}

        {!forceLedger && (
          <Form.Item name="is_group" valuePropName="checked">
            <Checkbox
              onChange={(e) => {
                if (e.target.checked) {
                  form.setFieldValue('currency', undefined);
                }
              }}
            >
              This is a Group (can have sub-accounts)
            </Checkbox>
          </Form.Item>
        )}

        <Form.Item label="Currency" name="currency">
          <Select
            showSearch
            allowClear
            disabled={!!isGroupChecked}
            placeholder={
              isGroupChecked
                ? 'Group accounts cannot have currency'
                : 'Optional — defaults to base currency'
            }
            optionFilterProp="label"
            options={currencies.map((c: any) => ({
              value: c.currency_code,
              label: `${c.currency_code} — ${c.currency_name}`,
            }))}
          />
        </Form.Item>

        <Form.Item label="Description" name="description">
          <Input.TextArea rows={2} placeholder="Optional description" />
        </Form.Item>
        <PartyLedgerFields
          form={form}
          enabled={!isGroupChecked && !forceLedger ? true : !isGroupChecked}
          companyKey={companyKey}
          fiscalPeriodId={fiscalPeriodId}
        />
      </Form>
    </Modal>
  );
}