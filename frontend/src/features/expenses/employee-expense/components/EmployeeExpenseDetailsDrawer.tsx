import { useEffect, useState } from 'react';
import { Drawer, Descriptions, Table, Tag, Spin, message, Button, Space } from 'antd';
import { DownloadOutlined, EyeOutlined } from '@ant-design/icons';
import type {
  AdvanceExpense,
  EmployeeExpenseKind,
  ExpenseClaim,
} from '../types/employeeExpense.types';
import {
  getAdvanceExpenseDetail,
  getExpenseClaimDetail,
} from '../api/employeeExpenseApi';
import { AttachmentList } from './EmployeeExpenseAttachments';
import { formatDate } from '@/features/payables/purchase-expense/utils/formatters';
import { formatCurrency } from '@/lib/currencyFormatting';
import {
  natureTagColor,
  paymentModeLabel,
  statusTagColor,
} from '../utils/employeeExpense.utils';

const dash = '—';

interface Props {
  open: boolean;
  kind: EmployeeExpenseKind;
  recordId: number | null;
  onClose: () => void;
}

export function EmployeeExpenseDetailsDrawer({ open, kind, recordId, onClose }: Props) {
  const [loading, setLoading] = useState(false);
  const [advance, setAdvance] = useState<AdvanceExpense | null>(null);
  const [claim, setClaim] = useState<ExpenseClaim | null>(null);

  useEffect(() => {
    if (!open || recordId == null) return;
    let cancelled = false;
    setLoading(true);
    setAdvance(null);
    setClaim(null);
    const req =
      kind === 'advance' ? getAdvanceExpenseDetail(recordId) : getExpenseClaimDetail(recordId);
    req
      .then((d) => {
        if (cancelled) return;
        kind === 'advance' ? setAdvance(d as AdvanceExpense) : setClaim(d as ExpenseClaim);
      })
      .catch(() => message.error('Failed to load details'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, kind, recordId]);

  const nature = (n: any) => <Tag color={natureTagColor(n)}>{n}</Tag>;

  const advanceItems = advance
    ? [
        { key: 'id', label: 'Expense Advance ID', children: advance.advanceId || dash },
        { key: 'nature', label: 'Nature', children: nature(advance.expenseNature) },
        {
          key: 'paymode',
          label: 'Payment Mode',
          children: paymentModeLabel(advance.paymentMode),
        },
        { key: 'status', label: 'Status', children: <Tag color={statusTagColor(advance.advanceStatus)}>{advance.advanceStatus || dash}</Tag> },
        { key: 'approval', label: 'Approval', children: `${advance.approvalStatus || dash}${advance.approvalDate ? ` · ${formatDate(advance.approvalDate)}` : ''}` },
        { key: 'employee', label: 'Employee', children: advance.employeeName ? `${advance.employeeName} (#${advance.employeeId})` : advance.employeeId != null ? `#${advance.employeeId}` : dash },
        { key: 'expense', label: 'Expense', children: advance.expenseName || dash },
        { key: 'purpose', label: 'Purpose', children: advance.purpose || advance.description || dash },
        { key: 'attachments', label: 'Attachments', children: <AttachmentList items={advance.attachments ?? []} /> },
        { key: 'category', label: 'Category', children: advance.expenseCategory || dash },
        { key: 'approved', label: 'Approved Amount', children: formatCurrency(advance.approvedAmount, { currencyCode: advance.currency }) },
        { key: 'fixed', label: 'Fixed', children: formatCurrency(advance.fixedAmount, { currencyCode: advance.currency }) },
        { key: 'variable', label: 'Variable', children: formatCurrency(advance.variableAmount, { currencyCode: advance.currency }) },
        { key: 'utilised', label: 'Utilised', children: formatCurrency(advance.amountUtilised, { currencyCode: advance.currency }) },
        { key: 'outstanding', label: 'Outstanding', children: formatCurrency(advance.outstandingBalance, { currencyCode: advance.currency }) },
        { key: 'booking', label: 'Expense Voucher', children: advance.expenseVoucherNumber || 'Not booked' },
        { key: 'cashPayment', label: 'Cashier Payment', children: advance.cashPaid ? `Cash paid${advance.cashPaidAt ? ` · ${formatDate(advance.cashPaidAt)}` : ''}` : 'Not paid by Cashier' },
        { key: 'payment', label: 'Payment Voucher', children: advance.paymentVoucherNumber || (advance.cashPaid ? 'Cash paid · accounting voucher pending' : 'Not paid') },
      ]
    : [];

  const claimItems = claim
    ? [
        { key: 'no', label: 'Expense Claim No', children: claim.claimNo || dash },
        { key: 'nature', label: 'Nature', children: nature(claim.expenseNature) },
        {
          key: 'paymode',
          label: 'Payment Mode',
          children: paymentModeLabel(claim.paymentMode),
        },
        { key: 'status', label: 'Status', children: <Tag color={statusTagColor(claim.status)}>{claim.status || dash}</Tag> },
        { key: 'date', label: 'Expense Claim Date', children: formatDate(claim.claimDate) },
        { key: 'employee', label: 'Employee', children: claim.employeeName ? `${claim.employeeName} (#${claim.employeeId})` : claim.employeeId != null ? `#${claim.employeeId}` : dash },
        { key: 'expense', label: 'Expense', children: claim.expenseName || dash },
        { key: 'purpose', label: 'Purpose', children: claim.purpose || dash },
        { key: 'attachments', label: 'Attachments', children: <AttachmentList items={claim.attachments ?? []} /> },
        { key: 'total', label: 'Expense Claim Total', children: formatCurrency(claim.totalClaimAmount) },
        { key: 'approved', label: 'Approved Expense Claim Total', children: formatCurrency(claim.totalApprovedAmount) },
        { key: 'fixed', label: 'Fixed (Approved)', children: formatCurrency(claim.fixedAmount) },
        { key: 'variable', label: 'Variable (Approved)', children: formatCurrency(claim.variableAmount) },
        { key: 'approvedOn', label: 'Approved On', children: formatDate(claim.approvedDate) },
        { key: 'booking', label: 'Expense Voucher', children: claim.expenseVoucherNumber || 'Not booked' },
        { key: 'cashPayment', label: 'Cashier Payment', children: claim.cashPaid ? `Cash paid${claim.cashPaidAt ? ` · ${formatDate(claim.cashPaidAt)}` : ''}` : 'Not paid by Cashier' },
        { key: 'payment', label: 'Payment Voucher', children: claim.paymentVoucherNumber || (claim.cashPaid ? 'Cash paid · accounting voucher pending' : 'Not paid') },
      ]
    : [];

  const typeCol = {
    title: 'Type',
    dataIndex: 'expenseType',
    width: 90,
    render: (v: string | null) => (v ? <Tag color={natureTagColor(v as any)}>{v}</Tag> : dash),
  };

  const attachmentCell = (path?: string | null, name?: string | null) => {
    if (!path) return dash;
    const href = /^https?:\/\//i.test(path) ? path : path.startsWith('/') ? path : `/${path}`;
    return (
      <Space size={4}>
        <Button size="small" type="link" icon={<EyeOutlined />} onClick={() => window.open(href, '_blank', 'noopener,noreferrer')}>
          View
        </Button>
        <Button size="small" type="link" icon={<DownloadOutlined />} onClick={() => {
          const link = document.createElement('a');
          link.href = href;
          link.download = name || 'expense-attachment';
          link.rel = 'noopener';
          document.body.appendChild(link);
          link.click();
          link.remove();
        }}>
          Download
        </Button>
      </Space>
    );
  };

  return (
    <Drawer
      title={
        kind === 'advance'
          ? `Expense Advance – ${advance?.advanceId ?? ''}`
          : `Expense Claim – ${claim?.claimNo ?? ''}`
      }
      open={open}
      onClose={onClose}
      width={720}
      destroyOnClose
    >
      <Spin spinning={loading}>
        <Descriptions
          bordered
          size="small"
          column={1}
          labelStyle={{ width: 200, fontWeight: 500 }}
          items={kind === 'advance' ? advanceItems : claimItems}
        />

        <div style={{ margin: '20px 0 8px', fontWeight: 600 }}>Line items</div>

        {kind === 'advance' ? (
          <Table
            size="small"
            rowKey="id"
            pagination={false}
            locale={{ emptyText: 'No line items. This advance is booked at header level.' }}
            dataSource={advance?.lines ?? []}
            columns={[
              { title: 'Expense', dataIndex: 'expenseName', ellipsis: true, render: (v) => v || dash },
              typeCol,
              {
                title: 'Mode',
                dataIndex: 'paymentMode',
                width: 110,
                render: (v: string | null | undefined) => paymentModeLabel(v),
              },
              { title: 'Date', dataIndex: 'expenseDate', width: 110, render: (v) => formatDate(v) },
              { title: 'Amount', dataIndex: 'amount', align: 'right', width: 120, render: (v, r: any) => formatCurrency(v, { currencyCode: r.currency }) },
              { title: 'Attachment', key: 'attachment', width: 180, render: (_: unknown, r: any) => attachmentCell(r.attachmentPath, r.attachmentName) },
            ]}
          />
        ) : (
          <Table
            size="small"
            rowKey="id"
            pagination={false}
            dataSource={claim?.lines ?? []}
            columns={[
              { title: 'Expense', dataIndex: 'expenseName', ellipsis: true, render: (v) => v || dash },
              typeCol,
              {
                title: 'Mode',
                dataIndex: 'paymentMode',
                width: 110,
                render: (v: string | null | undefined) => paymentModeLabel(v),
              },
              { title: 'Date', dataIndex: 'expenseDate', width: 110, render: (v) => formatDate(v) },
              { title: 'Amount (BIF)', dataIndex: 'amountBif', align: 'right', width: 120, render: (v) => formatCurrency(v, { currencyCode: 'BIF' }) },
              { title: 'Approved', dataIndex: 'approvedAmountBif', align: 'right', width: 120, render: (v) => (v == null ? dash : formatCurrency(v, { currencyCode: 'BIF' })) },
              { title: 'Receipt', dataIndex: 'receiptAttached', width: 80, align: 'center', render: (v) => (v ? <Tag color="green">Yes</Tag> : <Tag>No</Tag>) },
              { title: 'Attachment', key: 'attachment', width: 180, render: (_: unknown, r: any) => attachmentCell(r.attachmentPath, r.attachmentFileName) },
            ]}
          />
        )}
      </Spin>
    </Drawer>
  );
}
