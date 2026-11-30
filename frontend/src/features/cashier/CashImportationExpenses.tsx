import React, { useEffect, useState } from 'react';
import {
  Button,
  Card,
  Col,
  ConfigProvider,
  DatePicker,
  Form,
  Input,
  message,
  Modal,
  Row,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  DollarOutlined,
  DownloadOutlined,
  EyeOutlined,
  PrinterOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useCompany } from '@/context/CompanyContext';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useCashImportationExpenses } from './hooks/useCashImportationExpenses';
import {
  downloadCashAttachment,
  printCashPaymentVoucherPdf,
} from './api/cashierApi';
import { confirmCashPayment } from './api/purchaseCashExpenseApi';
import { confirmDmcCashPayment } from './api/dmcApi';
import { ImportationCashDetailModal } from './components/ImportationCashDetailModal';
import {
  isSettled,
  STATUS_LABEL,
  type CashStatus,
  type CashVoucherRow,
} from './types/cashVoucher.types';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

const fmtDate = (v?: string | null) =>
  v && dayjs(v).isValid() ? dayjs(v).format('DD MMM YYYY') : '—';
const fmtAmount = (n: number, currencyCode?: string | null) =>
  formatCurrency(n, { currencyCode });
const todayStr = () => dayjs().format('YYYY-MM-DD');
const TAG_STYLE: React.CSSProperties = {
  margin: 0,
  fontSize: 11,
  lineHeight: '18px',
  padding: '0 6px',
};
const BTN: React.CSSProperties = { height: 22, padding: '0 8px', fontSize: 12 };

type TypeTab = 'ALL' | 'PURCHASE_EXPENSE' | 'DMC';

const CashImportationExpenses: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ?? undefined;
  const queryClient = useQueryClient();

  const [typeTab, setTypeTab] = useState<TypeTab>('ALL');
  const [status, setStatus] = useState<CashStatus | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [viewTarget, setViewTarget] = useState<{
    sourceType: 'PURCHASE_EXPENSE' | 'DMC';
    sourceId: number;
    cashTransactionId?: number | null;
  } | null>(null);

  const [payRow, setPayRow] = useState<CashVoucherRow | null>(null);
  const [form] = Form.useForm<{ receiverName: string; narration?: string }>();

  const peMutation = useMutation({ mutationFn: confirmCashPayment });
  const dmcMutation = useMutation({ mutationFn: confirmDmcCashPayment });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [typeTab, status, range, debouncedSearch, pageSize]);

  const q = useCashImportationExpenses({
    companyKey,
    status,
    sourceType: typeTab === 'ALL' ? null : typeTab,
    search: debouncedSearch,
    dateRange: range
      ? [range[0].format('YYYY-MM-DD'), range[1].format('YYYY-MM-DD')]
      : null,
    page,
    pageSize,
  });

  const s = q.data?.summary;

  const openPay = (row: CashVoucherRow) => {
    form.resetFields();
    form.setFieldsValue({
      receiverName: '',
      narration: `Being cash paid towards ${row.party || row.voucherType} (${row.voucherNo})`,
    });
    setPayRow(row);
  };

  const submitPay = async () => {
    if (!payRow) return;
    const values = await form.validateFields();
    const row = payRow;
    const receiverName = values.receiverName.trim();
    const narration = values.narration?.trim() || undefined;

    const callbacks = {
      onSuccess: () => {
        message.success('Cash payment recorded');
        queryClient.invalidateQueries({ queryKey: ['cashier'] });
        setPayRow(null);
        form.resetFields();
      },
      onError: (e: any) =>
        message.error(
          e?.response?.data?.message ||
            (e instanceof Error ? e.message : 'Failed to record cash payment'),
        ),
    };

    if (row.sourceType === 'PURCHASE_EXPENSE') {
      peMutation.mutate(
        {
          expense_id: row.sourceId,
          payment_date: todayStr(),
          receiver_name: receiverName,
          narration,
        },
        callbacks,
      );
    } else if (row.sourceType === 'DMC') {
      dmcMutation.mutate(
        {
          dmc_id: row.sourceId,
          payment_date: todayStr(),
          receiver_name: receiverName,
          narration,
        },
        callbacks,
      );
    }
  };

  const printVoucher = async (row: CashVoucherRow) => {
    const id = (row.raw as any)?.cashTransactionId;
    if (!Number.isInteger(id) || id <= 0) {
      message.warning('No cash transaction voucher found for this row');
      return;
    }
    try {
      await printCashPaymentVoucherPdf(id);
    } catch (e) {
      message.error(e instanceof Error ? e.message : 'Failed to print voucher');
    }
  };

  const columns: ColumnsType<CashVoucherRow> = [
    {
      title: 'Voucher / Inv No.',
      dataIndex: 'voucherNo',
      width: 150,
      fixed: 'left',
      sorter: (a, b) => a.voucherNo.localeCompare(b.voucherNo),
      render: (v: string) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {v}
        </Text>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'date',
      width: 105,
      align: 'center',
      sorter: (a, b) =>
        new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime(),
      render: fmtDate,
    },
    {
      title: 'Type',
      dataIndex: 'voucherType',
      width: 135,
      render: (v: string, r) => (
        <Tag
          color={r.sourceType === 'DMC' ? 'purple' : 'blue'}
          style={TAG_STYLE}
        >
          {v}
        </Tag>
      ),
    },
    {
      title: 'Container No.',
      dataIndex: 'containerNo',
      width: 140,
      render: (v?: string | null) =>
        v ? (
          <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>{v}</Text>
        ) : (
          '—'
        ),
    },
    {
      title: 'Supplier / Expense / Purpose',
      dataIndex: 'party',
      width: 280,
      ellipsis: { showTitle: false },
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Amount',
      dataIndex: 'amount',
      width: 150,
      align: 'right',
      sorter: (a, b) => a.amount - b.amount,
      render: (v: number, r) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {fmtAmount(v, r.currency)}
        </Text>
      ),
    },
    {
      title: 'Attachment',
      key: 'attachment',
      width: 95,
      align: 'center',
      render: (_, r) => {
        const files = r.attachments ?? [];
        if (!files.length) return '—';
        return (
          <Space size={2}>
            {files.map((file) => (
              <Tooltip key={file.documentKey} title={file.fileName}>
                <Button
                  type="text"
                  size="small"
                  style={BTN}
                  icon={<DownloadOutlined />}
                  onClick={async () => {
                    try {
                      await downloadCashAttachment(
                        file.documentKey,
                        file.fileName,
                      );
                    } catch {
                      message.error('Failed to download attachment');
                    }
                  }}
                />
              </Tooltip>
            ))}
          </Space>
        );
      },
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 100,
      align: 'center',
      render: (st: CashStatus) => (
        <Tag
          color={isSettled(st) ? 'green' : 'red'}
          style={{ ...TAG_STYLE, fontWeight: 500 }}
        >
          {STATUS_LABEL[st]}
        </Tag>
      ),
    },
    {
      title: 'Action',
      key: 'action',
      width: 155,
      align: 'center',
      fixed: 'right',
      render: (_, r) => (
        <Space size={4}>
          <Tooltip title="View Details">
            <Button
              type="text"
              size="small"
              style={BTN}
              icon={<EyeOutlined />}
              onClick={() =>
                setViewTarget({
                  sourceType: r.sourceType as 'PURCHASE_EXPENSE' | 'DMC',
                  sourceId: r.sourceId,
                  cashTransactionId: (r.raw as any)?.cashTransactionId ?? null,
                })
              }
            />
          </Tooltip>

          {isSettled(r.status) ? (
            <Tooltip title="Print cash payment voucher">
              <Button
                type="text"
                size="small"
                style={BTN}
                icon={<PrinterOutlined />}
                onClick={() => printVoucher(r)}
              />
            </Tooltip>
          ) : (
            <Button
              size="small"
              type="primary"
              style={BTN}
              icon={<DollarOutlined />}
              loading={
                (peMutation.isPending || dmcMutation.isPending) &&
                payRow?.key === r.key
              }
              onClick={() => openPay(r)}
            >
              Cash Paid
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const kpi = (label: string, value: React.ReactNode, color: string) => (
    <Col xs={12} md={6}>
      <Card
        size="small"
        style={{ borderRadius: 8, borderLeft: `3px solid ${color}` }}
        styles={{ body: { padding: '8px 12px' } }}
      >
        <Text type="secondary" style={{ fontSize: 12 }}>
          {label}
        </Text>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{value}</div>
      </Card>
    </Col>
  );

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      <Card
        size="small"
        style={{ marginBottom: 4, borderRadius: 8 }}
        styles={{ body: { padding: 0 } }}
      >
        <Tabs
          size="small"
          tabBarGutter={16}
          tabBarStyle={{ margin: 0 }}
          style={{ padding: '0 10px' }}
          activeKey={typeTab}
          onChange={(k) => setTypeTab(k as TypeTab)}
          items={[
            { key: 'ALL', label: 'All Importation & DMC Cash' },
            { key: 'PURCHASE_EXPENSE', label: 'Purchase / Importation' },
            { key: 'DMC', label: 'DMC' },
          ]}
        />
      </Card>

      <Row gutter={8} style={{ marginBottom: 4 }}>
        {kpi('Total Amount', fmtAmount(s?.totalAmount ?? 0), '#1677ff')}
        {kpi('Entries', s?.totalCount ?? 0, '#722ed1')}
        {kpi(
          `Unpaid (${s?.pendingCount ?? 0})`,
          fmtAmount(s?.pendingAmount ?? 0),
          '#f5222d',
        )}
        {kpi(
          `Paid (${s?.receivedCount ?? 0})`,
          fmtAmount(s?.receivedAmount ?? 0),
          '#52c41a',
        )}
      </Row>

      <Card
        size="small"
        style={{ marginBottom: 4, borderRadius: 8 }}
        styles={{ body: { padding: '8px 10px' } }}
      >
        <Space wrap size={6}>
          <Select
            size="small"
            allowClear
            placeholder="Status"
            style={{ width: 120 }}
            value={status}
            onChange={(v) => setStatus(v ?? null)}
            options={[
              { value: 'PAID', label: 'Paid' },
              { value: 'UNPAID', label: 'Unpaid' },
            ]}
          />
          <RangePicker
            size="small"
            value={range}
            format="DD-MMM-YYYY"
            style={{ width: 220 }}
            onChange={(v) =>
              setRange(v && v[0] && v[1] ? [v[0], v[1]] : null)
            }
          />
          <Input
            size="small"
            placeholder="Voucher no, container, supplier, purpose…"
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ width: 260 }}
          />
          <Button
            size="small"
            icon={<ReloadOutlined />}
            onClick={() => q.refetch()}
            loading={q.isFetching}
          >
            Refresh
          </Button>
        </Space>
      </Card>

      <Card
        size="small"
        style={{ borderRadius: 8 }}
        styles={{ body: { padding: 0 } }}
      >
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
            dataSource={q.data?.rows ?? []}
            rowKey="key"
            loading={q.isLoading}
            size="small"
            scroll={{ x: 1300 }}
            pagination={{
              current: page,
              pageSize,
              total: q.data?.total ?? 0,
              size: 'small',
              showSizeChanger: true,
              showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
              onChange: (p, ps) => {
                setPage(p);
                if (ps !== pageSize) setPageSize(ps);
              },
            }}
            locale={{
              emptyText: q.error
                ? 'Failed to load. Try Refresh.'
                : 'No cash importation or DMC expenses found',
            }}
          />
        </ConfigProvider>
      </Card>

      {/* View Detail Popup */}
      <ImportationCashDetailModal
        open={!!viewTarget}
        sourceType={viewTarget?.sourceType ?? null}
        sourceId={viewTarget?.sourceId ?? null}
        cashTransactionId={viewTarget?.cashTransactionId ?? null}
        onClose={() => setViewTarget(null)}
      />

      {/* Confirm Cash Paid Modal */}
      <Modal
        title="Confirm Cash Paid"
        open={!!payRow}
        centered
        okText="Cash Paid"
        confirmLoading={peMutation.isPending || dmcMutation.isPending}
        onCancel={() => {
          setPayRow(null);
          form.resetFields();
        }}
        onOk={submitPay}
        destroyOnHidden
      >
        <div style={{ marginBottom: 18, color: '#667085' }}>
          Record the cash payment now. Ledger allocation will be completed later
          by Accounts.
        </div>
        {payRow && (
          <div
            style={{
              marginBottom: 20,
              padding: '14px 16px',
              border: '1px solid #e8edf3',
              borderRadius: 10,
              background: '#f8fafc',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 16,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Voucher
                </Text>
                <div
                  style={{
                    marginTop: 4,
                    fontWeight: 600,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {payRow.voucherNo || '—'}
                </div>
                <Space size={4} style={{ marginTop: 8 }}>
                  <Tag color="blue" style={{ margin: 0, borderRadius: 6 }}>
                    {payRow.voucherType}
                  </Tag>
                  {payRow.containerNo && (
                    <Tag style={{ margin: 0, borderRadius: 6 }}>
                      Container: {payRow.containerNo}
                    </Tag>
                  )}
                </Space>
              </div>
              <div style={{ flexShrink: 0, textAlign: 'right' }}>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Amount
                </Text>
                <Title level={4} style={{ margin: '4px 0 0', whiteSpace: 'nowrap' }}>
                  {fmtAmount(payRow.amount, payRow.currency)}
                </Title>
              </div>
            </div>
          </div>
        )}
        <Form form={form} layout="vertical">
          <Form.Item
            name="receiverName"
            label="Receiver's Name"
            rules={[
              {
                required: true,
                whitespace: true,
                message: 'Enter the receiver name',
              },
            ]}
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

export default CashImportationExpenses;