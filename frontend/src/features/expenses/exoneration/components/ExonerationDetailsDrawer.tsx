import { useEffect, useState } from 'react';
import { Drawer, Descriptions, Tag, Spin, Alert } from 'antd';
import type { PurchaseExpense } from '@/features/payables/purchase-expense/types/purchaseExpense.types';
import { PurchaseExpenseStatusBadge } from '@/features/payables/purchase-expense/components/PurchaseExpenseStatusBadge';
import { formatAmount, formatDate } from '@/features/payables/purchase-expense/utils/formatters';
import { getExonerationDetails, type ExonerationDetails } from '../api/exonerationApi';

interface Props {
  open: boolean;
  exoneration: PurchaseExpense | null;
  onClose: () => void;
}

const dash = '—';
const chequeTag = (created: boolean) =>
  created
    ? <Tag color="success" style={{ margin: 0 }}>Cheque Created</Tag>
    : <Tag color="warning" style={{ margin: 0 }}>Cheque Not Created</Tag>;

export function ExonerationDetailsDrawer({ open, exoneration, onClose }: Props) {
  const [details, setDetails] = useState<ExonerationDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exonerationId = exoneration
    ? Number(exoneration.exonerationId ?? Math.abs(Number(exoneration.expenseId)))
    : 0;

  useEffect(() => {
    if (!open || !exonerationId) {
      setDetails(null);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    getExonerationDetails(exonerationId)
      .then((result) => { if (active) setDetails(result); })
      .catch((err: any) => {
        if (active) setError(
          err?.response?.data?.message || err?.message ||
          'Unable to load complete exoneration details',
        );
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, exonerationId]);

  if (!exoneration) return null;

  const titleRef = exoneration.invoiceNumber ||
    exoneration.invoiceOrVoucherNumber || `EXO-${exonerationId}`;
  const amount = details?.amount ?? exoneration.exonerationAmount ?? exoneration.amount;
  const penalty = details?.penalty_amount ?? exoneration.exonerationPenaltyAmount;

  return (
    <Drawer title={`Exoneration – ${titleRef}`} open={open} onClose={onClose}
      width={560} destroyOnClose>
      <Spin spinning={loading}>
        {error && <Alert type="error" showIcon
          message="Could not load complete exoneration details"
          description={error} style={{ marginBottom: 12 }} />}
        <Descriptions bordered size="small" column={1}
          labelStyle={{ width: 205, fontWeight: 500 }}
          items={[
            { key: 'id', label: 'Exoneration ID', children: details?.exonaration_id ?? exonerationId },
            { key: 'company', label: 'Company Key', children: details?.company_key ?? exoneration.companyKey ?? dash },
            { key: 'container', label: 'Container Number', children: details?.container_number ?? exoneration.containerNo ?? dash },
            { key: 'date', label: 'Exoneration Date', children: formatDate(details?.date ?? exoneration.date) },
            { key: 'amount', label: 'Exoneration Amount', children: formatAmount(amount, exoneration.localCurrency) },
            { key: 'chequeStatus', label: 'Cheque Status', children: details ? chequeTag(details.cheque_created) : dash },
            { key: 'chequeNo', label: 'Cheque Number', children: details?.check_no || dash },
            { key: 'penalty', label: 'Penalty Amount', children: penalty != null ? formatAmount(penalty, exoneration.localCurrency) : dash },
            { key: 'penaltyDate', label: 'Penalty Date', children: formatDate(details?.penalty_date) },
            { key: 'penaltyChequeStatus', label: 'Penalty Cheque Status', children: details ? chequeTag(details.penalty_cheque_created) : dash },
            { key: 'penaltyChequeNo', label: 'Penalty Cheque Number', children: details?.penalty_check_no || dash },
            { key: 'expiry', label: 'Expiry Date', children: formatDate(details?.exoneration_expiry_date ?? exoneration.exonerationExpiryDate) },
            { key: 'active', label: 'Active Status', children: details?.is_active == null ? dash : Number(details.is_active) === 1 ? <Tag color="success">Active</Tag> : <Tag>Inactive</Tag> },
            { key: 'notification', label: 'Expiry Notification Sent', children: details?.expiry_notification_sent == null ? dash : Boolean(details.expiry_notification_sent) ? 'Yes' : 'No' },
            { key: 'user', label: 'Created By (User ID)', children: details?.user_id ?? dash },
            { key: 'status', label: 'Accounting Status', children: <PurchaseExpenseStatusBadge status={exoneration.paymentStatus || exoneration.accountingStatus || exoneration.status} /> },
            { key: 'remarks', label: 'Remarks', children: exoneration.remarks || dash },
          ]}
        />
      </Spin>
    </Drawer>
  );
}
