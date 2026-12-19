import React, { useEffect, useState } from 'react';
import {
  Alert,
  Card,
  Descriptions,
  Drawer,
  Space,
  Spin,
  Table,
  Tooltip,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ThunderboltOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  fetchSalesInvoiceDetails,
  fetchPurchaseInvoiceDetails,
  fetchAgentInvoiceAccountingPreview,
} from '../api/accountingPostingApi';
import { postingStatusTag, roundPostingAmount } from '../utils/postingUtils';
import type { ReferenceType } from '../types/posting.types';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;

const fmt = (n: number | null | undefined, _d = 0, currencyCode?: string | null) =>
  formatCurrency(roundPostingAmount(n), {
    currencyCode,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });

interface PostingDetailsDrawerProps {
  open: boolean;
  referenceId: number | null;
  referenceType: ReferenceType | null;
  onClose: () => void;
}

const previewColumns: ColumnsType<any> = [
  {
    title: 'Type',
    dataIndex: 'entry_type',
    key: 'entry_type',
    width: 80,
    render: (v: string) => (
      <Tag color={v === 'DEBIT' ? 'red' : 'green'} style={{ marginRight: 0 }}>
        {v}
      </Tag>
    ),
  },
  {
    title: 'Account',
    dataIndex: 'account',
    key: 'account',
    render: (v: string, record: any) => (
      <Space size={6} wrap>
        <Text strong style={{ fontSize: 13 }}>
          {v}
        </Text>
        {record?.is_predicted && (
          <Tag color="gold" style={{ marginRight: 0 }}>
            Predicted ledger
          </Tag>
        )}
      </Space>
    ),
  },
  {
    title: 'Particulars',
    dataIndex: 'particulars',
    key: 'particulars',
    render: (v: string) => (
      <Text type="secondary" style={{ fontSize: 12 }}>
        {v}
      </Text>
    ),
  },
  {
    title: 'Amount',
    dataIndex: 'amount',
    key: 'amount',
    align: 'right',
    width: 130,
    render: (v: number) => (
      <Text strong style={{ fontFamily: 'monospace', fontSize: 13 }}>
        {fmt(v)}
      </Text>
    ),
  },
];

const PostingDetailsDrawer: React.FC<PostingDetailsDrawerProps> = ({
  open,
  referenceId,
  referenceType,
  onClose,
}) => {
  const [details, setDetails] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !referenceId || !referenceType) {
      setDetails(null);
      return;
    }

    setLoading(true);
    setDetails(null);

    const load = async () => {
      try {
        if (referenceType === 'SALES') {
          setDetails(await fetchSalesInvoiceDetails(referenceId));
        } else if (referenceType === 'AGENT_INVOICE') {
          const data = await fetchAgentInvoiceAccountingPreview(referenceId);
          setDetails(data);
        } else if (referenceType === 'PURCHASE_EXPENSE') {
          const accountingPreview = data.accountingPreview ?? [];

          setDetails({
            reference_type: 'PURCHASE_EXPENSE',
            reference_no: data.expense?.invoice_number,
            invoice_date: data.expense?.invoice_date,
            party_name: data.expense?.supporting_account_name,
            currency: data.expense?.currency_code,
            invoice_amount: data.expense?.amount,
            posting_status: 'PENDING',
            accounting_event: 'PURCHASE_EXPENSE',
            ledger_lines: accountingPreview.map((line: any) => ({
              account_code: line.account,
              account_name: line.account,
              debit: line.entry_type === 'DEBIT' ? Number(line.amount || 0) : 0,
              credit: line.entry_type === 'CREDIT' ? Number(line.amount || 0) : 0,
            })),
            debit_total: accountingPreview
              .filter((line: any) => line.entry_type === 'DEBIT')
              .reduce((sum: number, line: any) => sum + Number(line.amount || 0), 0),
            credit_total: accountingPreview
              .filter((line: any) => line.entry_type === 'CREDIT')
              .reduce((sum: number, line: any) => sum + Number(line.amount || 0), 0),
            fx_rate: data.expense?.invoice_fx_rate,
            fx_rate_missing: data.expense?.fx_rate_missing,
            local_amount: data.expense?.amount_local,
            local_currency: data.expense?.local_currency,
          });
        } else if (referenceType === 'PURCHASE') {
          setDetails(await fetchPurchaseInvoiceDetails(referenceId));
        }
      } catch (err) {
        console.error(err);
        message.error('Failed to load invoice details');
        setDetails(null);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [open, referenceId, referenceType]);

  if (!details) {
    return (
      <Drawer open={open} onClose={onClose} width={720} title="Posting Details">
        <Spin spinning={loading}>
          <div style={{ textAlign: 'center', padding: '60px 0', color: '#8c8c8c' }}>
            {loading ? 'Loading invoice details...' : 'No details available'}
          </div>
        </Spin>
      </Drawer>
    );
  }

  const invoice = details.invoice ?? details;
  const accountingPreview = details.accountingPreview ?? details.ledger_lines ?? [];
  const totals = details.totals ?? {
    totalDebit: details.debit_total,
    totalCredit: details.credit_total,
    isBalanced: details.debit_total === details.credit_total,
  };
  const fxMessage = details.message as string | undefined;

  const isPurchase = referenceType === 'PURCHASE';
  const isAgentInvoice = referenceType === 'AGENT_INVOICE';
  const isPurchaseExpense = referenceType === 'PURCHASE_EXPENSE';
  const partyLabel = isPurchase ? 'Supplier' : isAgentInvoice ? 'Agent' : isPurchaseExpense ? 'Supporting Account' : 'Customer';
  const partyName = isPurchase
    ? (invoice?.supplier_name ?? invoice?.supplierName ?? '—')
    : isAgentInvoice
      ? (invoice?.supplier_name ?? invoice?.agent_name ?? '—')
      : isPurchaseExpense
        ? (invoice?.party_name ?? '—')
        : (invoice?.customer_name ?? invoice?.customerName ?? '—');
  const invoiceNo =
    invoice?.invoice_no ?? invoice?.invoiceNumber ?? invoice?.invoice_number ?? invoice?.reference_no ?? '—';
  const invoiceDate = invoice?.invoice_date ?? invoice?.invoiceDate;

  const currencyCode =
    invoice?.currency_code ?? invoice?.currencyCode ?? invoice?.currency ?? null;
  const localCurrency =
    invoice?.local_currency ?? invoice?.localCurrency ?? null;
  const invoiceFxRate =
    invoice?.invoice_fx_rate ?? invoice?.invoiceFxRate ?? null;
  const fxRateMissing = !!(
    invoice?.fx_rate_missing ??
    invoice?.fxRateMissing ??
    false
  );

  const grossSource = Number(
    invoice?.total_amount ?? invoice?.grossAmount ?? invoice?.totalAmount ?? invoice?.invoice_amount ?? 0,
  );
  const netSource = Number(invoice?.net_amount ?? invoice?.netAmount ?? 0);
  const taxSource = Number(invoice?.tax_amount ?? invoice?.taxAmount ?? 0);
  const discountAmount = Number(
    invoice?.discount_amount ?? invoice?.discountAmount ?? 0,
  );
  const cogsAmount = Number(invoice?.cogs_amount ?? invoice?.cogsAmount ?? 0);

  const grossLocal =
    invoice?.total_amount_local != null
      ? Number(invoice.total_amount_local)
      : invoiceFxRate != null
        ? grossSource * Number(invoiceFxRate)
        : null;
  const netLocal =
    invoice?.net_amount_local != null
      ? Number(invoice.net_amount_local)
      : invoiceFxRate != null
        ? netSource * Number(invoiceFxRate)
        : null;
  const taxLocal =
    invoice?.tax_amount_local != null
      ? Number(invoice.tax_amount_local)
      : invoiceFxRate != null
        ? taxSource * Number(invoiceFxRate)
        : null;

  const status =
    invoice?.posting_status ??
    (invoice?.accountingPosted ? 'POSTED' : 'PENDING');

  const previewRows = (accountingPreview as any[])
    .map((row) => {
      if (row?.entry_type && row?.amount != null) {
        return {
          ...row,
          account: [row?.account_code, row?.account_name].filter(Boolean).join(' - ') || row?.account,
          particulars: row?.particulars ?? row?.description,
        };
      }

      const debit = Number(row?.debit ?? 0);
      const credit = Number(row?.credit ?? 0);
      return {
        ...row,
        entry_type: debit > 0 ? 'DEBIT' : 'CREDIT',
        account: [row?.account_code, row?.account_name].filter(Boolean).join(' - ') || row?.account,
        particulars: row?.particulars ?? row?.description,
        amount: debit > 0 ? debit : credit,
      };
    })
    .filter((row) => Number(row?.amount ?? 0) > 0);

  const rateLabel =
    invoiceFxRate != null && currencyCode && localCurrency
      ? `1 ${currencyCode} = ${Number(invoiceFxRate).toLocaleString()} ${localCurrency}`
      : null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={720}
      styles={{ body: { padding: 16 } }}
      title={
        <Space size={8}>
          <ThunderboltOutlined />
          <Text strong>
            {isPurchaseExpense ? 'Purchase Expense' : isAgentInvoice ? 'Agent' : isPurchase ? 'Purchase' : 'Sales'} Invoice — {invoiceNo}
          </Text>
          {postingStatusTag(status || 'PENDING')}
        </Space>
      }
    >
      <Spin spinning={loading}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Header */}
          <Card size="small" bodyStyle={{ padding: 12 }}>
            <Descriptions
              column={3}
              size="small"
              bordered
              labelStyle={{ padding: '4px 8px', fontSize: 12 }}
              contentStyle={{ padding: '4px 8px', fontSize: 12 }}
            >
              <Descriptions.Item label={partyLabel} span={2}>
                <Text strong>{partyName}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Date">
                {invoiceDate ? dayjs(invoiceDate).format('DD/MM/YYYY') : '—'}
              </Descriptions.Item>

              {isPurchase && (
                <>
                  <Descriptions.Item label="Invoice currency">
                    <Text code>{currencyCode ?? '—'}</Text>
                  </Descriptions.Item>
                  <Descriptions.Item label="Local currency">
                    <Text code>{localCurrency ?? '—'}</Text>
                  </Descriptions.Item>
                  <Descriptions.Item label="Invoice FX rate">
                    {fxRateMissing ? (
                      <Tag color="error">Missing</Tag>
                    ) : invoiceFxRate != null ? (
                      <Tooltip title={rateLabel ?? undefined}>
                        <Text strong style={{ fontFamily: 'monospace' }}>
                          {Number(invoiceFxRate).toLocaleString(undefined, {
                            maximumFractionDigits: 6,
                          })}
                        </Text>
                      </Tooltip>
                    ) : (
                      '—'
                    )}
                  </Descriptions.Item>

                  {rateLabel && (
                    <Descriptions.Item label="Conversion" span={3}>
                      <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>
                        {rateLabel}
                        {'  ·  '}
                        Local = Invoice amount × FX rate
                      </Text>
                    </Descriptions.Item>
                  )}
                </>
              )}

              <Descriptions.Item label="Grand total (invoice)">
                <Text strong style={{ fontFamily: 'monospace' }}>
                  {fmt(grossSource, 2, currencyCode)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Net (invoice)">
                <Text style={{ fontFamily: 'monospace', color: '#52c41a' }}>
                  {fmt(netSource, 2, currencyCode)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Tax (invoice)">
                <Text style={{ fontFamily: 'monospace', color: '#fa8c16' }}>
                  {fmt(taxSource, 2, currencyCode)}
                </Text>
              </Descriptions.Item>

              {isPurchase && grossLocal != null && (
                <>
                  <Descriptions.Item label="Grand total (local)">
                    <Text strong style={{ fontFamily: 'monospace', color: '#1677ff' }}>
                      {fmt(grossLocal, 2, localCurrency)}
                    </Text>
                  </Descriptions.Item>
                  <Descriptions.Item label="Net (local)">
                    <Text style={{ fontFamily: 'monospace', color: '#1677ff' }}>
                      {fmt(netLocal, 2, localCurrency)}
                    </Text>
                  </Descriptions.Item>
                  <Descriptions.Item label="Tax (local)">
                    <Text style={{ fontFamily: 'monospace', color: '#1677ff' }}>
                      {fmt(taxLocal, 2, localCurrency)}
                    </Text>
                  </Descriptions.Item>
                  {invoiceFxRate != null && (
                    <Descriptions.Item label="Formula" span={3}>
                      <Text type="secondary" style={{ fontSize: 12, fontFamily: 'monospace' }}>
                        {fmt(grossSource, 2, currencyCode)} × {Number(invoiceFxRate).toLocaleString()} ={' '}
                        {fmt(grossLocal, 2, localCurrency)}
                      </Text>
                    </Descriptions.Item>
                  )}
                </>
              )}

              {discountAmount > 0 && (
                <Descriptions.Item label="Discount" span={3}>
                  <Text style={{ fontFamily: 'monospace', color: '#f5222d' }}>
                    {fmt(discountAmount, 2, localCurrency)}
                  </Text>
                </Descriptions.Item>
              )}

              {cogsAmount > 0 && (
                <Descriptions.Item label="COGS (local)" span={3}>
                  <Text style={{ fontFamily: 'monospace', color: '#722ed1' }}>
                    {fmt(cogsAmount, 2, localCurrency)}
                  </Text>
                </Descriptions.Item>
              )}
            </Descriptions>
          </Card>

          {fxRateMissing && (
            <Alert
              type="error"
              showIcon
              message="Exchange rate missing"
              description={
                fxMessage ||
                `Add a daily FX rate for ${currencyCode ?? 'this currency'} on (or before) the invoice date before posting. Journals are posted in local currency only.`
              }
            />
          )}

          {details.narration && (
            <Card size="small" bodyStyle={{ padding: '8px 12px' }}>
              <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 3 }}>
                Narration
              </Text>
              <Text style={{ fontSize: 13 }}>{details.narration}</Text>
            </Card>
          )}

          {/* Accounting preview = LOCAL currency amounts when rate exists */}
          <Card
            size="small"
            bodyStyle={{ padding: 8 }}
            title={
              <Space size={6}>
                <Text style={{ fontSize: 13 }}>
                  Accounting Preview
                  {isPurchase && localCurrency ? ` (${localCurrency})` : ''}
                </Text>
                {totals.isBalanced && (
                  <Tag color="success" style={{ marginRight: 0 }}>
                    Balanced
                  </Tag>
                )}
              </Space>
            }
          >
            {previewRows.length === 0 ? (
              <Text type="secondary" style={{ fontSize: 12, padding: 8, display: 'block' }}>
                {fxRateMissing
                  ? 'No journal lines until an FX rate is available.'
                  : 'No preview lines.'}
              </Text>
            ) : (
              <Table
                columns={previewColumns}
                dataSource={previewRows}
                rowKey={(_, i) => String(i)}
                pagination={false}
                size="small"
                summary={() => (
                  <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
                    <Table.Summary.Cell index={0} colSpan={3}>
                      <Space size={16}>
                        <Text strong style={{ fontSize: 12 }}>
                          TOTAL
                          {localCurrency ? ` (${localCurrency})` : ''}
                        </Text>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          Dr {fmt(totals.totalDebit, 2, localCurrency)} · Cr {fmt(totals.totalCredit, 2, localCurrency)}
                        </Text>
                      </Space>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={3} align="right">
                      <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
                        {fmt(
                          Math.max(
                            Number(totals.totalDebit ?? 0),
                            Number(totals.totalCredit ?? 0),
                          ), 2, localCurrency,
                        )}
                      </Text>
                    </Table.Summary.Cell>
                  </Table.Summary.Row>
                )}
              />
            )}
          </Card>

          {!totals.isBalanced && previewRows.length > 0 && (
            <Alert
              type="warning"
              showIcon
              message="Journal is not perfectly balanced. Please check mapping configuration."
              style={{ padding: '6px 12px' }}
            />
          )}
        </div>
      </Spin>
    </Drawer>
  );
};

export default PostingDetailsDrawer;