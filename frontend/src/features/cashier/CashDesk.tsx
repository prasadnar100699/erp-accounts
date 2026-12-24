import api from '@/lib/api';
import React, { useEffect, useState } from 'react';
import { useCompany } from '@/context/CompanyContext';
import {
  Alert,
  Button,
  Card,
  Col,
  ConfigProvider,
  Form,
  Input,
  message,
  Modal,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  CheckCircleOutlined,
  FilePdfOutlined,
  PrinterOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useSalesDocumentPrint } from '@/components/common/pdf/useSalesDocumentPrint';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import {
  printCashSalesReceiveVoucherPdf,
  receiveCashSalesInvoice,
} from './api/cashierApi';
import {
  useReceiptModes,
  useMappedBanks,
  useCashLedgers,
} from './api/cashierReceiptApi';
import { PaymentModeFormFields } from './components/PaymentModeFormFields';
import { useCashSalesReceives, useCashSalesReceiveFilters } from './hooks/useCashSalesReceives';
import {
  isSettled,
  STATUS_LABEL,
  type CashStatus,
  type CashVoucherRow,
} from './types/cashVoucher.types';
import { CashierDateRangeFilter, todayDateRange } from './components/CashierDateRangeFilter';

const { Title, Text } = Typography;

const fmtDate = (v?: string | null) =>
  v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—';
const fmtAmount = (n: number, currencyCode?: string | null) =>
  formatCurrency(n, { currencyCode });
const todayStr = todayYmd;
const TAG_STYLE: React.CSSProperties = {
  margin: 0,
  fontSize: 11,
  lineHeight: '18px',
  padding: '0 6px',
};
const ACTION_BTN_STYLE: React.CSSProperties = {
  height: 22,
  padding: '0 8px',
  fontSize: 12,
};
const STATUS_OPTIONS: { value: CashStatus; label: string }[] = [
  { value: 'RECEIVED', label: STATUS_LABEL.RECEIVED },
  { value: 'NOT_RECEIVED', label: STATUS_LABEL.NOT_RECEIVED },
];

const CashDesk: React.FC = () => {
  const { print: printSalesInvoice, printingId } = useSalesDocumentPrint();
  const [departmentIds, setDepartmentIds] = useState<number[]>([]);
  const [clientIds, setClientIds] = useState<number[]>([]);
  const [status, setStatus] = useState<CashStatus | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [range, setRange] = useState<[string, string]>(todayDateRange);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [recvRow, setRecvRow] = useState<CashVoucherRow | null>(null);
  const [recvForm] = Form.useForm<{
    paymentModeId: number;
    receivedFrom: string;
    narration?: string;
    bankId?: number;
    ledgerAccountId?: number;
    referenceNo?: string;
    bankName?: string;
    chequeNo?: string;
    chequeDate?: dayjs.Dayjs;
  }>();

  const company = useCompany();
  const companyKey = company?.company_key ?? undefined;
  const queryClient = useQueryClient();
  const receiptModesQ = useReceiptModes('CASH');
  const banksQ = useMappedBanks();
  const cashLedgersQ = useCashLedgers();
  const selectedModeId = Form.useWatch('paymentModeId', recvForm);
  const selectedMode = receiptModesQ.data?.find((mode) => mode.id === selectedModeId);
  const receiveMutation = useMutation({ mutationFn: receiveCashSalesInvoice });
  const todayPaymentModeKpisQ = useQuery({
    queryKey: ['cashier', 'cash-sales-payment-mode-kpis', companyKey, todayStr()],

    enabled: true,

    queryFn: async () => {
      console.log('[Cash Sales KPI] Calling API');

      const response = await api.get('/cashier/cash-sales-receives/kpis', {
        params: {
          companyKey,
          date: todayStr(),
        },
      });

      console.log('[Cash Sales KPI] API response:', response.data);

      return response.data?.data;
    },

    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    console.log('[Cash Sales KPI] Query state:', {
      companyKey,
      date: todayStr(),
      loading: todayPaymentModeKpisQ.isLoading,
      fetching: todayPaymentModeKpisQ.isFetching,
      error: todayPaymentModeKpisQ.error,
      data: todayPaymentModeKpisQ.data,
    });
  }, [
    companyKey,
    todayPaymentModeKpisQ.isLoading,
    todayPaymentModeKpisQ.isFetching,
    todayPaymentModeKpisQ.error,
    todayPaymentModeKpisQ.data,
  ]);
  
  const recvFilters = useCashSalesReceiveFilters(companyKey);
  const recvQ = useCashSalesReceives({
    companyKey,
    departmentIds,
    clientIds,
    status,
    search: debouncedSearch,
    dateRange: range,
    page,
    pageSize,
  });
  const summary = recvQ.data?.summary;
  const rows = recvQ.data?.rows ?? [];
  // Cash Sales accepts only physical Cash or IBB M Plus. Keep this allow-list
  // in the UI even if additional payment modes are enabled in master data.
  const allowedPaymentModeNames = new Set(['cash', 'ibb m plus']);
  const receiptModes = (receiptModesQ.data ?? []).filter((mode) =>
    allowedPaymentModeNames.has(mode.name.trim().toLowerCase()),
  );

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [departmentIds, clientIds, status, range, debouncedSearch, pageSize]);

  useEffect(() => {
    if (!recvRow || !receiptModes.length || recvForm.getFieldValue('paymentModeId')) return;
    const first = receiptModes.find((mode) => mode.category === 'CASH') ?? receiptModes[0];
    recvForm.setFieldValue('paymentModeId', first.id);
  }, [recvRow, receiptModes, recvForm]);

  const openReceive = (row: CashVoucherRow) => {
    recvForm.resetFields();
    recvForm.setFieldsValue({
      receivedFrom: row.party || '',
      narration: `Cash sales received - Sales Invoice ${row.voucherNo}`,
    });
    setRecvRow(row);
  };

  const submitReceive = async () => {
    if (!recvRow) return;
    const values = await recvForm.validateFields();
    const row = recvRow;
    setBusyKey(row.key);
    receiveMutation.mutate(
      {
        invoiceId: row.sourceId,
        receiptDate: todayStr(),
        receivedFrom: values.receivedFrom.trim(),
        paymentModeId: values.paymentModeId,
        narration: values.narration?.trim() || undefined,
        bankId: values.bankId,
        ledgerAccountId: values.ledgerAccountId,
        referenceNo: values.referenceNo?.trim() || undefined,
        bankName: values.bankName?.trim() || undefined,
        chequeNo: values.chequeNo?.trim() || undefined,
        chequeDate: values.chequeDate?.format('YYYY-MM-DD'),
      },
      {
        onSuccess: () => {
          message.success('Cash sales receipt recorded and posted to ledger');
          queryClient.invalidateQueries({ queryKey: ['cashier'] });
          queryClient.invalidateQueries({ queryKey: ['cashier', 'cash-sales-payment-mode-kpis'] });
          setRecvRow(null);
          recvForm.resetFields();
        },
        onError: (error: any) =>
          message.error(
            error?.response?.data?.message ||
              (error instanceof Error ? error.message : 'Failed to receive cash sales'),
          ),
        onSettled: () => setBusyKey(null),
      },
    );
  };

  const printReceiptVoucher = async (row: CashVoucherRow) => {
    const raw = row.raw;
    const cashTransactionId =
      typeof raw === 'object' && raw !== null && 'cashTransactionId' in raw
        ? raw.cashTransactionId
        : null;
    if (
      typeof cashTransactionId !== 'number' ||
      !Number.isInteger(cashTransactionId) ||
      cashTransactionId <= 0
    ) {
      message.warning('No cash transaction for this row');
      return;
    }

    try {
      await printCashSalesReceiveVoucherPdf(cashTransactionId);
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : 'Failed to print cash sales receipt voucher',
      );
    }
  };

  const columns: ColumnsType<CashVoucherRow> = [
    {
      title: 'Sales Invoice No.',
      dataIndex: 'salesInvoiceNo',
      width: 150,
      fixed: 'left',
      sorter: (a, b) => (a.salesInvoiceNo || '').localeCompare(b.salesInvoiceNo || ''),
      render: (value: string | null | undefined) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {value || '—'}
        </Text>
      ),
    },
    {
      title: 'Voucher No. Details',
      dataIndex: 'receiptNo',
      width: 165,
      render: (value: string | null | undefined) => (
        <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {value || '—'}
        </Text>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'date',
      width: 110,
      align: 'center',
      sorter: (a, b) =>
        new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime(),
      render: fmtDate,
    },
    {
      title: 'Department',
      dataIndex: 'department',
      width: 140,
      ellipsis: { showTitle: false },
      render: (value: string) => <Tooltip title={value}>{value || '—'}</Tooltip>,
    },
    {
      title: 'Discount',
      dataIndex: 'discountAmount',
      width: 130,
      align: 'right',
      render: (value: number | null, row) =>
        value == null ? '—' : (
          <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
            {fmtAmount(value, row.currency)}
          </Text>
        ),
    },
    {
      title: 'Tax',
      dataIndex: 'taxAmount',
      width: 130,
      align: 'right',
      render: (value: number | null, row) =>
        value == null ? '—' : (
          <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
            {fmtAmount(value, row.currency)}
          </Text>
        ),
    },
    {
      title: 'Total',
      dataIndex: 'amount',
      width: 145,
      align: 'right',
      sorter: (a, b) => a.amount - b.amount,
      render: (value: number, row) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {fmtAmount(value, row.currency)}
        </Text>
      ),
    },
    {
      title: 'Client',
      dataIndex: 'party',
      width: 240,
      ellipsis: { showTitle: false },
      render: (value: string) => <Tooltip title={value}>{value || '—'}</Tooltip>,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 115,
      align: 'center',
      render: (value: CashStatus) => (
        <Tag color={isSettled(value) ? 'green' : 'red'} style={{ ...TAG_STYLE, fontWeight: 500 }}>
          {STATUS_LABEL[value]}
        </Tag>
      ),
    },
    {
      title: 'Action',
      key: 'action',
      width: 145,
      align: 'center',
      fixed: 'right',
      render: (_, row) => (
        <Space size={2}>
          <Tooltip title="Print sales invoice (PDF)">
            <Button
              type="text"
              size="small"
              style={ACTION_BTN_STYLE}
              icon={<FilePdfOutlined />}
              loading={printingId === row.sourceId}
              onClick={() => printSalesInvoice(Number(row.sourceId), 'SI')}
            />
          </Tooltip>
          {isSettled(row.status) ? (
            <Tooltip title="Print cash sales receipt voucher">
              <Button
                type="text"
                size="small"
                style={ACTION_BTN_STYLE}
                icon={<PrinterOutlined />}
                onClick={() => printReceiptVoucher(row)}
              />
            </Tooltip>
          ) : (
            <Button
              size="small"
              type="primary"
              style={ACTION_BTN_STYLE}
              icon={<CheckCircleOutlined />}
              loading={busyKey === row.key}
              onClick={() => openReceive(row)}
            >
              Receive
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const kpi = (label: string, value: React.ReactNode, color: string) => (
    <Col xs={12} sm={8} md={4}>
      <Card
        size="small"
        style={{ borderRadius: 8, borderLeft: `3px solid ${color}`, height: '100%' }}
        styles={{ body: { padding: '6px 10px' } }}
      >
        <Text
          type="secondary"
          ellipsis={{ tooltip: label }}
          style={{ fontSize: 11, display: 'block' }}
        >
          {label}
        </Text>
        <div
          style={{
            fontSize: 15,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {value}
        </div>
      </Card>
    </Col>
  );

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
        <Title level={5} style={{ margin: 0 }}>Cash Sales</Title>
      </Card>

      <Row gutter={[8, 8]} style={{ marginBottom: 4 }}>
        {kpi("Today's total Cash Sales", fmtAmount(todayPaymentModeKpisQ.data?.cashTotal ?? 0), '#1677ff')}
        {kpi('Total IBB M Plus Sales', fmtAmount(todayPaymentModeKpisQ.data?.ibbMPlusTotal ?? 0), '#13c2c2')}
        {kpi('Total Amount', fmtAmount(summary?.totalAmount ?? 0), '#1677ff')}
        {kpi('Entries', recvQ.data?.total ?? 0, '#722ed1')}
        {kpi(
          `Not Received (${summary?.pendingCount ?? 0})`,
          fmtAmount(summary?.pendingAmount ?? 0),
          '#f5222d',
        )}
        {kpi(
          `Received (${summary?.receivedCount ?? 0})`,
          fmtAmount(summary?.receivedAmount ?? 0),
          '#52c41a',
        )}
      </Row>

      <Card
        size="small"
        style={{ marginBottom: 4, borderRadius: 8 }}
        styles={{ body: { padding: '8px 10px' } }}
      >
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <Space wrap={false} size={6} style={{ width: 'max-content', minWidth: '100%' }}>
            <Select
              size="small"
              mode="multiple"
              allowClear
              showSearch
              optionFilterProp="label"
              maxTagCount="responsive"
              placeholder="Department (all)"
              loading={recvFilters.isLoading}
              value={departmentIds}
              onChange={setDepartmentIds}
              style={{ width: 200, marginRight: 6 }}
              options={(recvFilters.data?.departments ?? []).map((department) => ({
                value: department.id,
                label: `${department.name} (${department.count})`,
              }))}
            />
            <Select
              size="small"
              mode="multiple"
              allowClear
              showSearch
              optionFilterProp="label"
              maxTagCount="responsive"
              placeholder="Client (all)"
              loading={recvFilters.isLoading}
              value={clientIds}
              onChange={setClientIds}
              style={{ width: 220 }}
              options={(recvFilters.data?.clients ?? []).map((client) => ({
                value: client.id,
                label: `${client.name} (${client.count})`,
              }))}
            />
            <Select
              size="small"
              allowClear
              placeholder="Status"
              value={status}
              onChange={(value) => setStatus(value ?? null)}
              style={{ width: 130 }}
              options={STATUS_OPTIONS}
            />
            <CashierDateRangeFilter value={range} onChange={setRange} />
            <Input
              size="small"
              placeholder="Invoice no or client…"
              prefix={<SearchOutlined />}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              allowClear
              style={{ width: 200 }}
            />
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={() => { recvQ.refetch(); todayPaymentModeKpisQ.refetch(); }}
              loading={recvQ.isFetching || todayPaymentModeKpisQ.isFetching}
            >
              Refresh
            </Button>
          </Space>
        </div>
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <ConfigProvider
          theme={{
            components: {
              Table: {
                cellPaddingBlockSM: 3,
                cellPaddingInlineSM: 8,
                cellFontSizeSM: 12,
                headerBg: '#fafafa',
              },
            },
          }}
        >
          <Table<CashVoucherRow>
            columns={columns}
            dataSource={rows}
            rowKey="key"
            loading={recvQ.isLoading}
            size="small"
            scroll={{ x: 1200 }}
            pagination={{
              current: page,
              pageSize,
              total: recvQ.data?.total ?? 0,
              size: 'small',
              showSizeChanger: true,
              showTotal: (total, rangeValues) =>
                `${rangeValues[0]}-${rangeValues[1]} of ${total}`,
              onChange: (nextPage, nextPageSize) => {
                setPage(nextPage);
                if (nextPageSize !== pageSize) setPageSize(nextPageSize);
              },
            }}
            locale={{
              emptyText: recvQ.error
                ? 'Cash sales failed to load. Try Refresh.'
                : 'No cash sales found',
            }}
          />
        </ConfigProvider>
      </Card>

      <Modal
        title="Confirm Cash Sales Receipt"
        open={!!recvRow}
        centered
        okText="Receive Sales Cash"
        confirmLoading={!!(recvRow && busyKey === recvRow.key)}
        okButtonProps={{ disabled: receiptModesQ.isLoading || receiptModes.length === 0 }}
        onCancel={() => {
          setRecvRow(null);
          recvForm.resetFields();
        }}
        onOk={submitReceive}
        destroyOnHidden
      >
        <div style={{ marginBottom: 18, color: '#667085' }}>
          Receiving this cash posts the invoice to the ledger immediately.
        </div>
        {recvRow && (
          <div
            style={{
              marginBottom: 20,
              padding: '14px 16px',
              border: '1px solid #e8edf3',
              borderRadius: 10,
              background: '#f8fafc',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
              <div style={{ minWidth: 0 }}>
                <Text type="secondary" style={{ fontSize: 12 }}>Invoice</Text>
                <div style={{ marginTop: 4, fontWeight: 600 }}>{recvRow.voucherNo}</div>
                <Text type="secondary">{recvRow.party}</Text>
              </div>
              <div style={{ textAlign: 'right' }}>
                {recvRow.subtotalAmount != null && (
                  <div style={{ fontSize: 12, color: '#667085', lineHeight: 1.7 }}>
                    <div>Subtotal: {fmtAmount(recvRow.subtotalAmount, recvRow.currency)}</div>
                    <div>Discount: − {fmtAmount(recvRow.discountAmount ?? 0, recvRow.currency)}</div>
                    <div>Tax: + {fmtAmount(recvRow.taxAmount ?? 0, recvRow.currency)}</div>
                  </div>
                )}
                <Text type="secondary" style={{ fontSize: 12 }}>Total to collect</Text>
                <Title level={4} style={{ margin: '4px 0 0', whiteSpace: 'nowrap' }}>
                  {fmtAmount(recvRow.amount, recvRow.currency)}
                </Title>
              </div>
            </div>
          </div>
        )}
        {receiptModesQ.isError && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 12 }}
            message="Could not load payment modes. Close and try again."
          />
        )}
        {!receiptModesQ.isLoading && !receiptModesQ.isError && receiptModes.length === 0 && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 12 }}
            message="No active payment mode is enabled for cash sales."
          />
        )}
        <Form form={recvForm} layout="vertical">
          <Form.Item
            name="paymentModeId"
            label="Payment mode"
            rules={[{ required: true, message: 'Select the payment mode' }]}
          >
            <Select
              loading={receiptModesQ.isLoading}
              placeholder="Select payment mode"
              options={receiptModes.map((mode) => ({
                value: mode.id,
                label: mode.name,
              }))}
            />
          </Form.Item>
          {selectedMode && (
            <PaymentModeFormFields
              mode={selectedMode}
              banks={banksQ.data ?? []}
              cashLedgers={cashLedgersQ.data ?? []}
              banksLoading={banksQ.isLoading || cashLedgersQ.isLoading}
              showCashLedgerSelection={false}
            />
          )}
          <Form.Item
            name="receivedFrom"
            label="Received From"
            rules={[{ required: true, whitespace: true, message: 'Enter who handed over the cash' }]}
          >
            <Input maxLength={255} autoFocus />
          </Form.Item>
          <Form.Item name="narration" label="Narration">
            <Input.TextArea rows={3} maxLength={500} showCount />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default CashDesk;
