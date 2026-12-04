import { useEffect, useMemo } from 'react';
import { Alert, Col, DatePicker, Form, Input, Row, Select, Typography } from 'antd';
import dayjs from 'dayjs';
import { useMappedBanks, useReceiptModes } from '@/features/cashier/api/cashierReceiptApi';
import type { CreditNoteRefundInput } from '../../lib/salesCreditNoteApi';

const { Text } = Typography;

export interface RefundFormState {
  modeId?: number;
  ledgerId?: number;
  referenceNo?: string;
  bankName?: string;
  chequeNo?: string;
  chequeDate?: string;
}

export function refundIsValid(s: RefundFormState, category?: string): boolean {
  if (!s.modeId || !category) return false;
  if (category === 'CASH') return true;
  if (!s.ledgerId) return false;
  if (category === 'BANK' || category === 'WALLET') return !!s.referenceNo?.trim();
  if (category === 'CHEQUE') return !!(s.chequeNo?.trim() && s.chequeDate && s.bankName?.trim());
  return true;
}

export function toRefundPayload(s: RefundFormState, category?: string): CreditNoteRefundInput | undefined {
  if (!s.modeId) return undefined;
  const cash = category === 'CASH';
  return {
    payment_mode_id: s.modeId,
    ledger_account_id: cash ? undefined : s.ledgerId,
    reference_no: s.referenceNo?.trim() || undefined,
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

const CreditNoteRefundFields: React.FC<Props> = ({ value, onChange, amountLabel, disabled }) => {
  const modesQ = useReceiptModes('CREDIT');
  const banksQ = useMappedBanks();
  const modes = modesQ.data ?? [];
  const banks = banksQ.data ?? [];
  const mode = useMemo(() => modes.find((m) => m.id === value.modeId), [modes, value.modeId]);
  const cat = mode?.category;

  useEffect(() => {
    if (!value.modeId && modes.length) {
      onChange({ ...value, modeId: (modes.find((m) => m.category === 'CASH') ?? modes[0]).id });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modes]);

  const set = (patch: Partial<RefundFormState>) => onChange({ ...value, ...patch });

  return (
    <div style={{ border: '1px solid #fde68a', background: '#fffbeb', borderRadius: 8, padding: 12, marginTop: 16 }}>
      <Text strong>Direct Payment — refund to client ({amountLabel})</Text>
      <Row gutter={12} style={{ marginTop: 8 }}>
        <Col xs={24} md={8}>
          <Form.Item label="Refund payment mode" style={{ marginBottom: 8 }} required>
            <Select
              disabled={disabled} loading={modesQ.isLoading} value={value.modeId}
              placeholder="Select payment mode"
              options={modes.map((m) => ({ value: m.id, label: m.name }))}
              onChange={(id) => onChange({ modeId: id })}
            />
          </Form.Item>
        </Col>

        {cat && cat !== 'CASH' && (
          <Col xs={24} md={8}>
            <Form.Item label="Bank ledger" style={{ marginBottom: 8 }} required>
              <Select
                disabled={disabled} showSearch optionFilterProp="label" loading={banksQ.isLoading}
                value={value.ledgerId} placeholder="Select bank ledger"
                options={banks.map((b) => ({
                  value: b.ledger_account_id,
                  label: `${b.ledger_code ?? ''} — ${b.ledger_name || b.bank_name}`,
                }))}
                onChange={(v) => set({ ledgerId: v })}
              />
            </Form.Item>
          </Col>
        )}

        {(cat === 'BANK' || cat === 'WALLET') && (
          <Col xs={24} md={8}>
            <Form.Item label={cat === 'WALLET' ? `${mode?.name} reference` : 'Transfer / OV reference'} style={{ marginBottom: 8 }} required>
              <Input disabled={disabled} maxLength={100} value={value.referenceNo}
                onChange={(e) => set({ referenceNo: e.target.value })} />
            </Form.Item>
          </Col>
        )}

        {cat === 'CHEQUE' && (
          <>
            <Col xs={24} md={8}>
              <Form.Item label="Drawee bank" style={{ marginBottom: 8 }} required>
                <Input disabled={disabled} maxLength={150} value={value.bankName}
                  onChange={(e) => set({ bankName: e.target.value })} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item label="Cheque no." style={{ marginBottom: 8 }} required>
                <Input disabled={disabled} maxLength={50} value={value.chequeNo}
                  onChange={(e) => set({ chequeNo: e.target.value })} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item label="Cheque date" style={{ marginBottom: 8 }} required>
                <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" disabled={disabled}
                  value={value.chequeDate ? dayjs(value.chequeDate) : null}
                  onChange={(d) => set({ chequeDate: d ? d.format('YYYY-MM-DD') : undefined })} />
              </Form.Item>
            </Col>
          </>
        )}
      </Row>

      {cat === 'CASH' ? (
        <Alert type="info" showIcon message="Cash refund: posting will send a request to the Cashier (Cashier → Sales Credit Note). The cash is paid and the payment entry is booked there." />
      ) : cat ? (
        <Alert type="info" showIcon message={`${mode?.name} refund: the payment entry (Dr customer / Cr bank ledger) is posted together with this credit note.`} />
      ) : null}
    </div>
  );
};

export default CreditNoteRefundFields;