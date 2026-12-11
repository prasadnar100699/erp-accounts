import React from 'react';
import {
  Button,
  Descriptions,
  Divider,
  Modal,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  DownloadOutlined,
  PrinterOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useImportationCashDetail } from '../hooks/useCashImportationExpenses';
import {
  downloadCashAttachment,
  printCashPaymentVoucherPdf,
} from '../api/cashierApi';

const { Text, Title } = Typography;

interface Props {
  open: boolean;
  sourceType: 'PURCHASE_EXPENSE' | 'DMC' | null;
  sourceId: number | null;
  cashTransactionId?: number | null;
  onClose: () => void;
}

const fmtDate = (v?: string | null) =>
  v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—';
const fmtDateTime = (v?: string | null) =>
  v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY HH:mm:ss') : '—';

export const ImportationCashDetailModal: React.FC<Props> = ({
  open,
  sourceType,
  sourceId,
  cashTransactionId,
  onClose,
}) => {
  const { data, isLoading } = useImportationCashDetail(
    open ? sourceType : null,
    open ? sourceId : null,
    cashTransactionId,
  );

  const h = data?.header;
  const ship = data?.shipmentAndInvoices;
  const party = data?.partyDetails;
  const acc = data?.accounting;
  const cash = data?.cashTransaction;
  const attachments = data?.attachments ?? [];
  const lineItems = data?.lineItems ?? [];

  const isPe = sourceType === 'PURCHASE_EXPENSE';
  const cur = h?.currencyCode || 'BIF';

  return (
    <Modal
      title={
        <Space>
          <span>
            {isPe ? 'Purchase / Importation Expense' : 'DMC Cash Expense'} Details
          </span>
          {h?.referenceNo && (
            <Tag color="blue" style={{ fontFamily: 'monospace', margin: 0 }}>
              {h.referenceNo}
            </Tag>
          )}
          {h?.status && (
            <Tag color={h.status === 'PAID' ? 'green' : 'red'} style={{ margin: 0 }}>
              {h.status === 'PAID' ? 'Paid' : 'Unpaid'}
            </Tag>
          )}
        </Space>
      }
      open={open}
      onCancel={onClose}
      width={880}
      centered
      destroyOnHidden
      footer={
        <Space>
          {cash?.id && (
            <Button
              type="primary"
              icon={<PrinterOutlined />}
              onClick={() => printCashPaymentVoucherPdf(cash.id)}
            >
              Print Cash Voucher
            </Button>
          )}
          <Button onClick={onClose}>Close</Button>
        </Space>
      }
    >
      <Spin spinning={isLoading}>
        {data && (
          <div style={{ maxHeight: '72vh', overflowY: 'auto', paddingRight: 4 }}>
            {/* 1. Core Expense Summary */}
            <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
              Expense Summary
            </Title>
            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label="Reference / Invoice No.">
                <Text strong style={{ fontFamily: 'monospace' }}>
                  {h.referenceNo || '—'}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Date">{fmtDate(h.date)}</Descriptions.Item>

              <Descriptions.Item label="Amount (Original)">
                <Text strong style={{ fontFamily: 'monospace' }}>
                  {formatCurrency(h.amount, { currencyCode: cur })}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Local Value">
                <Text strong style={{ fontFamily: 'monospace' }}>
                  {h.localAmount != null
                    ? formatCurrency(h.localAmount, { currencyCode: h.localCurrency })
                    : '—'}
                  {h.exchangeRate && h.exchangeRate !== 1
                    ? ` (FX: ${h.exchangeRate})`
                    : ''}
                </Text>
              </Descriptions.Item>

              {isPe ? (
                <>
                  <Descriptions.Item label="Account Type">
                    {h.accountType || '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label="Parameters">
                    {h.parameterNames || '—'}
                  </Descriptions.Item>
                </>
              ) : (
                <>
                  <Descriptions.Item label="Payment Purpose">
                    {h.paymentPurpose || '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label="Reimbursable Amount">
                    {formatCurrency(h.reimbursableAmount ?? 0, { currencyCode: cur })}
                    {h.globalReimbursable && (
                      <Tag color="green" style={{ marginLeft: 8 }}>
                        100% Reimbursable
                      </Tag>
                    )}
                  </Descriptions.Item>
                </>
              )}

              <Descriptions.Item label="Payment Mode">
                <Tag>{h.paymentMethod || 'CASH'}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Created By">
                {h.createdBy || '—'}
              </Descriptions.Item>
              {h.remarks && (
                <Descriptions.Item label="Remarks" span={2}>
                  {h.remarks}
                </Descriptions.Item>
              )}
            </Descriptions>

            {/* 2. Container, Shipment & Commercial Invoices */}
            <Divider style={{ margin: '14px 0 10px' }} />
            <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
              Container &amp; Invoice Details
            </Title>
            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label="Container No.">
                <Text strong style={{ fontFamily: 'monospace' }}>
                  {ship?.containerNo || '—'}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Transport Mode">
                {ship?.transportMode || '—'}
              </Descriptions.Item>
            </Descriptions>

            {ship?.shipments?.length > 0 && (
              <Table
                size="small"
                pagination={false}
                style={{ marginTop: 8 }}
                rowKey="shipmentDetailsKey"
                dataSource={ship.shipments}
                columns={[
                  {
                    title: 'Container No.',
                    dataIndex: 'containerNumber',
                    render: (v) => (
                      <Text strong style={{ fontFamily: 'monospace' }}>
                        {v || '—'}
                      </Text>
                    ),
                  },
                  { title: 'Shipment No.', dataIndex: 'shipmentNumber', render: (v) => v || '—' },
                  { title: 'BL Number', dataIndex: 'blNumber', render: (v) => v || '—' },
                  { title: 'ETD', dataIndex: 'etd', render: fmtDate },
                  { title: 'ETA', dataIndex: 'etaDestination', render: fmtDate },
                  {
                    title: 'Weight / Volume',
                    render: (_, r) =>
                      [r.totalWeight, r.totalVolume].filter(Boolean).join(' / ') || '—',
                  },
                ]}
              />
            )}

            {ship?.commercialInvoices?.length > 0 && (
              <Table
                size="small"
                pagination={false}
                style={{ marginTop: 8 }}
                rowKey="commercialInvoiceKey"
                dataSource={ship.commercialInvoices}
                columns={[
                  { title: 'Commercial Inv No.', dataIndex: 'commercialInvoiceNo' },
                  { title: 'Inv Date', dataIndex: 'invoiceDate', render: fmtDate },
                  { title: 'Supplier', dataIndex: 'supplierName', render: (v) => v || '—' },
                  {
                    title: 'Total Amount',
                    dataIndex: 'totalAmount',
                    align: 'right',
                    render: (v) => (v != null ? formatCurrency(v) : '—'),
                  },
                  { title: 'Shipment Status', dataIndex: 'shipmentStatus', render: (v) => v || '—' },
                  {
                    title: 'Cargo (Ctn / Plt / Wt)',
                    render: (_, r) =>
                      [
                        r.cartons != null ? `${r.cartons} ctn` : null,
                        r.pallets != null ? `${r.pallets} plt` : null,
                        r.weight != null ? `${r.weight} kg` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—',
                  },
                ]}
              />
            )}

            {ship?.exonerations?.length > 0 && (
              <>
                <Text strong style={{ display: 'block', marginTop: 10, marginBottom: 4 }}>
                  Linked Exonerations
                </Text>
                <Table
                  size="small"
                  pagination={false}
                  rowKey="exonerationId"
                  dataSource={ship.exonerations}
                  columns={[
                    { title: 'Check No.', dataIndex: 'checkNo', render: (v) => v || '—' },
                    { title: 'Date', dataIndex: 'date', render: fmtDate },
                    {
                      title: 'Duty Amount',
                      dataIndex: 'amount',
                      align: 'right',
                      render: (v) => formatCurrency(v),
                    },
                    {
                      title: 'Penalty',
                      dataIndex: 'penaltyAmount',
                      align: 'right',
                      render: (v) => (v > 0 ? formatCurrency(v) : '—'),
                    },
                    { title: 'Expiry Date', dataIndex: 'expiryDate', render: fmtDate },
                  ]}
                />
              </>
            )}

            {/* 3. Supplier / Supporting Account Details */}
            <Divider style={{ margin: '14px 0 10px' }} />
            <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
              Supplier / Payee Details
            </Title>
            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label="Supplier / Account Name">
                <Text strong>{party?.name || '—'}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Account Type">
                {[party?.accountType, party?.subType].filter(Boolean).join(' / ') || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Address" span={2}>
                {[party?.address, party?.zipCode].filter(Boolean).join(', ') || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Bank Name">
                {party?.bankName || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Account Number">
                {party?.accountNumber || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="IBAN">
                {party?.ibanCode || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="SWIFT Code">
                {party?.swiftCode || '—'}
              </Descriptions.Item>
            </Descriptions>

            {/* 4. DMC Line Items (if DMC) */}
            {!isPe && lineItems.length > 0 && (
              <>
                <Divider style={{ margin: '14px 0 10px' }} />
                <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
                  DMC Breakdown Lines
                </Title>
                <Table
                  size="small"
                  pagination={false}
                  rowKey="id"
                  dataSource={lineItems}
                  columns={[
                    { title: '#', render: (_, __, idx) => idx + 1, width: 60 },
                    { title: 'Tax / Fee ID', dataIndex: 'dmcTaxId', render: (v) => v ?? '—' },
                    {
                      title: 'Reimbursable',
                      dataIndex: 'reimbursable',
                      render: (v: boolean) => (
                        <Tag color={v ? 'green' : 'default'}>{v ? 'Yes' : 'No'}</Tag>
                      ),
                    },
                    {
                      title: 'Amount',
                      dataIndex: 'amount',
                      align: 'right',
                      render: (v) => formatCurrency(v),
                    },
                  ]}
                />
              </>
            )}

            {/* 5. Accounting & Cash Book Trail */}
            <Divider style={{ margin: '14px 0 10px' }} />
            <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
              Accounting &amp; Cash Payment Trail
            </Title>
            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label="Expense JV">
                {acc?.expenseBooked ? (
                  <Tag color="purple">{acc.expenseVoucherNumber || 'Booked'}</Tag>
                ) : (
                  <Tag>Not Booked</Tag>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Allocation / Payment JV">
                {acc?.allocationVoucherNumber || acc?.paymentVoucherNumber ? (
                  <Tag color="blue">
                    {acc.allocationVoucherNumber || acc.paymentVoucherNumber}
                  </Tag>
                ) : (
                  <Tag>Pending</Tag>
                )}
              </Descriptions.Item>

              {cash ? (
                <>
                  <Descriptions.Item label="Cash Receipt No.">
                    <Text strong style={{ fontFamily: 'monospace' }}>
                      {cash.receiptNo}
                    </Text>
                  </Descriptions.Item>
                  <Descriptions.Item label="Paid Date">
                    {fmtDateTime(cash.paymentDate)}
                  </Descriptions.Item>
                  <Descriptions.Item label="Receiver Name">
                    {cash.receiverName || '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label="Paid By (Cashier)">
                    {cash.paidByName || '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label="Narration" span={2}>
                    {cash.narration || '—'}
                  </Descriptions.Item>
                </>
              ) : (
                <Descriptions.Item label="Cash Payment" span={2}>
                  <Text type="secondary">Cash not paid yet</Text>
                </Descriptions.Item>
              )}
            </Descriptions>

            {/* 6. Attachments */}
            {attachments.length > 0 && (
              <>
                <Divider style={{ margin: '14px 0 10px' }} />
                <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
                  Attachments
                </Title>
                <Space wrap>
                  {attachments.map((file: any) => (
                    <Button
                      key={file.documentKey}
                      size="small"
                      icon={<DownloadOutlined />}
                      onClick={() =>
                        downloadCashAttachment(file.documentKey, file.fileName)
                      }
                    >
                      {file.fileName}
                    </Button>
                  ))}
                </Space>
              </>
            )}
          </div>
        )}
      </Spin>
    </Modal>
  );
};