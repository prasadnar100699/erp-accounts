// src/features/expenses/sti-expense/components/MergedStiDetailsModal.tsx
import React from 'react';
import {
  Button,
  Descriptions,
  Divider,
  Empty,
  Modal,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';

import { useMergedStiGroupDetail, type MergedStiGroupDetail } from '../api/expenseApi';
import { printCashPaymentVoucherPdf } from '../../../cashier/api/cashierApi';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Title, Text } = Typography;

const TAG_STYLE: React.CSSProperties = {
  margin: 0,
  fontSize: 11,
  lineHeight: '18px',
  padding: '0 6px',
  fontWeight: 500,
};

interface Props {
  open: boolean;
  groupId: number | null;
  onClose: () => void;
}

const MergedStiDetailsModal: React.FC<Props> = ({ open, groupId, onClose }) => {
  const { data: detail, isLoading } = useMergedStiGroupDetail(open ? groupId : null);

  const fmt = (v: number) =>
    formatCurrency(v, { currencyCode: detail?.currency });

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={980}
      centered
      destroyOnHidden
      title={
        <Space size={8}>
          <span>Merged STI Payment Details</span>
          {detail && (
            <>
              <Text code style={{ fontSize: 13 }}>{detail.groupNo}</Text>
              <Tag color={detail.paymentStatus === 'PAID' ? 'green' : 'orange'} style={TAG_STYLE}>
                {detail.paymentStatus}
              </Tag>
              <Tag
                color={
                  detail.accountingStatus === 'POSTED'
                    ? 'green'
                    : detail.accountingStatus === 'PARTIAL'
                      ? 'blue'
                      : 'orange'
                }
                style={TAG_STYLE}
              >
                {detail.accountingStatus}
              </Tag>
            </>
          )}
        </Space>
      }
      footer={
        <Space>
          {detail && detail.cashTransactionId > 0 && (
            <Button
              icon={<PrinterOutlined />}
              onClick={() => printCashPaymentVoucherPdf(detail.cashTransactionId)}
            >
              Print Cash Voucher
            </Button>
          )}
          <Button type="primary" onClick={onClose}>
            Close
          </Button>
        </Space>
      }
    >
      <Spin spinning={isLoading}>
        {!detail && !isLoading ? (
          <Empty description="Merged payment details not found" />
        ) : detail ? (
          <>
            <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
              Payment Information
            </Title>
            <Descriptions column={3} size="small" bordered style={{ marginBottom: 16 }}>
              <Descriptions.Item label="Payment No">
                <Text strong style={{ fontFamily: 'monospace' }}>{detail.groupNo}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Receipt No">
                <Text style={{ fontFamily: 'monospace' }}>{detail.receiptNo || '—'}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Payment Date">
                {detail.paymentDate ? dayjs(detail.paymentDate).format('DD-MMM-YYYY') : '—'}
              </Descriptions.Item>

              <Descriptions.Item label="Client" span={2}>
                <Text strong>{detail.clientName || '—'}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Merged STI Count">
                <Tag color="blue" style={TAG_STYLE}>{detail.count} STIs</Tag>
              </Descriptions.Item>

              <Descriptions.Item label="Receiver Name">
                {detail.receiverName || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Paid By (Cashier)">
                {detail.paidByName || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Total Paid Amount">
                <Text strong style={{ fontFamily: 'monospace' }}>
                  {fmt(detail.totalAmount)}
                </Text>
              </Descriptions.Item>

              <Descriptions.Item label="Cash Narration" span={3}>
                {detail.narration || '—'}
              </Descriptions.Item>
            </Descriptions>

            <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
              Accounting Summary
            </Title>
            <Descriptions column={3} size="small" bordered style={{ marginBottom: 16 }}>
              <Descriptions.Item label="Accounting Status">
                <Tag
                  color={
                    detail.accountingStatus === 'POSTED'
                      ? 'green'
                      : detail.accountingStatus === 'PARTIAL'
                        ? 'blue'
                        : 'orange'
                  }
                  style={TAG_STYLE}
                >
                  {detail.accountingStatus}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Journal Voucher">
                <Text strong style={{ fontFamily: 'monospace' }}>
                  {detail.voucherNumber || '—'}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Booked By">
                {detail.postedByName || '—'}
              </Descriptions.Item>

              <Descriptions.Item label="Total Amount">
                <Text strong style={{ fontFamily: 'monospace' }}>{fmt(detail.totalAmount)}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Posted Amount">
                <Text style={{ fontFamily: 'monospace', color: '#389e0d' }}>
                  {fmt(detail.postedAmount)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Remaining Amount">
                <Text
                  strong
                  style={{
                    fontFamily: 'monospace',
                    color: detail.remainingAmount > 0 ? '#cf1322' : undefined,
                  }}
                >
                  {fmt(detail.remainingAmount)}
                </Text>
              </Descriptions.Item>
            </Descriptions>

            <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
              Included STI Expenses ({detail.items.length})
            </Title>
            <Table<MergedStiGroupDetail['items'][number]>
              size="small"
              rowKey="id"
              pagination={false}
              scroll={{ x: 900, y: 240 }}
              dataSource={detail.items}
              style={{ marginBottom: 16 }}
              columns={[
                {
                  title: 'STI No',
                  dataIndex: 'expenseNo',
                  width: 110,
                  fixed: 'left',
                  render: (v: string) => (
                    <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{v}</Text>
                  ),
                },
                {
                  title: 'Sales Invoice',
                  dataIndex: 'salesInvoiceNo',
                  width: 150,
                  render: (v: string) => (
                    <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>{v || '—'}</Text>
                  ),
                },
                {
                  title: 'Contact Person',
                  dataIndex: 'contactPerson',
                  width: 150,
                  ellipsis: { showTitle: false },
                  render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
                },
                {
                  title: 'Type',
                  dataIndex: 'expenseType',
                  width: 110,
                  render: (v: string) => <Tag style={TAG_STYLE}>{v || '—'}</Tag>,
                },
                {
                  title: 'R1',
                  dataIndex: 'r1',
                  width: 110,
                  ellipsis: { showTitle: false },
                  render: (v: string | null) => <Tooltip title={v}>{v || '—'}</Tooltip>,
                },
                {
                  title: 'R2',
                  dataIndex: 'r2',
                  width: 110,
                  ellipsis: { showTitle: false },
                  render: (v: string | null) => <Tooltip title={v}>{v || '—'}</Tooltip>,
                },
                {
                  title: 'Accounting',
                  dataIndex: 'accountingStatus',
                  width: 100,
                  align: 'center',
                  render: (st: string) => (
                    <Tag color={st === 'POSTED' ? 'green' : 'orange'} style={TAG_STYLE}>
                      {st}
                    </Tag>
                  ),
                },
                {
                  title: 'Amount',
                  dataIndex: 'amount',
                  width: 135,
                  align: 'right',
                  fixed: 'right',
                  render: (v: number) => (
                    <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
                      {fmt(v)}
                    </Text>
                  ),
                },
              ]}
              summary={() => (
                <Table.Summary fixed>
                  <Table.Summary.Row>
                    <Table.Summary.Cell index={0} colSpan={7} align="right">
                      <Text strong>Total Merged Amount</Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={1} align="right">
                      <Text strong style={{ fontFamily: 'monospace' }}>
                        {fmt(detail.totalAmount)}
                      </Text>
                    </Table.Summary.Cell>
                  </Table.Summary.Row>
                </Table.Summary>
              )}
            />

            <Divider style={{ margin: '12px 0' }} />

            <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
              Booking History
            </Title>
            {detail.auditEntries.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No journal vouchers booked yet"
              />
            ) : (
              <Table<MergedStiGroupDetail['auditEntries'][number]>
                size="small"
                rowKey="id"
                pagination={false}
                dataSource={detail.auditEntries}
                columns={[
                  {
                    title: 'Voucher No',
                    dataIndex: 'voucherNumber',
                    width: 150,
                    render: (v: string) => (
                      <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{v}</Text>
                    ),
                  },
                  {
                    title: 'Voucher Date',
                    dataIndex: 'voucherDate',
                    width: 115,
                    render: (d: string) => (d ? dayjs(d).format('DD-MMM-YYYY') : '—'),
                  },
                  {
                    title: 'Booked Amount',
                    dataIndex: 'bookedAmount',
                    width: 135,
                    align: 'right',
                    render: (v: number) => (
                      <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{fmt(v)}</Text>
                    ),
                  },
                  {
                    title: 'Received By',
                    dataIndex: 'receivedByName',
                    width: 140,
                    render: (v: string | null) => v || '—',
                  },
                  {
                    title: 'Posted By',
                    dataIndex: 'postedByName',
                    width: 140,
                    render: (v: string | null) => v || '—',
                  },
                  {
                    title: 'Narration',
                    dataIndex: 'narration',
                    ellipsis: true,
                    render: (v: string | null) => v || '—',
                  },
                ]}
              />
            )}
          </>
        ) : null}
      </Spin>
    </Modal>
  );
};

export default MergedStiDetailsModal;