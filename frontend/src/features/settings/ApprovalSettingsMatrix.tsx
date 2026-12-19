import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  Input,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ReloadOutlined,
  SaveOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import api from '@/lib/api';

type CompanyUser = {
  user_key: number;
  emp_id?: string | null;
  full_name: string;
  username: string;
  email_id: string;
};

export interface ApprovalModuleConfig {
  key: string;
  code: string;
  name: string;
  endpoint: string;
}

interface ModuleRowState extends ApprovalModuleConfig {
  create_enabled: boolean;
  edit_enabled: boolean;
  delete_enabled: boolean;
  approver_ids: string[];
  dirty?: boolean;
}

// Add new modules here as you enable approvals for them
const APPROVAL_MODULES: ApprovalModuleConfig[] = [
  {
    key: 'coa',
    code: 'COA',
    name: 'Chart of Accounts',
    endpoint: '/accounting/coa/approval/settings',
  },
  { key: 'client_receipt', code: 'CLIENT_RECEIPT', name: 'Client Receipt Vouchers', endpoint: '/accounting/approvals/modules/CLIENT_RECEIPT/settings' },
  { key: 'vouchers', code: 'VOUCHERS', name: 'Vouchers (Receipt, Payment, Contra & Journal)', endpoint: '/accounting/approvals/modules/VOUCHERS/settings' },
  // Example for future modules:
  // {
  //   key: 'cash_expense',
  //   code: 'CASH_EXP',
  //   name: 'Cash Expenses',
  //   endpoint: '/accounting/cash-expenses/approval/settings',
  // },
];

const ApprovalSettingsMatrix: React.FC = () => {
  const [rows, setRows] = useState<ModuleRowState[]>([]);
  const [users, setUsers] = useState<CompanyUser[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, ...moduleResponses] = await Promise.all([
        api.get('/accounting/approvals/company-users'),
        ...APPROVAL_MODULES.map((m) =>
          api.get(m.endpoint).catch(() => ({ data: {} })),
        ),
      ]);

      setUsers(Array.isArray(usersRes.data) ? usersRes.data : []);
      setRows(
        APPROVAL_MODULES.map((mod, idx) => {
          const data = moduleResponses[idx]?.data || {};
          return {
            ...mod,
            create_enabled: !!(data.create_enabled ?? data.operations?.CREATE),
            edit_enabled: !!(data.edit_enabled ?? data.operations?.EDIT),
            delete_enabled: !!(data.delete_enabled ?? data.operations?.DELETE),
            approver_ids: (data.approver_ids || data.approvers?.map((u: any) => u.user_key) || []).map(String),
            dirty: false,
          };
        }),
      );
    } catch (error: any) {
      message.error(
        error.response?.data?.message || 'Unable to load approval settings',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateRow = (key: string, patch: Partial<ModuleRowState>) => {
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, ...patch, dirty: true } : r)),
    );
  };

  const toggleColumnAll = (
    field: 'create_enabled' | 'edit_enabled' | 'delete_enabled',
    checked: boolean,
  ) => {
    const visibleKeys = new Set(filteredRows.map((r) => r.key));
    setRows((prev) =>
      prev.map((r) =>
        visibleKeys.has(r.key) ? { ...r, [field]: checked, dirty: true } : r,
      ),
    );
  };

  const saveAllDirty = async () => {
    const dirtyRows = rows.filter((r) => r.dirty);
    if (!dirtyRows.length) return;

    setSaving(true);
    try {
      await Promise.all(
        dirtyRows.map((r) =>
          api.patch(r.endpoint, ['CLIENT_RECEIPT', 'VOUCHERS'].includes(r.code) ? {
            operations: { CREATE: r.create_enabled, EDIT: r.edit_enabled, DELETE: r.delete_enabled },
            approver_ids: [...new Set(r.approver_ids.map(Number))],
          } : {
            create_enabled: r.create_enabled, edit_enabled: r.edit_enabled, delete_enabled: r.delete_enabled,
            approver_ids: [...new Set(r.approver_ids.map(String))],
          }),
        ),
      );
      message.success('Approval settings saved');
      await load();
    } catch (error: any) {
      message.error(
        error.response?.data?.message || 'Unable to save approval settings',
      );
    } finally {
      setSaving(false);
    }
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const stats = useMemo(() => {
    let active = 0;
    let auto = 0;
    let off = 0;
    rows.forEach((r) => {
      const anyRule = r.create_enabled || r.edit_enabled || r.delete_enabled;
      if (!anyRule) off++;
      else if (r.approver_ids.length === 0) auto++;
      else active++;
    });
    return { active, auto, off, dirtyCount: rows.filter((r) => r.dirty).length };
  }, [rows]);

  const userOptions = useMemo(
    () =>
      users.map((u) => ({
        value: String(u.user_key),
        label: `${u.full_name} (${u.username})`,
      })),
    [users],
  );

  const colCheckState = (
    field: 'create_enabled' | 'edit_enabled' | 'delete_enabled',
  ) => {
    const total = filteredRows.length;
    const checkedCount = filteredRows.filter((r) => r[field]).length;
    return {
      checked: total > 0 && checkedCount === total,
      indeterminate: checkedCount > 0 && checkedCount < total,
    };
  };

  const columns: ColumnsType<ModuleRowState> = [
    {
      title: 'Module',
      dataIndex: 'name',
      key: 'name',
      width: 220,
      render: (_, row) => (
        <div>
          <div className="text-sm font-medium text-slate-800">{row.name}</div>
          <div className="font-mono text-[11px] uppercase text-slate-400">
            {row.code}
          </div>
        </div>
      ),
    },
    {
      title: () => {
        const s = colCheckState('create_enabled');
        return (
          <Checkbox
            checked={s.checked}
            indeterminate={s.indeterminate}
            onChange={(e) => toggleColumnAll('create_enabled', e.target.checked)}
          >
            Create
          </Checkbox>
        );
      },
      dataIndex: 'create_enabled',
      key: 'create_enabled',
      align: 'center',
      width: 100,
      render: (val: boolean, row) => (
        <Checkbox
          checked={val}
          onChange={(e) =>
            updateRow(row.key, { create_enabled: e.target.checked })
          }
        />
      ),
    },
    {
      title: () => {
        const s = colCheckState('edit_enabled');
        return (
          <Checkbox
            checked={s.checked}
            indeterminate={s.indeterminate}
            onChange={(e) => toggleColumnAll('edit_enabled', e.target.checked)}
          >
            Edit
          </Checkbox>
        );
      },
      dataIndex: 'edit_enabled',
      key: 'edit_enabled',
      align: 'center',
      width: 100,
      render: (val: boolean, row) => (
        <Checkbox
          checked={val}
          onChange={(e) =>
            updateRow(row.key, { edit_enabled: e.target.checked })
          }
        />
      ),
    },
    {
      title: () => {
        const s = colCheckState('delete_enabled');
        return (
          <Checkbox
            checked={s.checked}
            indeterminate={s.indeterminate}
            onChange={(e) => toggleColumnAll('delete_enabled', e.target.checked)}
          >
            Delete
          </Checkbox>
        );
      },
      dataIndex: 'delete_enabled',
      key: 'delete_enabled',
      align: 'center',
      width: 100,
      render: (val: boolean, row) => (
        <Checkbox
          checked={val}
          onChange={(e) =>
            updateRow(row.key, { delete_enabled: e.target.checked })
          }
        />
      ),
    },
    {
      title: (<Tooltip title="Multiple approvers can be assigned to the same module. Any assigned approver can review a request."><span>Approvers (multiple)</span></Tooltip>),
      dataIndex: 'approver_ids',
      key: 'approver_ids',
      render: (val: string[], row) => (
        <Select
          size="small"
          mode="multiple"
          allowClear
          showSearch
          maxTagCount="responsive"
          optionFilterProp="label"
          value={val}
          options={userOptions}
          onChange={(values) => updateRow(row.key, { approver_ids: values })}
          placeholder="Add one or more approvers"
          className="w-full"
        />
      ),
    },
    {
      title: 'Status',
      key: 'status',
      width: 120,
      align: 'center',
      render: (_, row) => {
        const anyRule =
          row.create_enabled || row.edit_enabled || row.delete_enabled;
        if (!anyRule) {
          return (
            <Tag color="default" style={{ margin: 0, fontSize: 11 }}>
              Off
            </Tag>
          );
        }
        if (row.approver_ids.length === 0) {
          return (
            <Tooltip title="No approvers assigned — requests will be auto-approved">
              <Tag color="gold" style={{ margin: 0, fontSize: 11 }}>
                Auto-approve
              </Tag>
            </Tooltip>
          );
        }
        return (
          <Tag color="green" style={{ margin: 0, fontSize: 11 }}>
            Active
          </Tag>
        );
      },
    },
  ];

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      {/* Compact Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Input
            size="small"
            allowClear
            prefix={<SearchOutlined className="text-slate-400" />}
            placeholder="Search modules"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 220 }}
          />
          <Tag color="green" style={{ margin: 0, fontSize: 11 }}>
            {stats.active} active
          </Tag>
          <Tag color="gold" style={{ margin: 0, fontSize: 11 }}>
            {stats.auto} auto-approve
          </Tag>
          <Tag color="default" style={{ margin: 0, fontSize: 11 }}>
            {stats.off} off
          </Tag>
        </div>

        <Space size="small">
          <Button
            size="small"
            icon={<ReloadOutlined />}
            onClick={() => void load()}
            loading={loading}
          >
            Refresh
          </Button>
          <Button
            size="small"
            type="primary"
            icon={<SaveOutlined />}
            loading={saving}
            disabled={stats.dirtyCount === 0}
            onClick={saveAllDirty}
          >
            Save{stats.dirtyCount > 0 ? ` (${stats.dirtyCount})` : ''}
          </Button>
        </Space>
      </div>

      {/* Matrix Table */}
      <Table
        rowKey="key"
        size="small"
        loading={loading}
        columns={columns}
        dataSource={filteredRows}
        pagination={false}
        rowClassName={(row) => (row.dirty ? 'bg-blue-50/40' : '')}
      />
    </div>
  );
};

export default ApprovalSettingsMatrix;
