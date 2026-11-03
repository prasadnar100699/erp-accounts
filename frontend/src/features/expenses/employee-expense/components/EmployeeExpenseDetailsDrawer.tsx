import { useEffect, useState } from 'react';
import { Drawer, Descriptions, Table, Tag, Spin, message } from 'antd';
import type {
  AdvanceExpense,
  EmployeeExpenseKind,
  ExpenseClaim,
} from '../types/employeeExpense.types';
import {
  getAdvanceExpenseDetail,
  getExpenseClaimDetail,
} from '../api/employeeExpenseApi';
import { formatAmount, formatDate } from '@/features/payables/purchase-expense/utils/formatters';
import { natureTagColor, statusTagColor } from '../utils/employeeExpense.utils';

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
        { key: 'id', label: 'Advance ID', children: advance.advanceId || dash },
        { key: 'nature', label: 'Nature', children: nature(advance.expenseNature) },
        { key: 'status', label: 'Status', children: <Tag color={statusTagColor(advance.advanceStatus)}>{advance.advanceStatus || dash}</Tag> },
        { key: 'approval', label: 'Approval', children: `${advance.approvalStatus || dash}${advance.approvalDate ? ` · ${formatDate(advance.approvalDate)}` : ''}` },
        { key: 'purpose', label: 'Purpose', children: advance.purpose || dash },
        { key: 'employee', label: 'Employee', children: advance.employeeId != null ? `#${advance.employeeId}` : dash },
        { key: 'amount', label: 'Advance Amount', children: `${advance.currency ?? ''} ${formatAmount(advance.advanceAmount)}` },
        { key: 'bif', label: 'Local (BIF)', children: formatAmount(advance.bifAmount) },
        { key: 'fx', label: 'Exchange Rate', children: advance.exchangeRate ?? dash },
        { key: 'utilised', label: 'Utilised', children: formatAmount(advance.amountUtilised) },
        { key: 'outstanding', label: 'Outstanding', children: formatAmount(advance.outstandingBalance) },
        { key: 'refund', label: 'Refund Due', children: formatAmount(advance.refundDue) },
        { key: 'reimb', label: 'Additional Reimbursement Due', children: formatAmount(advance.additionalReimbursementDue) },
        { key: 'travel', label: 'Travel', children: `${formatDate(advance.travelStartDate)} → ${formatDate(advance.travelEndDate)}` },
        { key: 'disb', label: 'Disbursement', children: `${advance.disbursementMode || dash} · ${formatDate(advance.disbursementDate)}${advance.disbursementReference ? ` · ${advance.disbursementReference}` : ''}` },
        { key: 'settle', label: 'Settlement', children: `Due ${formatDate(advance.settlementDueDate)} · Settled ${formatDate(advance.settlementDate)}` },
        { key: 'remarks', label: 'Finance Remarks', children: advance.financeRemarks || dash },
      ]
    : [];

  const claimItems = claim
    ? [
        { key: 'no', label: 'Claim No', children: claim.claimNo || dash },
        { key: 'nature', label: 'Nature', children: nature(claim.expenseNature) },
        { key: 'status', label: 'Status', children: <Tag color={statusTagColor(claim.status)}>{claim.status || dash}</Tag> },
        { key: 'date', label: 'Claim Date', children: formatDate(claim.claimDate) },
        { key: 'purpose', label: 'Purpose', children: claim.purpose || dash },
        { key: 'employee', label: 'Employee', children: claim.employeeId != null ? `#${claim.employeeId}` : dash },
        { key: 'total', label: 'Claim Total', children: formatAmount(claim.totalClaimAmount) },
        { key: 'approved', label: 'Approved Total', children: formatAmount(claim.totalApprovedAmount) },
        { key: 'fixed', label: 'Fixed', children: formatAmount(claim.fixedAmount) },
        { key: 'variable', label: 'Variable', children: formatAmount(claim.variableAmount) },
        { key: 'approvedOn', label: 'Approved On', children: formatDate(claim.approvedDate) },
        { key: 'reject', label: 'Rejection Reason', children: claim.rejectionReason || dash },
      ]
    : [];

  const typeCol = {
    title: 'Type',
    dataIndex: 'expenseType',
    width: 90,
    render: (v: string | null) => (v ? <Tag color={natureTagColor(v as any)}>{v}</Tag> : dash),
  };

  return (
    <Drawer
      title={
        kind === 'advance'
          ? `Advance – ${advance?.advanceId ?? ''}`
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
            dataSource={advance?.lines ?? []}
            columns={[
              { title: 'Expense', dataIndex: 'expenseName', ellipsis: true, render: (v) => v || dash },
              typeCol,
              { title: 'Date', dataIndex: 'expenseDate', width: 110, render: (v) => formatDate(v) },
              { title: 'Amount', dataIndex: 'amount', align: 'right', width: 120, render: (v, r: any) => `${r.currency ?? ''} ${formatAmount(v)}` },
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
              { title: 'Date', dataIndex: 'expenseDate', width: 110, render: (v) => formatDate(v) },
              { title: 'Amount (BIF)', dataIndex: 'amountBif', align: 'right', width: 120, render: (v) => formatAmount(v) },
              { title: 'Approved', dataIndex: 'approvedAmountBif', align: 'right', width: 120, render: (v) => (v == null ? dash : formatAmount(v)) },
              { title: 'Receipt', dataIndex: 'receiptAttached', width: 80, align: 'center', render: (v) => (v ? <Tag color="green">Yes</Tag> : <Tag>No</Tag>) },
            ]}
          />
        )}
      </Spin>
    </Drawer>
  );
}
