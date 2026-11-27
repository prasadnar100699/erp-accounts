import { Tag, Tooltip, Typography } from 'antd';

const { Text } = Typography;

interface Props {
  paymentPosted?: boolean;
  paymentVoucherNumber?: string | null;
  cashPaid?: boolean;
}

export function EmployeePaymentCell({
  paymentPosted,
  paymentVoucherNumber,
  cashPaid,
}: Props) {
  if (!paymentPosted && !cashPaid) {
    return <Tag style={{ margin: 0, fontSize: 11 }}>Not paid</Tag>;
  }
  return (
    <div className="flex flex-col">
      <Tag color="green" style={{ margin: 0, fontSize: 11, width: 'fit-content' }}>
        {cashPaid ? 'Cash paid' : 'Paid'}
      </Tag>
      {paymentVoucherNumber && (
        <Tooltip title="Payment voucher">
          <Text className="font-mono text-green-700" ellipsis style={{ fontSize: 11, marginTop: 2 }}>
            {paymentVoucherNumber}
          </Text>
        </Tooltip>
      )}
      {cashPaid && !paymentPosted && (
        <Text type="secondary" style={{ fontSize: 10, marginTop: 2 }}>
          Accounting voucher pending
        </Text>
      )}
    </div>
  );
}