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
  message,
} from 'antd';
import {
  PrinterOutlined,
  DownloadOutlined,
  CheckCircleOutlined,
  RollbackOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { isAxiosError } from 'axios';
import api from '@/lib/api';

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
  const handlePrint = () => {
    if (!data) return;

    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) {
      message.error('Please allow pop-ups to print');
      return;
    }

    const voucherNo = data.voucher_number || `#${data.id}`;
    const title = getVoucherTitle();
    const dateStr = dayjs(data.date).format('DD MMM YYYY');
    const narration = data.description || data.narration || '—';
    const currency = data.currency || 'BIF';

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${title} - ${voucherNo}</title>
        <style>
          @page { size: A4; margin: 14mm; }
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 12px; color: #111; }
          .voucher { width: 100%; max-width: 190mm; margin: 0 auto; border: 1.5px solid #222; }
          .header {
            text-align: center;
            padding: 14px 16px 10px;
            border-bottom: 1.5px solid #222;
          }
          .company-name {
            font-size: 22px;
            font-weight: 800;
            color: #0b3d91;
            letter-spacing: 1px;
            text-transform: uppercase;
          }
          .iso { font-size: 11px; color: #555; margin-top: 3px; }
          .address-bar {
            font-size: 10px;
            text-align: center;
            padding: 5px 12px;
            border-bottom: 1px solid #888;
            background: #f8f8f8;
          }
          .title-bar {
            text-align: center;
            font-size: 15px;
            font-weight: 700;
            letter-spacing: 1.5px;
            padding: 9px;
            border-bottom: 1.5px solid #222;
            background: #f0f4ff;
            text-transform: uppercase;
          }
          .meta-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            border-bottom: 1px solid #222;
          }
          .meta-cell {
            padding: 7px 12px;
            border-right: 1px solid #ccc;
          }
          .meta-cell:nth-child(2n) { border-right: none; }
          .meta-label {
            font-size: 9px;
            color: #555;
            text-transform: uppercase;
          }
          .meta-value {
            font-size: 13px;
            font-weight: 600;
            margin-top: 2px;
          }
          .narration {
            padding: 8px 12px;
            border-bottom: 1px solid #222;
          }
          table.entries { width: 100%; border-collapse: collapse; }
          table.entries th {
            background: #f0f0f0;
            border-bottom: 1px solid #222;
            border-right: 1px solid #ccc;
            padding: 6px 8px;
            font-size: 10px;
            text-transform: uppercase;
            text-align: left;
          }
          table.entries th:last-child { border-right: none; }
          table.entries td {
            border-bottom: 1px solid #e5e5e5;
            border-right: 1px solid #eee;
            padding: 6px 8px;
            font-size: 12px;
          }
          table.entries td:last-child { border-right: none; }
          .dr { color: #0a7a3e; font-weight: 600; }
          .cr { color: #b91c1c; font-weight: 600; }
          .text-right { text-align: right; }
          .totals td {
            font-weight: 700;
            background: #f8f8f8;
            border-top: 1.5px solid #222;
          }
          .amount-words {
            padding: 9px 12px;
            border-bottom: 1px solid #222;
            font-size: 12px;
          }
          .signatures {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
          }
          .sig-box {
            padding: 10px 8px 30px;
            border-right: 1px solid #ccc;
            text-align: center;
          }
          .sig-box:last-child { border-right: none; }
          .sig-label {
            font-size: 9px;
            font-weight: 600;
            text-transform: uppercase;
            color: #555;
            margin-bottom: 28px;
          }
          .sig-line {
            border-top: 1px solid #333;
            font-size: 9px;
            color: #666;
            padding-top: 3px;
          }
          @media print {
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          }
        </style>
      </head>
      <body>
        <div class="voucher">
          <div class="header">
            <div class="company-name">ALCHEM INDUSTRIES</div>
            <div class="iso">An ISO 9001:2015 Certified Company</div>
          </div>

          <div class="address-bar">
            13, Rue de la Victoire • B.P. 2491 Bujumbura, Burundi &nbsp;•&nbsp;
            Tel: 22 22 24 22 / 22 24 98 84 &nbsp;•&nbsp; NIF: 400000221
          </div>

          <div class="title-bar">${title}</div>

          <div class="meta-grid">
            <div class="meta-cell">
              <div class="meta-label">Voucher No</div>
              <div class="meta-value">${voucherNo}</div>
            </div>
            <div class="meta-cell">
              <div class="meta-label">Date</div>
              <div class="meta-value">${dateStr}</div>
            </div>
            <div class="meta-cell">
              <div class="meta-label">Source</div>
              <div class="meta-value">${(data.reference_type || data.source || '—').replace(/_/g, ' ')}</div>
            </div>
            <div class="meta-cell">
              <div class="meta-label">Reference</div>
              <div class="meta-value">${data.reference_number || data.reference_id || '—'}</div>
            </div>
          </div>

          <div class="narration">
            <strong>Narration:</strong> ${narration}
          </div>

          <table class="entries">
            <thead>
              <tr>
                <th style="width:48px">Dr/Cr</th>
                <th>Particulars (Ledger)</th>
                <th style="width:110px" class="text-right">Debit (${currency})</th>
                <th style="width:110px" class="text-right">Credit (${currency})</th>
              </tr>
            </thead>
            <tbody>
              ${(data.lines || [])
                .map((line: any) => {
                  const isDr = Number(line.debit) > 0;
                  return `
                    <tr>
                      <td><span class="${isDr ? 'dr' : 'cr'}">${isDr ? 'Dr' : 'Cr'}</span></td>
                      <td>
                        ${line.account_name || '—'}
                        ${line.account_code ? `<span style="color:#666;font-size:10px"> (${line.account_code})</span>` : ''}
                      </td>
                      <td class="text-right">${
                        isDr
                          ? Number(line.debit).toLocaleString('en-IN', { minimumFractionDigits: 2 })
                          : '—'
                      }</td>
                      <td class="text-right">${
                        !isDr
                          ? Number(line.credit).toLocaleString('en-IN', { minimumFractionDigits: 2 })
                          : '—'
                      }</td>
                    </tr>`;
                })
                .join('')}
              <tr class="totals">
                <td colspan="2" class="text-right">Total</td>
                <td class="text-right">${totals.debit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                <td class="text-right">${totals.credit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
              </tr>
            </tbody>
          </table>

          <div class="amount-words">
            <strong>Amount in Words:</strong>
            ${totals.debit.toLocaleString('en-IN')} ${currency} ONLY
          </div>

          <div class="signatures">
            <div class="sig-box">
              <div class="sig-label">Prepared By</div>
              <div class="sig-line">&nbsp;</div>
            </div>
            <div class="sig-box">
              <div class="sig-label">Verified By</div>
              <div class="sig-line">&nbsp;</div>
            </div>
            <div class="sig-box">
              <div class="sig-label">Approved By</div>
              <div class="sig-line">&nbsp;</div>
            </div>
            <div class="sig-box">
              <div class="sig-label">Receiver's Signature</div>
              <div class="sig-line">&nbsp;</div>
            </div>
          </div>
        </div>
        <script>window.onload = function(){ window.print(); }</script>
      </body>
      </html>
    `);
    printWindow.document.close();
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
              <Button icon={<PrinterOutlined />} onClick={handlePrint}>
                Print
              </Button>
              {/* Optional: keep PDF button only if backend endpoint exists */}
              {/* <Button icon={<DownloadOutlined />} onClick={handleDownloadPDF}>PDF</Button> */}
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
                        ? Number(line.debit).toLocaleString('en-IN', { minimumFractionDigits: 2 })
                        : '—'}
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500, color: '#d32f2f' }}>
                      {Number(line.credit) > 0
                        ? Number(line.credit).toLocaleString('en-IN', { minimumFractionDigits: 2 })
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
                  {totals.debit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div>
                <Text type="secondary">Total Credit</Text>
                <div style={{ color: '#d32f2f', fontSize: 16 }}>
                  {totals.credit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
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