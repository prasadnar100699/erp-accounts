import React, { useMemo, useState } from 'react';
import { Alert, Button, Card, Input, InputNumber, message, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useAvailableStisForGrouping, useCreateStiGroup, type AvailableStiInvoice } from '../api/expenseApi';

const { Text } = Typography;

const AvailableStiTab: React.FC = () => {
  const [search, setSearch] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
  const [amounts, setAmounts] = useState<Record<number, number>>({});
  const query = useAvailableStisForGrouping(search.trim());
  const createGroup = useCreateStiGroup();
  const rows = query.data ?? [];

  const selected = useMemo(
    () => rows.filter((row) => selectedKeys.includes(row.id)),
    [rows, selectedKeys],
  );
  const selectedClientId = selected[0]?.clientId ?? null;
  const selectedClientName = selected[0]?.clientName ?? '';
  const selectedTotal = selected.reduce(
    (sum, row) => sum + Number(amounts[row.id] ?? row.expenseAmount),
    0,
  );

  const columns: ColumnsType<AvailableStiInvoice> = [
    {
      title: 'Expense No.',
      dataIndex: 'expenseNo',
      width: 145,
      fixed: 'left',
      render: (v: string) => <Text strong style={{ fontFamily: 'monospace' }}>{v}</Text>,
    },
    { title: 'Sales Invoice', dataIndex: 'salesInvoiceNo', width: 150 },
    {
      title: 'Client',
      dataIndex: 'clientName',
      width: 190,
      ellipsis: true,
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    { title: 'Contact Person', dataIndex: 'contactPerson', width: 150, render: (v: string) => v || '—' },
    { title: 'Type', dataIndex: 'expenseType', width: 110, render: (v: string) => <Tag>{v || '—'}</Tag> },
    {
      title: 'Original Amount',
      dataIndex: 'expenseAmount',
      width: 145,
      align: 'right',
      render: (v: number) => <Text>{formatCurrency(v)}</Text>,
    },
    {
      title: 'Merged Amount',
      key: 'mergedAmount',
      width: 160,
      align: 'right',
      render: (_: unknown, row) => (
        <InputNumber
          min={0.01}
          precision={2}
          value={amounts[row.id] ?? row.expenseAmount}
          onChange={(value) =>
            setAmounts((prev) => ({ ...prev, [row.id]: Number(value ?? 0) }))
          }
          style={{ width: 130 }}
          formatter={(value) => (value == null ? '' : Number(value).toLocaleString('en-IN'))}
          parser={(value) => Number(String(value ?? '').replace(/,/g, ''))}
        />
      ),
    },
    { title: 'Date', dataIndex: 'date', width: 115, render: (v: string | null) => v ? v.slice(0, 10) : '—' },
  ];

  const submit = async () => {
    if (selected.length < 2) { message.warning('Select at least one expense to create a payment.'); return; }
    if (selected.some((row) => !Number.isFinite(amounts[row.id] ?? row.expenseAmount) || (amounts[row.id] ?? row.expenseAmount) <= 0)) {
      message.error('Every selected STI must have a merged amount greater than zero.');
      return;
    }
    try {
      const result: any = await createGroup.mutateAsync({
        clientId: selectedClientId,
        clientName: selectedClientName,
        items: selected.map((row) => ({
          expenseId: row.id,
          amount: Number(amounts[row.id] ?? row.expenseAmount),
        })),
      });
      message.success(result?.message ?? `Created STI group for ${selected.length} invoices.`);
      setSelectedKeys([]);
      setAmounts({});
      query.refetch();
    } catch (error: any) {
      message.error(error?.response?.data?.message ?? 'Could not create STI group.');
    }
  };

  return (
    <>
      <Card size="small" style={{ marginBottom: 8, borderRadius: 8 }} bodyStyle={{ padding: 10 }}>
        <Space wrap>
          <Input
            allowClear
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            prefix={<SearchOutlined />}
            placeholder="Search STI, invoice or client"
            style={{ width: 280 }}
          />
          <Button icon={<ReloadOutlined />} onClick={() => query.refetch()} loading={query.isFetching}>
            Refresh
          </Button>
          <Text type="secondary">Select one invoice for an individual expense or multiple invoices for a merged expense.</Text>
        </Space>
      </Card>

      {query.error && <Alert type="error" showIcon message="Unable to load approved STI invoices." style={{ marginBottom: 8 }} />}

      <Card size="small" style={{ borderRadius: 8 }} bodyStyle={{ padding: 0 }}>
        <Table<AvailableStiInvoice>
          rowKey="id"
          size="small"
          loading={query.isLoading}
          dataSource={rows}
          columns={columns}
          scroll={{ x: 1200 }}
          rowSelection={{
            selectedRowKeys: selectedKeys,
            onChange: (keys) => setSelectedKeys(keys),
            getCheckboxProps: (row) => ({
              disabled:
                selected.length > 0 &&
                (row.clientId !== selectedClientId || row.clientName !== selectedClientName),
            }),
          }}
          pagination={{ pageSize: 20, showSizeChanger: true, size: 'small' }}
          locale={{ emptyText: 'No approved, ungrouped STI invoices available.' }}
        />
      </Card>

      <Card size="small" style={{ marginTop: 8, borderRadius: 8 }} bodyStyle={{ padding: 12 }}>
        <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
          <Space wrap>
            <Text strong>{selected.length} selected</Text>
            {selectedClientName && <Tag color="blue">{selectedClientName}</Tag>}
            <Text type="secondary">Merged group total:</Text>
            <Text strong>{formatCurrency(selectedTotal)}</Text>
          </Space>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={selected.length < 2 || selected.some((row) => Number(amounts[row.id] ?? row.expenseAmount) <= 0)}
            loading={createGroup.isPending}
            onClick={submit}
          >
            Create Expense Payment
          </Button>
        </Space>
      </Card>
    </>
  );
};

export default AvailableStiTab;
