// src/features/cashier/components/CashHandoverFormModal.tsx
import React, { useEffect, useState } from 'react';
import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Col,
  DatePicker,
  Flex,
  Input,
  InputNumber,
  message,
  Modal,
  Row,
  Typography,
} from 'antd';
import { SaveOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';

import {
  DENOMINATIONS,
  printCashHandoverPdf,
  useCreateHandover,
  useHandoverContext,
  useHandoverRecipients,
  type QtyKey,
} from '../api/cashHandoverApi';

const { Text } = Typography;

const money = (n: number) =>
  Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

const emptyQty = (): Record<QtyKey, number> => ({
  qty100: 0,
  qty500: 0,
  qty1000: 0,
  qty2000: 0,
  qty5000: 0,
  qty10000: 0,
});

const errorText = (e: any, fallback: string): string => {
  const m = e?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || e?.message || fallback;
};

const cell: React.CSSProperties = {
  padding: '6px 8px',
  borderBottom: '1px solid #f0f0f0',
};
const num: React.CSSProperties = {
  ...cell,
  textAlign: 'right',
  fontFamily: 'monospace',
};

const Line: React.FC<{
  label: string;
  strong?: boolean;
  children: React.ReactNode;
}> = ({ label, strong, children }) => (
  <div
    style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      ...cell,
    }}
  >
    <Text strong={strong}>{label}</Text>
    <Text strong={strong} style={{ fontFamily: 'monospace' }}>
      {children}
    </Text>
  </div>
);

interface CashHandoverFormModalProps {
  open: boolean;
  companyKey?: number;
  onClose: () => void;
  onSuccess?: () => void;
}

export const CashHandoverFormModal: React.FC<CashHandoverFormModalProps> = ({
  open,
  companyKey,
  onClose,
  onSuccess,
}) => {
  const [date, setDate] = useState(todayYmd());
  const [receiver, setReceiver] = useState('');
  const [receiverKey, setReceiverKey] = useState<number>();
  const [qty, setQty] = useState<Record<QtyKey, number>>(emptyQty);
  const [opening, setOpening] = useState<number | null>(null);
  const [remarks, setRemarks] = useState('');

  // Reset form state every time the popup opens
  useEffect(() => {
    if (!open) return;
    setDate(todayYmd());
    setReceiver('');
    setReceiverKey(undefined);
    setQty(emptyQty());
    setOpening(null);
    setRemarks('');
  }, [open]);

  // Reset quantities & opening override if company or date changes while open
  useEffect(() => {
    if (!open) return;
    setOpening(null);
    setQty(emptyQty());
  }, [companyKey, date, open]);

  const ctxQ = useHandoverContext(open ? companyKey : undefined, date);
  const recipients = useHandoverRecipients(
    open && !receiverKey ? receiver.trim() : '',
  );
  const createMut = useCreateHandover();

  const ctx = ctxQ.data;
  const total = DENOMINATIONS.reduce((s, d) => s + d * qty[`qty${d}`], 0);
  const openingCash =
    ctx?.openingEditable && opening != null ? opening : (ctx?.openingCash ?? 0);
  const totalBefore = openingCash + (ctx?.todayCash ?? 0);
  const cashDifference = Math.round((totalBefore - total) * 100) / 100;
  const exceeds = !!ctx && cashDifference < 0;
  const canSave =
    !!companyKey &&
    !!ctx &&
    !ctx.blockedReason &&
    !!receiver.trim() &&
    total > 0 &&
    !ctxQ.isLoading &&
    !ctxQ.isFetching;

  const print = async (id: string) => {
    try {
      await printCashHandoverPdf(id);
    } catch (e) {
      message.error(errorText(e, 'Failed to print cash handover'));
    }
  };

  const save = () => {
    if (!canSave || !companyKey) return;
    Modal.confirm({
      title: 'Confirm cash handover',
      content: `Hand over BIF ${money(total)} to ${receiver.trim()}?`,
      okText: 'Save handover',
      onOk: async () => {
        try {
          const saved = await createMut.mutateAsync({
            companyKey,
            handoverDate: date,
            handedOverToName: receiver.trim(),
            handedOverToKey: receiverKey,
            openingCash: ctx?.openingEditable ? openingCash : undefined,
            remarks: remarks.trim() || undefined,
            ...qty,
          });
          onSuccess?.();
          onClose();
          Modal.success({
            title: `Saved ${saved.handoverNo}`,
            content: 'Print the form for signatures.',
            okText: 'Print',
            okCancel: true,
            cancelText: 'Close',
            onOk: () => {
              void print(saved.id);
            },
          });
        } catch (e) {
          message.error(errorText(e, 'Failed to save cash handover'));
        }
      },
    });
  };

  return (
    <Modal
      title="New Cash Handover"
      open={open}
      onCancel={onClose}
      footer={null}
      centered
      width={1050}
      destroyOnHidden
      maskClosable={false}
      styles={{ body: { maxHeight: '80vh', overflowY: 'auto', paddingTop: 12 } }}
    >
      {!companyKey && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 8 }}
          message="Select a company first."
        />
      )}
      {ctxQ.isError && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 8 }}
          message={errorText(ctxQ.error, 'Could not load cash position')}
        />
      )}
      {ctx?.blockedReason && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 8 }}
          message={ctx.blockedReason}
        />
      )}

      <Card size="small" style={{ marginBottom: 8, borderRadius: 8 }}>
        <Row gutter={[12, 8]}>
          <Col xs={24} md={6}>
            <Text type="secondary">Date</Text>
            <DatePicker
              style={{ width: '100%' }}
              format="DD/MM/YYYY"
              allowClear={false}
              value={dayjs(date)}
              disabledDate={(d) => d.isAfter(dayjs(todayYmd()), 'day')}
              onChange={(d) => d && setDate(d.format('YYYY-MM-DD'))}
            />
          </Col>
          <Col xs={24} md={9}>
            <Text type="secondary">Cashier (logged in)</Text>
            <Input value={ctx?.cashierName ?? ''} readOnly />
          </Col>
          <Col xs={24} md={9}>
            <Text type="secondary">Cash Handover To *</Text>
            <AutoComplete
              style={{ width: '100%' }}
              placeholder="Search a user or type a name"
              maxLength={150}
              value={receiver}
              options={(recipients.data ?? []).map((r) => ({
                key: r.userKey,
                value: r.name,
                userKey: r.userKey,
              }))}
              onChange={(v) => {
                setReceiver(v ?? '');
                setReceiverKey(undefined);
              }}
              onSelect={(v, option) => {
                setReceiver(v);
                setReceiverKey(option.userKey);
              }}
            />
          </Col>
        </Row>
      </Card>

      <Row gutter={8}>
        <Col xs={24} lg={13}>
          <Card
            size="small"
            title="Denomination"
            style={{ marginBottom: 8, borderRadius: 8 }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={num}>Note (BIF)</th>
                  <th style={num}>No. of notes</th>
                  <th style={num}>Amount (BIF)</th>
                </tr>
              </thead>
              <tbody>
                {DENOMINATIONS.map((d) => (
                  <tr key={d}>
                    <td style={num}>{money(d)}</td>
                    <td style={num}>
                      <InputNumber
                        aria-label={`Number of ${d} notes`}
                        min={0}
                        max={1000000}
                        precision={0}
                        controls={false}
                        value={qty[`qty${d}`] || null}
                        placeholder="0"
                        style={{ width: 140 }}
                        onChange={(v) =>
                          setQty((q) => ({ ...q, [`qty${d}`]: Number(v ?? 0) }))
                        }
                      />
                    </td>
                    <td style={num}>{money(d * qty[`qty${d}`])}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td style={cell} colSpan={2}>
                    <Text strong>TOTAL AMOUNT HANDED OVER (BIF)</Text>
                  </td>
                  <td style={{ ...num, fontSize: 17, fontWeight: 700 }}>
                    {money(total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </Card>
        </Col>

        <Col xs={24} lg={11}>
          <Card
            size="small"
            title="Cash position (BIF)"
            loading={ctxQ.isLoading}
            style={{ marginBottom: 8, borderRadius: 8 }}
          >
            <Line label={ctx?.openingEditable ? 'Initial Opening Cash' : 'Opening Cash (Previous Closing)'}>
              {ctx?.openingEditable ? (
                <InputNumber
                  aria-label="Opening cash"
                  min={0}
                  precision={2}
                  controls={false}
                  style={{ width: 150 }}
                  value={opening ?? ctx.openingCash}
                  onChange={(v) => setOpening(v == null ? null : Number(v))}
                />
              ) : (
                money(openingCash)
              )}
            </Line>
            {!!ctx?.carriedCash && (
              <div style={{ ...cell, textAlign: 'right' }}>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Includes {money(ctx.carriedCash)} recorded after {ctx.previousHandoverNo}
                </Text>
              </div>
            )}
            <Line label="Actual Cash to be Handed Over" strong>{money(totalBefore)}</Line>
            <div style={{ ...cell, textAlign: 'right' }}>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Received {money(ctx?.cashReceived ?? 0)} − Paid{' '}
                {money(ctx?.cashPaid ?? 0)}
              </Text>
            </div>
            <Line label="Cash Handed Over" strong>{money(total)}</Line>
            <Line label="Cash Difference" strong>
              {money(cashDifference)}
            </Line>
            {exceeds && (
              <Alert
                type="error"
                showIcon
                style={{ marginTop: 8 }}
                message={`Handover is greater than the actual cash position by BIF ${money(Math.abs(cashDifference))}. You can still save this handover; the negative cash difference will be recorded.`}
              />
            )}
            <Input.TextArea
              aria-label="Remarks"
              placeholder="Remarks (optional)"
              rows={3}
              maxLength={500}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              style={{ marginTop: 8 }}
            />
          </Card>
        </Col>
      </Row>

      <Flex justify="space-between" align="center" style={{ marginTop: 8 }}>
        <Text strong>
          {total > 0 ? `Total Handover: BIF ${money(total)}` : ''}
        </Text>
        <Flex gap={8}>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="primary"
            icon={<SaveOutlined />}
            disabled={!canSave || ctxQ.isFetching}
            loading={createMut.isPending}
            onClick={save}
          >
            Save Handover
          </Button>
        </Flex>
      </Flex>
    </Modal>
  );
};
