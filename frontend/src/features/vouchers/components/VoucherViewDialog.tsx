// frontend/src/features/general-ledger/vouchers/VoucherViewDialog.tsx
import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Modal,
  Button,
  Spin,
  Alert,
  Tag,
  Space,
  Typography,
} from 'antd';
import {
  PrinterOutlined,
  CheckCircleOutlined,
  RollbackOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { isAxiosError } from 'axios';
import api from '@/lib/api';
import { printVoucherPdf } from '../utils/printVoucherPdf';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text, Title } = Typography;

interface VoucherViewDialogProps {
  voucherId: number | null;
  open: boolean;
  onClose: () => void;
}

const VoucherViewDialog: React.FC<VoucherViewDialogProps> = ({
  voucherId,
  open,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);
  const [printing, setPrinting] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && voucherId) {
      setLoading(true);
      setError(null);
      setData(null);

      api.get(`/journals/${voucherId}`)
        .then((res) => setData(res.data))
        .catch((err: unknown) => {
          console.error('Voucher fetch error:', err);
          const responseMessage = isAxiosError(err)
            ? err.response?.data?.detail || err.response?.data?.message
            : null;
          setError(
            typeof responseMessage === 'string'
              ? responseMessage
              : err instanceof Error
                ? err.message
                : 'Failed to load voucher details',
          );
        })
        .finally(() => setLoading(false));
    }
  }, [open, voucherId]);

  const totals = useMemo(() => {
    if (!data?.lines?.length) return { debit: 0, credit: 0 };
    return data.lines.reduce(
      (acc: any, line: any) => {
        acc.debit += Number(line.debit) || 0;
        acc.credit += Number(line.credit) || 0;
        return acc;
      },
      { debit: 0, credit: 0 },
    );
  }, [data]);

  const isVoucherReversed = useMemo(() => {
    if (!data) return false;
    return (
      data.status === 'reversed' ||
      data.voucher_type === 'REVERSAL' ||
      data.reference_type === 'MANUAL_REVERSE' ||
      data.reference_number?.startsWith('REV-')
    );
  }, [data]);

  const getVoucherTitle = () => {
    const type = (data?.voucher_type || '').toUpperCase();
    if (type.includes('SALES')) return 'Sales Voucher';
    if (type.includes('PURCHASE')) return 'Purchase Voucher';
    if (type.includes('RECEIPT') || type.includes('BANK_RECEIPT') || type.includes('CASH_RECEIPT'))
      return 'Receipt Voucher';
    if (type.includes('PAYMENT') || type.includes('BANK_PAYMENT') || type.includes('CASH_PAYMENT'))
      return 'Payment Voucher';
    if (type.includes('CONTRA')) return 'Contra Voucher';
    if (type.includes('JOURNAL')) return 'Journal Voucher';
    if (type.includes('REVERSAL')) return 'Reversal Voucher';
    return data?.voucher_type || 'Voucher';
  };

  // ── Client-side print (Tally / Cash-Payment-Voucher style) ───────────────
  const handlePrint = async () => {
    if (!data) return;
    setPrinting(true);
    try {
      await printVoucherPdf(data.id);
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={null}
      footer={null}
      width={850}
      centered
      maskClosable={false}
      destroyOnClose
      styles={{ body: { padding: 0, maxHeight: '85vh', overflowY: 'auto' } }}
    >
      {loading && (
        <div style={{ textAlign: 'center', padding: '100px 0' }}>
          <Spin size="large" />
        </div>
      )}

      {error && (
        <Alert
          type="error"
          message="Error loading voucher"
          description={error}
          showIcon
          style={{ margin: 20 }}
        />
      )}

      {data && !loading && !error && (
        <div style={{ padding: 20 }} ref={printRef}>
          {/* HEADER */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 16,
              borderBottom: '1px solid #e5e5e5',
              paddingBottom: 12,
            }}
          >
            <div>
              <Title level={4} style={{ margin: 0 }}>
                {getVoucherTitle()}
              </Title>
              <Text strong style={{ fontSize: 16 }}>
                {data.voucher_number || `#${data.id}`}
              </Text>
            </div>

            <Space size="middle">
              {isVoucherReversed ? (
                <Tag color="orange" icon={<RollbackOutlined />}>
                  REVERSED
                </Tag>
              ) : (
                <Tag color="success" icon={<CheckCircleOutlined />}>
                  {data.is_posted ? 'POSTED' : 'DRAFT'}
                </Tag>
              )}
              <Button icon={<PrinterOutlined />} onClick={handlePrint} loading={printing}>
                Print
              </Button>
            </Space>
          </div>

          {/* META */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 16,
              marginBottom: 20,
              background: '#fafafa',
              padding: 16,
              borderRadius: 8,
            }}
          >
            <div>
              <Text type="secondary">Date</Text>
              <div style={{ fontWeight: 500, fontSize: 15 }}>
                {dayjs(data.date).format('DD MMM YYYY')}
              </div>
            </div>
            <div>
              <Text type="secondary">Source</Text>
              <div style={{ fontWeight: 500, fontSize: 15 }}>
                {(data.reference_type || data.source || '—').replace(/_/g, ' ')}
              </div>
            </div>
            <div>
              <Text type="secondary">Reference</Text>
              <div style={{ fontWeight: 500, fontSize: 15 }}>
                {data.reference_number || data.reference_id || '—'}
              </div>
            </div>
            {data.voucher_type && (
              <div>
                <Text type="secondary">Type</Text>
                <div style={{ fontWeight: 500, fontSize: 15 }}>
                  {String(data.voucher_type).replace(/_/g, ' ')}
                </div>
              </div>
            )}
          </div>

          {/* NARRATION */}
          {(data.description || data.narration) && (
            <div style={{ marginBottom: 20 }}>
              <Text type="secondary" style={{ fontSize: 13 }}>
                Narration
              </Text>
              <div
                style={{
                  background: '#fff',
                  padding: '12px 16px',
                  border: '1px solid #e5e5e5',
                  borderRadius: 6,
                  marginTop: 4,
                }}
              >
                {data.description || data.narration}
              </div>
            </div>
          )}

          {/* ENTRIES */}
          <div>
            <Text strong style={{ fontSize: 16, marginBottom: 12, display: 'block' }}>
              Accounting Entries
            </Text>

            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f5f5f5' }}>
                  <th style={{ padding: '10px 12px', textAlign: 'left', width: 70 }}>Dr/Cr</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left' }}>Particulars</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', width: 140 }}>Debit</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', width: 140 }}>Credit</th>
                </tr>
              </thead>
              <tbody>
                {data.lines?.map((line: any, i: number) => (
                  <tr key={line.id ?? i} style={{ borderBottom: '1px solid #f0f0f0' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <Tag
                        color={Number(line.debit) > 0 ? 'green' : 'red'}
                        style={{ minWidth: 50, textAlign: 'center' }}
                      >
                        {Number(line.debit) > 0 ? 'Dr' : 'Cr'}
                      </Tag>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      {line.account_name}{' '}
                      <Text type="secondary">({line.account_code})</Text>
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, color: '#216e39' }}>
                      {Number(line.debit) > 0
                        ? formatCurrency(line.debit, { currencyCode: data.currency })
                        : '—'}
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, color: '#d32f2f' }}>
                      {Number(line.credit) > 0
                        ? formatCurrency(line.credit, { currencyCode: data.currency })
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 60, marginTop: 16, fontWeight: 600 }}>
              <div>
                <Text type="secondary">Total Debit</Text>
                <div style={{ color: '#216e39', fontSize: 16 }}>
                  {formatCurrency(totals.debit, { currencyCode: data.currency })}
                </div>
              </div>
              <div>
                <Text type="secondary">Total Credit</Text>
                <div style={{ color: '#d32f2f', fontSize: 16 }}>
                  {formatCurrency(totals.credit, { currencyCode: data.currency })}
                </div>
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'center', marginTop: 32 }}>
            <Button type="primary" size="large" onClick={onClose} style={{ minWidth: 160 }}>
              Close
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
};

export default VoucherViewDialog;