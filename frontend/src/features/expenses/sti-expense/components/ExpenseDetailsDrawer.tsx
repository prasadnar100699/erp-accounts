// src/features/expenses/sti-expense/components/ExpenseDetailsDrawer.tsx
import React, { useState } from 'react';
import {
  Drawer,
  Descriptions,
  Typography,
  Space,
  Button,
  Divider,
  Table,
  Tag,
  Spin,
  Empty,
} from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import ExpenseStatusBadge from './ExpenseStatusBadge';
import AccountingVoucherPrint from './AccountingVoucherPrint';
import { fetchVoucherPrint, useSTIExpenseDetail } from '../api/expenseApi';
import type { SIExpense, SIExpenseAuditEntry } from '../types/expense.types';
import type { AccountingVoucherPrintData } from '../types/expenseJournal.types';

const { Title, Text } = Typography;

const currency = (v: number) =>
  v.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface ExpenseDetailsDrawerProps {
  open: boolean;
  expense: SIExpense | null;   // list row (used only for the id)
  onClose: () => void;
}

const ExpenseDetailsDrawer: React.FC<ExpenseDetailsDrawerProps> = ({
  open,
  expense,
  onClose,
}) => {
  const expenseId = expense?.id ?? null;
  const { data: detail, isLoading } = useSTIExpenseDetail(open ? expenseId : null);

  // ── Voucher print state ─────────────────────────────────────────────
  // Each Booking History row is one accounting entry -> one printable
  // Cash Payment Voucher, matching the paper-form layout used by Accounts.
  const [voucherToPrint, setVoucherToPrint] = useState<AccountingVoucherPrintData | null>(null);

  const handlePrintVoucher = async (audit: SIExpenseAuditEntry) => {
    if (!detail) return;
    try {
      const print = await fetchVoucherPrint(detail.expenseId, audit.id);
      setVoucherToPrint({
        voucherNo: print.voucherNo,
        voucherDate: print.voucherDate,
        ledgerName: print.ledgerName,          // credit-side ledger
        amount: print.amount,
        receivedByName: print.receivedByName,
        narration: print.narration,
        preparedByName: print.preparedByName || undefined,
        currency: print.currency,
      });
    } catch {
      // optional: message.error('Failed to load voucher')
    }
  };

  const auditColumns = [
    {
      title: 'Voucher',
      dataIndex: 'voucherNumber',
      key: 'voucherNumber',
      width: 140,
    },
    {
      title: 'Date',
      dataIndex: 'voucherDate',
      key: 'voucherDate',
      width: 110,
      render: (d: string) => (d ? dayjs(d).format('DD-MMM-YYYY') : '—'),
    },
    {
      title: 'Booked',
      dataIndex: 'bookedAmount',
      key: 'bookedAmount',
      align: 'right' as const,
      width: 110,
      render: (v: number) => currency(v),
    },
    {
      title: 'Remaining',
      dataIndex: 'remainingAmount',
      key: 'remainingAmount',
      align: 'right' as const,
      width: 110,
      render: (v: number) => currency(v),
    },
    {
      title: 'Status',
      dataIndex: 'accountingStatus',
      key: 'accountingStatus',
      width: 100,
      render: (s: string) => (
        <Tag color={s === 'POSTED' ? 'green' : s === 'PARTIAL' ? 'blue' : 'orange'}>
          {s}
        </Tag>
      ),
    },
    {
      title: 'Narration',
      dataIndex: 'narration',
      key: 'narration',
      ellipsis: true,
      render: (v: string | null) => v || '—',
    },
    {
      title: 'Posted By',
      dataIndex: 'postedByName',
      key: 'postedByName',
      width: 120,
      render: (v: string | null) => v || '—',
    },
    {
      title: '',
      key: 'print',
      width: 50,
      align: 'center' as const,
      render: (_: any, record: SIExpenseAuditEntry) => (
        <Button
          type="text"
          size="small"
          icon={<PrinterOutlined />}
          onClick={() => handlePrintVoucher(record)}
        />
      ),
    },
  ];

  return (
    <Drawer
      title={
        <Space direction="vertical" size={2}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            SI Expense
          </Text>
          <Title level={5} style={{ margin: 0 }}>
            {detail?.expenseNo ?? expense?.expenseNo ?? '…'}
          </Title>
        </Space>
      }
      width={780}
      open={open}
      onClose={onClose}
      extra={
        detail ? <ExpenseStatusBadge status={detail.paymentStatus} /> : null
      }
      footer={
        <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>Close</Button>
        </Space>
      }
    >
      <Spin spinning={isLoading}>
        {!detail && !isLoading ? (
          <Empty description="Expense not found" />
        ) : detail ? (
          <>
            {/* ── General ─────────────────────────────────────────── */}
            <Title level={5}>General Information</Title>
            <Descriptions column={2} size="small" bordered style={{ marginBottom: 24 }}>
              <Descriptions.Item label="Expense Number">{detail.expenseNo}</Descriptions.Item>
              <Descriptions.Item label="Sales Invoice">{detail.salesInvoiceNo}</Descriptions.Item>
              <Descriptions.Item label="Client">{detail.clientName}</Descriptions.Item>
              <Descriptions.Item label="Contact Person">{detail.contactPerson}</Descriptions.Item>
              <Descriptions.Item label="Expense Amount">
                <Text strong>{currency(detail.expenseAmount)}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Expense Type">{detail.expenseType || '—'}</Descriptions.Item>
              <Descriptions.Item label="R1">{detail.r2 /* or add r1 if you map it */ || '—'}</Descriptions.Item>
              <Descriptions.Item label="R2">{detail.r2 || '—'}</Descriptions.Item>
            </Descriptions>

            {/* ── Payment ─────────────────────────────────────────── */}
            <Title level={5}>Payment Information</Title>
            <Descriptions column={2} size="small" bordered style={{ marginBottom: 24 }}>
              <Descriptions.Item label="Payment Date">
                {detail.paymentDate ? dayjs(detail.paymentDate).format('DD-MMM-YYYY') : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Confirmed By">{detail.paidByName || '—'}</Descriptions.Item>
              <Descriptions.Item label="Receipt No">{detail.receiptNo || '—'}</Descriptions.Item>
              <Descriptions.Item label="Payment Status">
                <ExpenseStatusBadge status={detail.paymentStatus} />
              </Descriptions.Item>
              <Descriptions.Item label="Remarks" span={2}>{detail.remarks || '—'}</Descriptions.Item>
            </Descriptions>

            {/* ── Accounting summary ──────────────────────────────── */}
            <Title level={5}>Accounting Summary</Title>
            <Descriptions column={2} size="small" bordered style={{ marginBottom: 24 }}>
              <Descriptions.Item label="Accounting Status">
                <Tag
                  color={
                    detail.accountingStatus === 'POSTED'
                      ? 'green'
                      : detail.accountingStatus === 'PARTIAL'
                        ? 'blue'
                        : 'orange'
                  }
                >
                  {detail.accountingStatus}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Last Voucher">{detail.voucherNumber || '—'}</Descriptions.Item>
              <Descriptions.Item label="Posted Amount">
                {currency(detail.postedAmount)}
              </Descriptions.Item>
              <Descriptions.Item label="Remaining Amount">
                <Text strong type={detail.remainingAmount > 0 ? 'warning' : undefined}>
                  {currency(detail.remainingAmount)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Posted At">
                {detail.postedAt ? dayjs(detail.postedAt).format('DD-MMM-YYYY HH:mm') : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Posted By">{detail.postedByName || '—'}</Descriptions.Item>
              <Descriptions.Item label="Narration" span={2}>
                {detail.accountingNarration || '—'}
              </Descriptions.Item>
            </Descriptions>

            {/* ── Audit trail ─────────────────────────────────────── */}
            <Title level={5}>Booking History</Title>
            {detail.auditEntries.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No journal vouchers booked yet"
                style={{ marginBottom: 24 }}
              />
            ) : (
              <Table<SIExpenseAuditEntry>
                size="small"
                rowKey="id"
                pagination={false}
                dataSource={detail.auditEntries}
                columns={auditColumns}
                style={{ marginBottom: 24 }}
                scroll={{ x: 750 }}
              />
            )}

            {/* ── System ──────────────────────────────────────────── */}
            <Title level={5}>System Information</Title>
            <Descriptions column={2} size="small" bordered>
              <Descriptions.Item label="Created At">
                {detail.createdAt ? dayjs(detail.createdAt).format('DD-MMM-YYYY HH:mm') : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Updated At">
                {detail.updatedAt ? dayjs(detail.updatedAt).format('DD-MMM-YYYY HH:mm') : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Source System" span={2}>
                {detail.sourceSystem || '—'}
              </Descriptions.Item>
            </Descriptions>
          </>
        ) : null}
      </Spin>

      <AccountingVoucherPrint
        open={!!voucherToPrint}
        voucher={voucherToPrint}
        onClose={() => setVoucherToPrint(null)}
      />
    </Drawer>
  );
};

export default ExpenseDetailsDrawer;