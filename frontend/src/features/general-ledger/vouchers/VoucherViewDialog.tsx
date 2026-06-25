// frontend/src/features/general-ledger/vouchers/VoucherViewDialog.tsx

import React, { useState, useEffect } from 'react';
import {
  Modal,
  Button,
  Spin,
  Alert,
  Tag,
  Space,
  Typography,
  message,
} from 'antd';
import {
  PrinterOutlined,
  DownloadOutlined,
  CheckCircleOutlined,
  RollbackOutlined,
} from '@ant-design/icons';

const { Text, Title } = Typography;

interface VoucherViewDialogProps {
  voucherNumber: string | null;
  open: boolean;
  onClose: () => void;
}

const VoucherViewDialog: React.FC<VoucherViewDialogProps> = ({
  voucherNumber,
  open,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    if (open && voucherNumber) {
      setLoading(true);
      setError(null);
      setData(null);

      fetch(`/api/v1/journals/${voucherNumber}`)
        .then(async (res) => {
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.detail || `HTTP ${res.status}`);
          }
          return res.json();
        })
        .then(setData)
        .catch((err) => {
          console.error('Voucher fetch error:', err);
          setError(err.message || 'Failed to load voucher details');
        })
        .finally(() => setLoading(false));
    }
  }, [open, voucherNumber]);

  const handleDownloadPDF = async () => {
    if (!voucherNumber) return;
    setPdfLoading(true);
    try {
      const response = await fetch(`/api/v1/accounting/vouchers/${voucherNumber}/pdf`);
      if (!response.ok) throw new Error('Failed to generate PDF');
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Voucher-${voucherNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      message.success('PDF downloaded successfully');
    } catch (err: any) {
      message.error(err.message || 'Could not download PDF');
    } finally {
      setPdfLoading(false);
    }
  };

  const handlePrint = () => {
    if (!voucherNumber) return;
    window.open(`/api/v1/accounting/vouchers/${voucherNumber}/pdf`, '_blank');
    message.info('Opening PDF for printing...');
  };

  // Calculate totals safely
  const totals = React.useMemo(() => {
    if (!data?.lines?.length) return { debit: 0, credit: 0 };
    return data.lines.reduce(
      (acc: any, line: any) => {
        acc.debit += Number(line.debit) || 0;
        acc.credit += Number(line.credit) || 0;
        return acc;
      },
      { debit: 0, credit: 0 }
    );
  }, [data]);

  const getVoucherTitle = () => {
    if (data?.voucher_type) return data.voucher_type;
    if (data?.reference_type?.includes('CONTRA')) return 'Contra Voucher';
    if (data?.reference_type?.includes('RECEIPT')) return 'Receipt Voucher';
    if (data?.reference_type?.includes('PAYMENT')) return 'Payment Voucher';
    return 'Voucher';
  };

  // Determine if this entry represents a reversal chain lifecycle item
  const isVoucherReversed = React.useMemo(() => {
    if (!data) return false;
    return (
      data.status === 'reversed' ||
      data.voucher_type === 'REVERSAL' ||
      data.reference_type === 'MANUAL_REVERSE' ||
      data.reference_number?.startsWith('REV-')
    );
  }, [data]);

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
      styles={{ body: { padding: '0', maxHeight: '85vh', overflowY: 'auto' } }}
    >
      {loading && (
        <div style={{ textAlign: 'center', padding: '100px 0' }}>
          <Spin size="large" />
        </div>
      )}

      {error && (
        <Alert type="error" message="Error loading voucher" description={error} showIcon style={{ margin: 20 }} />
      )}

      {data && !loading && !error && (
        <div style={{ padding: '20px' }}>
          {/* HEADER */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, borderBottom: '1px solid #e5e5e5', paddingBottom: 12 }}>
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
              <Button icon={<PrinterOutlined />} onClick={handlePrint}>
                Print
              </Button>
              <Button icon={<DownloadOutlined />} onClick={handleDownloadPDF} loading={pdfLoading}>
                PDF
              </Button>
            </Space>
          </div>

          {/* META INFO */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: 20, background: '#fafafa', padding: '16px', borderRadius: 8 }}>
            <div>
              <Text type="secondary">Date</Text>
              <div style={{ fontWeight: 500, fontSize: 15 }}>
                {new Date(data.date).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </div>
            </div>
            <div>
              <Text type="secondary">Source</Text>
              <div style={{ fontWeight: 500, fontSize: 15 }}>
                {data.reference_type?.replace(/_/g, ' ') || '—'}
              </div>
            </div>
            <div>
              <Text type="secondary">Reference</Text>
              <div style={{ fontWeight: 500, fontSize: 15 }}>
                {data.reference_number || data.reference_id || '—'}
              </div>
            </div>
          </div>

          {/* NARRATION */}
          {data.description && (
            <div style={{ marginBottom: 20 }}>
              <Text type="secondary" style={{ fontSize: 13 }}>Narration</Text>
              <div style={{ background: '#fff', padding: '12px 16px', border: '1px solid #e5e5e5', borderRadius: 6, marginTop: 4 }}>
                {data.description}
              </div>
            </div>
          )}

          {/* ACCOUNTING ENTRIES */}
          <div>
            <Text strong style={{ fontSize: 16, marginBottom: 12, display: 'block' }}>
              Accounting Entries
            </Text>

            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f5f5f5' }}>
                  <th style={{ padding: '10px 12px', textAlign: 'left', width: '70px' }}>Dr/Cr</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left' }}>Particulars</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', width: '140px' }}>Debit (₹)</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', width: '140px' }}>Credit (₹)</th>
                </tr>
              </thead>
              <tbody>
                {data.lines?.map((line: any, i: number) => (
                  <tr key={i} style={{ borderBottom: '1px solid #f0f0f0' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <Tag color={line.debit > 0 ? 'green' : 'red'} style={{ minWidth: 50, textAlign: 'center' }}>
                        {line.debit > 0 ? 'Dr' : 'Cr'}
                      </Tag>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      {line.account_name} <Text type="secondary">({line.account_code})</Text>
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, color: '#216e39' }}>
                      {line.debit ? Number(line.debit).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '—'}
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, color: '#d32f2f' }}>
                      {line.credit ? Number(line.credit).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* TOTALS */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 60, marginTop: 16, fontWeight: 600 }}>
              <div>
                <Text type="secondary">Total Debit</Text>
                <div style={{ color: '#216e39', fontSize: 16 }}>
                  ₹ {totals.debit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div>
                <Text type="secondary">Total Credit</Text>
                <div style={{ color: '#d32f2f', fontSize: 16 }}>
                  ₹ {totals.credit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>
          </div>

          {/* CLOSE BUTTON */}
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