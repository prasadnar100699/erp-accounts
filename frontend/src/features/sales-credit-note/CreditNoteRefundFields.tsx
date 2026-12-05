
import { useEffect, useMemo } from 'react';
import {
  Alert,
  Checkbox,
  Col,
  DatePicker,
  Form,
  Input,
  Row,
  Select,
  Space,
  Typography,
} from 'antd';
import dayjs from 'dayjs';

import {
  useAccountingPaymentModes,
  type AccountingPaymentMode,
} from '@/features/cashier/api/cashierReceiptApi';

import type { CreditNoteRefundInput } from '../../lib/salesCreditNoteApi';

const { Text } = Typography;

export interface RefundFormState {
  modeId?: number;
  bankName?: string;
  chequeNo?: string;
  chequeDate?: string;
  cashierPayee?: boolean;
}

/**
 * Payment mode validation only.
 * Ledger validation is handled by the Accounting Lines section.
 */
export function refundIsValid(
  s: RefundFormState,
  category?: string,
  cashierPayee: boolean = s.cashierPayee === true,
): boolean {
  if (!s.modeId || !category) {
    return false;
  }

  // Cash must always be routed through Cashier.
  if (category === 'CASH') {
    return cashierPayee;
  }

  // Cheque-specific validation.
  if (category === 'CHEQUE') {
    return Boolean(
      s.chequeNo?.trim() &&
      s.chequeDate &&
      s.bankName?.trim(),
    );
  }

  // BANK, UPI, WALLET and other modes.
  // Their ledger accounts are selected in Accounting Lines.
  return true;
}

/**
 * No ledger_account_id is sent from this component.
 * Accounting Lines are the source of ledger account selection.
 */
export function toRefundPayload(
  s: RefundFormState,
  mode?: AccountingPaymentMode,
): CreditNoteRefundInput | undefined {
  if (!s.modeId || !mode) {
    return undefined;
  }

  return {
    payment_mode_id: s.modeId,
    cashier_payee: s.cashierPayee === true,
    bank_name: s.bankName?.trim() || undefined,
    cheque_no: s.chequeNo?.trim() || undefined,
    cheque_date: s.chequeDate || undefined,
  };
}

interface Props {
  value: RefundFormState;
  onChange: (v: RefundFormState) => void;
  amountLabel: string;
  disabled?: boolean;
}

const CreditNoteRefundFields: React.FC<Props> = ({
  value,
  onChange,
  amountLabel,
  disabled,
}) => {
  const modesQ = useAccountingPaymentModes();
  const modes = modesQ.data ?? [];

  const cashierPayee = value.cashierPayee === true;

  const mode = useMemo(
    () => modes.find((m) => m.id === value.modeId),
    [modes, value.modeId],
  );

  const category = mode?.category;

  // Initialize a valid payment mode.
  useEffect(() => {
    if (!modes.length) return;

    const selected = modes.find((m) => m.id === value.modeId);

    const invalidSelection =
      !selected ||
      (!cashierPayee && selected.category === 'CASH') ||
      (cashierPayee && !selected.show_in_cashier);

    if (!invalidSelection) return;

    const nextMode = cashierPayee
      ? modes.find(
          (m) => m.category === 'CASH' && m.show_in_cashier,
        ) ??
        modes.find((m) => m.show_in_cashier)
      : modes.find((m) => m.category !== 'CASH');

    onChange({
      ...value,
      modeId: nextMode?.id,
      bankName: undefined,
      chequeNo: undefined,
      chequeDate: undefined,
    });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modes, cashierPayee, value.modeId]);

  const set = (patch: Partial<RefundFormState>) => {
    onChange({
      ...value,
      ...patch,
    });
  };

  const toggleCashierPayee = (checked: boolean) => {
    const selected = modes.find((m) => m.id === value.modeId);

    let nextMode = selected;

    if (!checked && selected?.category === 'CASH') {
      nextMode = modes.find((m) => m.category !== 'CASH');
    }

    if (checked && selected && !selected.show_in_cashier) {
      nextMode =
        modes.find(
          (m) => m.category === 'CASH' && m.show_in_cashier,
        ) ??
        modes.find((m) => m.show_in_cashier);
    }

    onChange({
      ...value,
      cashierPayee: checked,
      modeId: nextMode?.id,
      bankName: undefined,
      chequeNo: undefined,
      chequeDate: undefined,
    });
  };

  const modeOptions = modes.map((m) => ({
    value: m.id,
    label: m.name,
    disabled:
      (!cashierPayee && m.category === 'CASH') ||
      (cashierPayee && !m.show_in_cashier),
  }));

  const handleModeChange = (id: number) => {
    set({
      modeId: id,
      bankName: undefined,
      chequeNo: undefined,
      chequeDate: undefined,
    });
  };

  return (
    <div
      style={{
        border: '1px solid #e2e8f0',
        background: '#fafcff',
        borderRadius: 8,
        padding: '10px 12px',
        marginBottom: 14,
      }}
    >
      <Space
        align="center"
        wrap
        style={{
          width: '100%',
          justifyContent: 'space-between',
          marginBottom: 6,
        }}
      >
        <Text strong>
          Direct Payment — refund to client
        </Text>

        <Text strong style={{ color: '#b45309' }}>
          {amountLabel}
        </Text>
      </Space>

      <Row gutter={[12, 4]} align="middle">
        <Col xs={24} md={10}>
          <Checkbox
            disabled={disabled}
            checked={cashierPayee}
            onChange={(e) =>
              toggleCashierPayee(e.target.checked)
            }
          >
            <Text strong>Cashier Payee</Text>

            <Text
              type="secondary"
              style={{ marginLeft: 5 }}
            >
              Send to Cashier for payment confirmation
            </Text>
          </Checkbox>
        </Col>

        <Col xs={24} md={8}>
          <Form.Item
            label="Refund payment mode"
            required
            style={{ marginBottom: 4 }}
          >
            <Select
              size="middle"
              disabled={disabled}
              loading={modesQ.isLoading}
              value={value.modeId}
              placeholder="Select payment mode"
              options={modeOptions}
              onChange={handleModeChange}
            />
          </Form.Item>
        </Col>

        {category === 'CHEQUE' && (
          <>
            <Col xs={24} md={8}>
              <Form.Item
                label="Drawee bank"
                required
                style={{ marginBottom: 4 }}
              >
                <Input
                  size="middle"
                  disabled={disabled}
                  maxLength={150}
                  value={value.bankName}
                  onChange={(e) =>
                    set({ bankName: e.target.value })
                  }
                />
              </Form.Item>
            </Col>

            <Col xs={24} md={8}>
              <Form.Item
                label="Cheque no."
                required
                style={{ marginBottom: 4 }}
              >
                <Input
                  size="middle"
                  disabled={disabled}
                  maxLength={50}
                  value={value.chequeNo}
                  onChange={(e) =>
                    set({ chequeNo: e.target.value })
                  }
                />
              </Form.Item>
            </Col>

            <Col xs={24} md={8}>
              <Form.Item
                label="Cheque date"
                required
                style={{ marginBottom: 4 }}
              >
                <DatePicker
                  size="middle"
                  style={{ width: '100%' }}
                  format="DD/MM/YYYY"
                  disabled={disabled}
                  value={
                    value.chequeDate
                      ? dayjs(value.chequeDate)
                      : null
                  }
                  onChange={(d) =>
                    set({
                      chequeDate: d
                        ? d.format('YYYY-MM-DD')
                        : undefined,
                    })
                  }
                />
              </Form.Item>
            </Col>
          </>
        )}
      </Row>

      {modesQ.isError && (
        <Alert
          type="error"
          showIcon
          style={{ marginTop: 6 }}
          message="Could not load payment modes."
        />
      )}

      {category === 'CASH' && (
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 6 }}
          message="Cash-in-Hand will be selected in Accounting Lines. This refund must be routed through Cashier Payee."
        />
      )}

      {cashierPayee && category && category !== 'CASH' && (
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 6 }}
          message="This refund will remain pending in the Cashier queue. The Cashier confirms payment, then settlement and customer-ledger entries are appended to the original Credit Note Voucher."
        />
      )}

      {!cashierPayee && category && category !== 'CASH' && (
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 6 }}
          message={`${mode?.name} will be settled immediately using the accounts selected in Accounting Lines. No Cashier action or second voucher is created.`}
        />
      )}
    </div>
  );
};

export default CreditNoteRefundFields;
