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

      fetch(`/api/v1/journals/vouchers/${voucherNumber}`)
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
      const response = await fetch(
        `/api/v1/accounting/vouchers/${voucherNumber}/pdf`
      );

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || 'Failed to generate PDF');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${voucherNumber.replace(/\//g, '-')}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      message.success('PDF downloaded successfully');
    } catch (err: any) {
      message.error(err.message || 'Could not download PDF');
      console.error('PDF download failed:', err);
    } finally {
      setPdfLoading(false);
    }
  };

  const handlePrint = () => {
    if (!voucherNumber) return;
    // Best practice: open clean PDF version in new tab → user prints from there
    window.open(
      `/api/v1/accounting/vouchers/${voucherNumber}/pdf`,
      '_blank',
      'noopener,noreferrer'
    );
    message.info('Opening PDF for printing...');
  };

  const voucherType = data?.voucher_type || data?.reference_type || 'Voucher';

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={null}
      footer={null}
      width={820}
      centered
      maskClosable={false}
      destroyOnClose
      styles={{
        body: { padding: '12px 20px 16px', maxHeight: '82vh', overflowY: 'auto' },
      }}
    >
      {loading && (
        <div style={{ textAlign: 'center', padding: '80px 0' }}>
          <Spin size="large" />
        </div>
      )}

      {error && (
        <Alert
          type="error"
          message="Error loading voucher"
          description={error}
          showIcon
          style={{ margin: '20px 0' }}
        />
      )}

      {data && !loading && !error && (
        <div style={{ fontSize: 14 }}>
          {/* HEADER */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 12,
              paddingBottom: 10,
              borderBottom: '1px solid #e5e5e5',
            }}
          >
            <div>
              <Title level={4} style={{ margin: 0 }}>
                {voucherType}
              </Title>
              <Text strong>{data.voucher_number}</Text>
            </div>

            <Space size="small">
              <Tag color="success" icon={<CheckCircleOutlined />} style={{ margin: 0 }}>
                POSTED
              </Tag>

              <Button
                size="small"
                icon={<PrinterOutlined />}
                onClick={handlePrint}
                disabled={pdfLoading}
              >
                Print
              </Button>

              <Button
                size="small"
                icon={<DownloadOutlined />}
                onClick={handleDownloadPDF}
                loading={pdfLoading}
              >
                PDF
              </Button>
            </Space>
          </div>

          {/* META INFO - compact grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '8px 24px',
              marginBottom: 12,
              background: '#f9f9f9',
              padding: '10px 14px',
              borderRadius: 6,
            }}
          >
            <div>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Date
              </Text>
              <div style={{ fontWeight: 500 }}>
                {data.date
                  ? new Date(data.date).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : '—'}
              </div>
            </div>

            <div>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Source
              </Text>
              <div style={{ fontWeight: 500 }}>
                {data.source || data.reference_type || '—'}
              </div>
            </div>

            <div>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Reference
              </Text>
              <div style={{ fontWeight: 500 }}>
                {data.reference_number || data.voucher_number || '—'}
              </div>
            </div>
          </div>

          {/* NARRATION */}
          {data.description && (
            <div style={{ marginBottom: 12 }}>
              <Text
                type="secondary"
                style={{ fontSize: 12, display: 'block', marginBottom: 4 }}
              >
                Narration
              </Text>
              <div
                style={{
                  background: '#fdfdfd',
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: '1px solid #eee',
                  lineHeight: 1.4,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {data.description}
              </div>
            </div>
          )}

          {/* ACCOUNTING ENTRIES TABLE */}
          <div style={{ marginBottom: 8 }}>
            <Text
              strong
              style={{ fontSize: 15, display: 'block', marginBottom: 6 }}
            >
              Accounting Entries
            </Text>

            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 14,
                lineHeight: 1.3,
              }}
            >
              <thead>
                <tr
                  style={{
                    background: '#f5f5f5',
                    borderBottom: '1px solid #ddd',
                  }}
                >
                  <th style={{ padding: '6px 8px', textAlign: 'left', width: '60px' }}>
                    Dr/Cr
                  </th>
                  <th style={{ padding: '6px 8px', textAlign: 'left' }}>
                    Particulars
                  </th>
                  <th
                    style={{ padding: '6px 8px', textAlign: 'right', width: '110px' }}
                  >
                    Debit (₹)
                  </th>
                  <th
                    style={{ padding: '6px 8px', textAlign: 'right', width: '110px' }}
                  >
                    Credit (₹)
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.lines?.map((line: any, i: number) => (
                  <tr key={i} style={{ borderBottom: '1px solid #f0f0f0' }}>
                    <td style={{ padding: '6px 8px' }}>
                      <Tag
                        color={line.type === 'DEBIT' ? 'success' : 'error'}
                        style={{ minWidth: 48, textAlign: 'center', padding: '2px 6px' }}
                      >
                        {line.type === 'DEBIT' ? 'Dr' : 'Cr'}
                      </Tag>
                    </td>
                    <td style={{ padding: '6px 8px' }}>
                      {line.account_name}{' '}
                      <Text type="secondary">({line.account_code})</Text>
                    </td>
                    <td
                      style={{
                        padding: '6px 8px',
                        textAlign: 'right',
                        fontWeight: line.type === 'DEBIT' ? 600 : 400,
                        color: line.type === 'DEBIT' ? '#216e39' : '#333',
                      }}
                    >
                      {line.type === 'DEBIT'
                        ? line.amount.toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                          })
                        : '—'}
                    </td>
                    <td
                      style={{
                        padding: '6px 8px',
                        textAlign: 'right',
                        fontWeight: line.type === 'CREDIT' ? 600 : 400,
                        color: line.type === 'CREDIT' ? '#a83232' : '#333',
                      }}
                    >
                      {line.type === 'CREDIT'
                        ? line.amount.toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                          })
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* TOTALS */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 48,
                marginTop: 8,
                fontSize: 14.5,
                fontWeight: 600,
              }}
            >
              <div>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  Total Debit
                </Text>
                <div style={{ color: '#216e39' }}>
                  ₹{' '}
                  {data.totals.debit.toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                  })}
                </div>
              </div>
              <div>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  Total Credit
                </Text>
                <div style={{ color: '#a83232' }}>
                  ₹{' '}
                  {data.totals.credit.toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* AUDIT TRAIL */}
          <div
            style={{
              fontSize: 12.5,
              color: '#6b7280',
              textAlign: 'right',
              marginTop: 12,
              paddingTop: 8,
              borderTop: '1px solid #eee',
            }}
          >
            <Space size="middle" split={<span>•</span>}>
              <span>
                Created By: <strong>{data.audit?.created_by || 'System'}</strong>
              </span>
              <span>
                Created:{' '}
                <strong>
                  {new Date(data.audit?.created_at).toLocaleString('en-IN', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </strong>
              </span>
              {data.audit?.posted_at && (
                <span>
                  Posted:{' '}
                  <strong>
                    {new Date(data.audit.posted_at).toLocaleString('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </strong>
                </span>
              )}
            </Space>
          </div>

          {/* ACTIONS */}
          <div style={{ textAlign: 'center', marginTop: 20 }}>
            <Button type="primary" onClick={onClose} style={{ minWidth: 140 }}>
              Close
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
};

export default VoucherViewDialog;