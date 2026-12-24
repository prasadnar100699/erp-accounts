import React, { useMemo, useState } from 'react';
import {
  Alert, Button, Card, Divider, Input, InputNumber, Modal, Space,
  Table, Tabs, Tag, Typography, message,
} from 'antd';
import { CheckCircleOutlined, ReloadOutlined, SearchOutlined, TeamOutlined } from '@ant-design/icons';
import type { ColumnsType, TableRowSelection } from 'antd/es/table';
import dayjs from 'dayjs';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import { CashierDateRangeFilter } from './components/CashierDateRangeFilter';
import {
  useStiInvoicesForPayment,
  useStiCashierGroups,
  useCreateStiCashierGroup,
  useUpdateStiCashierGroupItem,
  useMarkStiCashierGroupPaid,
  type StiCashInvoice,
  type StiCashGroup,
  type StiCashGroupItem,
} from './api/stiCashApi';

const { Text } = Typography;

type StiTab = 'ALL_STI' | 'PAYMENT_GROUPS';

const canBeGrouped = (row: StiCashInvoice) =>
  row.companyKey != null && row.clientId != null && row.contactPersonId != null &&
  (row.stiInvoicePaymentStatus || '').toUpperCase() !== 'PAID' &&
  !['PAID', 'CANCELLED', 'CANCELED'].includes((row.invoiceStatus || '').toUpperCase());
const groupingKey = (row: StiCashInvoice) => `${row.companyKey ?? ''}:${row.clientId ?? ''}:${row.contactPersonId ?? ''}`;

const StiCash: React.FC = () => {
  const [activeTab, setActiveTab] = useState<StiTab>('ALL_STI');
  const [search, setSearch] = useState('');
  const [range, setRange] = useState<[string, string]>(['2000-01-01', todayYmd()]);
  const [selectedIds, setSelectedIds] = useState<React.Key[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [draftAmounts, setDraftAmounts] = useState<Record<number, number>>({});
  const [narration, setNarration] = useState('');
  const [editedAmounts, setEditedAmounts] = useState<Record<number, number>>({});
  const invoicesQuery = useStiInvoicesForPayment(search, range);
  const groupsQuery = useStiCashierGroups();
  const createGroup = useCreateStiCashierGroup();
  const updateItem = useUpdateStiCashierGroupItem();
  const markPaid = useMarkStiCashierGroupPaid();

  const selectedInvoices = useMemo(
    () => (invoicesQuery.data ?? []).filter((row) => selectedIds.includes(row.id)),
    [invoicesQuery.data, selectedIds],
  );
  const selectedAnchor = selectedInvoices[0];
  const groupedInvoiceIds = new Set((groupsQuery.data ?? []).flatMap((group) => (group.items ?? []).map((item) => Number(item.invoiceId))));
  const groupCount = groupsQuery.data?.length ?? 0;
  const draftCount = (groupsQuery.data ?? []).filter((g) => g.status === 'DRAFT').length;

  const invoiceColumns: ColumnsType<StiCashInvoice> = [
    { title: 'STI Invoice No.', dataIndex: 'stiInvoiceNo', width: 145, fixed: 'left', render: (v: string, row) => <Space><Text strong code>{v || '—'}</Text>{groupedInvoiceIds.has(row.id) && <Tag color="blue">GROUPED</Tag>}</Space> },
    { title: 'Sales Invoice No.', dataIndex: 'salesInvoiceNo', width: 160, render: (v: string) => v || '—' },
    { title: 'Credit Note Amt.', dataIndex: 'creditNoteAmount', width: 145, align: 'right', render: (v: number) => formatCurrency(Number(v || 0)) },
    { title: 'Client', dataIndex: 'clientName', width: 180, ellipsis: true },
    { title: 'Contact Person', dataIndex: 'contactPersonName', width: 170, render: (v: string) => v || '—' },
    { title: 'Remark 1', dataIndex: 'r1', width: 190, ellipsis: true, render: (v: string) => v || '—' },
    { title: 'Remark 2', dataIndex: 'r2', width: 190, ellipsis: true, render: (v: string) => v || '—' },
    { title: 'Commission Amount', dataIndex: 'commissionAmount', width: 155, align: 'right', render: (v: number) => <Text strong>{formatCurrency(v)}</Text> },
    { title: 'Invoice Type', dataIndex: 'invoiceType', width: 140 },
    { title: 'Approval', dataIndex: 'approvalStatus', width: 110, render: () => <Tag color="green">APPROVED</Tag> },
    { title: 'Verified', key: 'verified', width: 90, render: () => <Tag color="green">YES</Tag> },
    { title: 'Invoice Status', dataIndex: 'invoiceStatus', width: 115, render: (v: string) => v || '—' },
    { title: 'Payment Status', dataIndex: 'stiInvoicePaymentStatus', width: 130, render: (v: string) => <Tag color={(v || '').toUpperCase() === 'PAID' ? 'green' : 'default'}>{(v || 'UNPAID').toUpperCase()}</Tag> },
    { title: 'Created Date', dataIndex: 'createdDate', width: 125, render: (v: string | null) => v ? dayjs(v).format('DD/MM/YYYY') : '—' },
  ];

  const rowSelection: TableRowSelection<StiCashInvoice> = {
    selectedRowKeys: selectedIds,
    onChange: (keys) => setSelectedIds(keys),
    getCheckboxProps: (record) => ({
      disabled: !canBeGrouped(record) || groupedInvoiceIds.has(record.id) || (!!selectedAnchor && groupingKey(record) !== groupingKey(selectedAnchor)),
    }),
  };

  const openCreateGroup = () => {
    if (selectedInvoices.length < 1) return;
    const amounts: Record<number, number> = {};
    selectedInvoices.forEach((row) => { amounts[row.id] = Number(row.commissionAmount || 0); });
    setDraftAmounts(amounts);
    setNarration('');
    setCreateOpen(true);
  };

  const submitCreateGroup = async () => {
    try {
      const result = await createGroup.mutateAsync({
        items: selectedInvoices.map((row) => ({ invoiceId: row.id, payableAmount: Number(draftAmounts[row.id] ?? row.commissionAmount) })),
        narration: narration.trim() || undefined,
      });
      message.success(`Draft group ${result.groupNo} created. Review its amounts, then mark it paid.`);
      setCreateOpen(false);
      setSelectedIds([]);
      setActiveTab('PAYMENT_GROUPS');
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Unable to create STI payment group.');
    }
  };

  const saveEditedAmount = async (group: StiCashGroup, item: StiCashGroupItem) => {
    const value = Number(editedAmounts[item.itemId] ?? item.payableAmount);
    if (!Number.isFinite(value) || value <= 0) { message.error('Payable amount must be greater than zero.'); return; }
    if (value === Number(item.payableAmount)) return;
    try {
      await updateItem.mutateAsync({ groupId: group.id, itemId: item.itemId, payableAmount: value });
      message.success('Payable amount updated.');
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Unable to update payable amount.');
    }
  };

  const groupColumns: ColumnsType<StiCashGroup> = [
    { title: 'Group No.', dataIndex: 'groupNo', width: 175, render: (v: string) => <Text strong code>{v}</Text> },
    { title: 'Client', dataIndex: 'clientName', width: 180 },
    { title: 'Contact Person', dataIndex: 'contactPersonName', width: 170 },
    { title: 'Invoices', dataIndex: 'invoiceCount', width: 85, align: 'center' },
    { title: 'Original Total', dataIndex: 'totalOriginalAmount', width: 145, align: 'right', render: (v: number) => formatCurrency(Number(v)) },
    { title: 'Payable Total', dataIndex: 'totalPayableAmount', width: 145, align: 'right', render: (v: number) => <Text strong>{formatCurrency(Number(v))}</Text> },
    { title: 'Status', dataIndex: 'status', width: 100, render: (v: string) => <Tag color={v === 'PAID' ? 'green' : v === 'DRAFT' ? 'orange' : 'default'}>{v}</Tag> },
    { title: 'Payment Date', dataIndex: 'paymentDate', width: 135, render: (v: string | null) => v ? dayjs(v).format('DD/MM/YYYY HH:mm:ss') : '—' },
    { title: 'Paid By', dataIndex: 'paidByName', width: 140, render: (v: string) => v || '—' },
    {
      title: 'Action', key: 'action', width: 145, fixed: 'right',
      render: (_, group) => group.status === 'DRAFT' ? (
        <Button
          type="primary"
          size="small"
          icon={<CheckCircleOutlined />}
          loading={markPaid.isPending}
          onClick={() => Modal.confirm({
            centered: true,
            title: 'Mark this STI expense payment as paid?',
            content: 'This confirms the cash payment and records it in the Daily Cash Report. Accounts will create the accounting voucher separately.',
            okText: 'Mark as Paid',
            cancelText: 'Cancel',
            onOk: async () => {
              try {
                await markPaid.mutateAsync(group.id);
                message.success(`${group.groupNo} marked as paid and recorded as an STI Expense.`);
              } catch (error: any) {
                message.error(error?.response?.data?.message || 'Unable to mark group paid.');
                throw error;
              }
            },
          })}
        >
          Mark as Paid
        </Button>
      ) : <Tag color="green">Completed</Tag>,
    },
  ];

  const allStiContent = (
    <>
      {invoicesQuery.error && <Alert type="error" showIcon message="Unable to load approved and verified STI invoices from Sales DB." style={{ margin: 8 }} />}
      <Table<StiCashInvoice>
        rowKey="id" size="small" loading={invoicesQuery.isLoading} dataSource={invoicesQuery.data ?? []} columns={invoiceColumns}
        rowSelection={rowSelection} scroll={{ x: 2125 }} pagination={{ pageSize: 20, size: 'small', showSizeChanger: true }}
        locale={{ emptyText: 'No approved and verified STI invoices found.' }}
      />
    </>
  );

  const paymentGroupsContent = (
    <>
      {groupsQuery.error && <Alert type="error" showIcon message="Unable to load STI cashier payment groups." style={{ margin: 8 }} />}
      <Table<StiCashGroup>
        rowKey="id" size="small" loading={groupsQuery.isLoading} dataSource={groupsQuery.data ?? []} columns={groupColumns}
        scroll={{ x: 1450 }} pagination={{ pageSize: 10, size: 'small', showSizeChanger: true }}
        expandable={{
          expandedRowRender: (group) => (
            <div style={{ padding: 8 }}>
              <Text type="secondary">Edit each STI invoice payable amount while the merged group is in DRAFT. The merged group payable total is recalculated automatically from the invoice amounts.</Text>
              <Table<StiCashGroupItem>
                rowKey="itemId" size="small" pagination={false} dataSource={group.items ?? []}
                columns={[
                  { title: 'STI Invoice', dataIndex: 'stiInvoiceNo' },
                  { title: 'Sales Invoice No.', dataIndex: 'salesInvoiceNo', render: (v: string) => v || '—' },
                  { title: 'Credit Note Amt.', dataIndex: 'creditNoteAmount', align: 'right', render: (v: number) => formatCurrency(Number(v || 0)) },
                  { title: 'Original Amount', dataIndex: 'originalAmount', align: 'right', render: (v: number) => formatCurrency(Number(v)) },
                  { title: 'Payable Amount', dataIndex: 'payableAmount', align: 'right', render: (v: number, item) => group.status === 'DRAFT' ? (
                    <InputNumber min={0.01} precision={2} style={{ width: 160 }} defaultValue={Number(v)} onChange={(value) => setEditedAmounts((prev) => ({ ...prev, [item.itemId]: Number(value ?? 0) }))} onBlur={() => saveEditedAmount(group, item)} />
                  ) : formatCurrency(Number(v)) },
                ]}
                summary={() => <Table.Summary.Row><Table.Summary.Cell index={0} colSpan={3}><Text strong>Merged STI Total</Text></Table.Summary.Cell><Table.Summary.Cell index={3} align="right"><Text strong>{formatCurrency((group.items ?? []).reduce((sum, item) => sum + Number(editedAmounts[item.itemId] ?? item.payableAmount), 0))}</Text></Table.Summary.Cell></Table.Summary.Row>}
              />
            </div>
          ),
        }}
        locale={{ emptyText: 'No STI payment groups created yet.' }}
      />
    </>
  );

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      <Card size="small" style={{ marginBottom: 8, borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Tabs
          size="small"
          activeKey={activeTab}
          onChange={(k) => setActiveTab(k as StiTab)}
          tabBarStyle={{ margin: 0, padding: '0 12px' }}
          items={[
            { key: 'ALL_STI', label: 'ALL STI' },
            {
              key: 'PAYMENT_GROUPS',
              label: `STI Expense Payments (${groupCount}${draftCount ? ` · ${draftCount} pending` : ''})`,
            },
          ]}
        />
      </Card>

      <Card size="small" style={{ marginBottom: 8, borderRadius: 8 }} styles={{ body: { padding: 10 } }}>
        <Space wrap>
          {activeTab === 'ALL_STI' && (
            <>
              <Input allowClear prefix={<SearchOutlined />} placeholder="Search STI, sales invoice, client or contact" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 310 }} />
              <CashierDateRangeFilter value={range} onChange={setRange} />
            </>
          )}
          <Button
            icon={<ReloadOutlined />}
            onClick={() => { invoicesQuery.refetch(); groupsQuery.refetch(); }}
            loading={invoicesQuery.isFetching || groupsQuery.isFetching}
          >
            Refresh
          </Button>
          {activeTab === 'ALL_STI' && (
            <Button type="primary" icon={<TeamOutlined />} disabled={selectedInvoices.length < 1} onClick={openCreateGroup}>
              Create Expense Payment ({selectedInvoices.length})
            </Button>
          )}
        </Space>
        {activeTab === 'ALL_STI' && selectedAnchor && (
          <div style={{ marginTop: 8 }}>
          </div>
        )}
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        {activeTab === 'ALL_STI' ? allStiContent : paymentGroupsContent}
      </Card>

      <Modal
        title="Create STI Expense Payment" open={createOpen} width={850} onCancel={() => setCreateOpen(false)}
        onOk={submitCreateGroup} okText="Create Draft Group" confirmLoading={createGroup.isPending}
      >
        <Alert type="info" showIcon message="Selected invoices belong to the same company, client and contact person." description="You can pay one invoice individually or combine multiple invoices. Creating this payment does not mark invoices paid. Mark as Paid is a separate step." />
        <Divider />
        <Space direction="vertical" style={{ width: '100%' }}>
          <Input placeholder="Narration (optional)" value={narration} onChange={(e) => setNarration(e.target.value)} />
          <Table<StiCashInvoice>
            rowKey="id" size="small" pagination={false} dataSource={selectedInvoices}
            columns={[
              { title: 'STI Invoice', dataIndex: 'stiInvoiceNo' },
              { title: 'Sales Invoice No.', dataIndex: 'salesInvoiceNo', render: (v: string) => v || '—' },
              { title: 'Credit Note Amt.', dataIndex: 'creditNoteAmount', align: 'right', render: (v: number) => formatCurrency(Number(v || 0)) },
              { title: 'Original Amount', dataIndex: 'commissionAmount', align: 'right', render: (v: number) => formatCurrency(v) },
              { title: 'Payable Amount', dataIndex: 'id', align: 'right', render: (id: number, row) => (
                <InputNumber min={0.01} precision={2} style={{ width: 170 }} value={draftAmounts[id] ?? row.commissionAmount} onChange={(v) => setDraftAmounts((prev) => ({ ...prev, [id]: Number(v ?? 0) }))} />
              ) },
            ]}
          />
          <div style={{ textAlign: 'right' }}><Text strong>Group Payable Total: {formatCurrency(selectedInvoices.reduce((sum, row) => sum + Number(draftAmounts[row.id] ?? row.commissionAmount), 0))}</Text></div>
        </Space>
      </Modal>
    </div>
  );
};

export default StiCash;