// src/features/general-ledger/vouchers/SalesVoucherPrint.tsx
import React, { useRef, useMemo } from 'react';
import { Button, Space, message } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { formatCurrency, getDefaultCurrencyCode } from '@/lib/currencyFormatting';

// Optional: reuse if the util exists
// import { numberToWords } from '@/features/expenses/sti-expense/utils/numberToWords';

export interface SalesVoucherPrintProps {
  voucher: {
    id: number;
    voucher_number?: string;
    voucher_type?: string;
    date: string;
    description?: string;
    narration?: string;
    reference_type?: string;
    reference_number?: string;
    reference_id?: number | string;
    source?: string;
    is_posted?: boolean;
    status?: string;
    amount?: number;
    currency?: string;
    party_name?: string;
    party_code?: string;
    lines: Array<{
      id?: number;
      account_id?: number;
      account_code?: string | null;
      account_name?: string | null;
      debit: number;
      credit: number;
      description?: string;
      line_narration?: string;
    }>;
  };
  onClose?: () => void;
}

const SalesVoucherPrint: React.FC<SalesVoucherPrintProps> = ({
  voucher,
  onClose,
}) => {
  const printRef = useRef<HTMLDivElement>(null);

  const currency = voucher.currency || getDefaultCurrencyCode();

  const totals = useMemo(() => {
    const lines = voucher.lines || [];
    return {
      debit: lines.reduce((s, l) => s + Number(l.debit || 0), 0),
      credit: lines.reduce((s, l) => s + Number(l.credit || 0), 0),
    };
  }, [voucher.lines]);

  const amount = voucher.amount ?? Math.max(totals.debit, totals.credit);

  const amountInWords = `${formatCurrency(amount, { currencyCode: currency })} ONLY`;

  const getVoucherTitle = () => {
    const type = (voucher.voucher_type || '').toUpperCase();
    if (type.includes('SALES')) return 'Sales Voucher';
    if (type.includes('PURCHASE')) return 'Purchase Voucher';
    if (type.includes('RECEIPT') || type.includes('BANK_RECEIPT') || type.includes('CASH_RECEIPT'))
      return 'Receipt Voucher';
    if (type.includes('PAYMENT') || type.includes('BANK_PAYMENT') || type.includes('CASH_PAYMENT'))
      return 'Payment Voucher';
    if (type.includes('CONTRA')) return 'Contra Voucher';
    if (type.includes('JOURNAL')) return 'Journal Voucher';
    if (type.includes('REVERSAL')) return 'Reversal Voucher';
    return voucher.voucher_type || 'Voucher';
  };

  const handlePrint = () => {
    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) {
      message.error('Please allow pop-ups to print');
      return;
    }

    const voucherNo = voucher.voucher_number || `#${voucher.id}`;
    const title = getVoucherTitle();
    const dateStr = dayjs(voucher.date).format('DD MMM YYYY');
    const narration = voucher.description || voucher.narration || '—';

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${title} - ${voucherNo}</title>
        <style>
          @page { size: A4; margin: 14mm; }
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { font-family: "Segoe UI Variable", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, Arial, sans-serif; font-size: 12px; color: #111; }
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
              <div class="meta-value">${(voucher.reference_type || voucher.source || '—').replace(/_/g, ' ')}</div>
            </div>
            <div class="meta-cell">
              <div class="meta-label">Reference</div>
              <div class="meta-value">${voucher.reference_number || voucher.reference_id || '—'}</div>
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
                <th style="width:110px" class="text-right">Debit</th>
                <th style="width:110px" class="text-right">Credit</th>
              </tr>
            </thead>
            <tbody>
              ${(voucher.lines || [])
                .map((line) => {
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
                          ? formatCurrency(line.debit, { currencyCode: currency })
                          : '—'
                      }</td>
                      <td class="text-right">${
                        !isDr
                          ? formatCurrency(line.credit, { currencyCode: currency })
                          : '—'
                      }</td>
                    </tr>`;
                })
                .join('')}
              <tr class="totals">
                <td colspan="2" class="text-right">Total</td>
                <td class="text-right">${formatCurrency(totals.debit, { currencyCode: currency })}</td>
                <td class="text-right">${formatCurrency(totals.credit, { currencyCode: currency })}</td>
              </tr>
            </tbody>
          </table>

          <div class="amount-words">
            <strong>Amount in Words:</strong>
            ${amountInWords}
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

  const voucherNo = voucher.voucher_number || `SV-${String(voucher.id).padStart(6, '0')}`;
  const partyName = voucher.party_name || '—';
  const narration = voucher.narration || voucher.description || '';

  return (
    <div>
      {/* Toolbar */}
      <div className="mb-4 flex justify-end gap-2">
        <Space>
          <Button icon={<PrinterOutlined />} type="primary" onClick={handlePrint}>
            Print / PDF
          </Button>
          {onClose && <Button onClick={onClose}>Close</Button>}
        </Space>
      </div>

      {/* On-screen preview (optional – same clean layout) */}
      <div
        ref={printRef}
        style={{
          border: '1px solid #ddd',
          borderRadius: 6,
          padding: 16,
          background: '#fff',
          maxWidth: 800,
          margin: '0 auto',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#0b3d91', letterSpacing: 1 }}>
            ALCHEM INDUSTRIES
          </div>
          <div style={{ fontSize: 12, color: '#555' }}>An ISO 9001:2015 Certified Company</div>
        </div>

        <div style={{ textAlign: 'center', fontSize: 11, color: '#555', marginBottom: 12, paddingBottom: 8, borderBottom: '1px solid #eee' }}>
          13, Rue de la Victoire • B.P. 2491 Bujumbura, Burundi • Tel: 22 22 24 22 / 22 24 98 84 • NIF: 400000221
        </div>

        <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 15, letterSpacing: 1, marginBottom: 16, textTransform: 'uppercase' }}>
          {getVoucherTitle()}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12, fontSize: 13 }}>
          <div><span style={{ color: '#888', fontSize: 11 }}>Voucher No</span><br /><strong>{voucherNo}</strong></div>
          <div><span style={{ color: '#888', fontSize: 11 }}>Date</span><br /><strong>{dayjs(voucher.date).format('DD MMM YYYY')}</strong></div>
          <div><span style={{ color: '#888', fontSize: 11 }}>Source</span><br /><strong>{(voucher.reference_type || voucher.source || '—').replace(/_/g, ' ')}</strong></div>
          <div><span style={{ color: '#888', fontSize: 11 }}>Reference</span><br /><strong>{voucher.reference_number || voucher.reference_id || '—'}</strong></div>
        </div>

        <div style={{ marginBottom: 12, fontSize: 13 }}>
          <span style={{ color: '#888', fontSize: 11 }}>Narration</span><br />
          {narration || '—'}
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, marginBottom: 12 }}>
          <thead>
            <tr style={{ background: '#f5f5f5' }}>
              <th style={{ padding: 8, textAlign: 'left', width: 50 }}>Dr/Cr</th>
              <th style={{ padding: 8, textAlign: 'left' }}>Particulars</th>
              <th style={{ padding: 8, textAlign: 'right', width: 120 }}>Debit</th>
              <th style={{ padding: 8, textAlign: 'right', width: 120 }}>Credit</th>
            </tr>
          </thead>
          <tbody>
            {voucher.lines.map((line, idx) => {
              const isDr = Number(line.debit) > 0;
              return (
                <tr key={line.id ?? idx} style={{ borderBottom: '1px solid #eee' }}>
                  <td style={{ padding: 8, color: isDr ? '#0a7a3e' : '#b91c1c', fontWeight: 600 }}>
                    {isDr ? 'Dr' : 'Cr'}
                  </td>
                  <td style={{ padding: 8 }}>
                    {line.account_name || '—'}
                    {line.account_code && (
                      <span style={{ color: '#888', fontSize: 11 }}> ({line.account_code})</span>
                    )}
                  </td>
                  <td style={{ padding: 8, textAlign: 'right' }}>
                    {isDr ? formatCurrency(line.debit, { currencyCode: currency }) : '—'}
                  </td>
                  <td style={{ padding: 8, textAlign: 'right' }}>
                    {!isDr ? formatCurrency(line.credit, { currencyCode: currency }) : '—'}
                  </td>
                </tr>
              );
            })}
            <tr style={{ fontWeight: 700, background: '#fafafa' }}>
              <td colSpan={2} style={{ padding: 8, textAlign: 'right' }}>Total</td>
              <td style={{ padding: 8, textAlign: 'right' }}>
                {formatCurrency(totals.debit, { currencyCode: currency })}
              </td>
              <td style={{ padding: 8, textAlign: 'right' }}>
                {formatCurrency(totals.credit, { currencyCode: currency })}
              </td>
            </tr>
          </tbody>
        </table>

        <div style={{ marginBottom: 16, fontSize: 13 }}>
          <strong>Amount in Words:</strong> {amountInWords}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, textAlign: 'center', fontSize: 11, color: '#555' }}>
          <div>
            <div style={{ marginBottom: 28 }}>PREPARED BY</div>
            <div style={{ borderTop: '1px solid #333', paddingTop: 4 }}>&nbsp;</div>
          </div>
          <div>
            <div style={{ marginBottom: 28 }}>VERIFIED BY</div>
            <div style={{ borderTop: '1px solid #333', paddingTop: 4 }}>&nbsp;</div>
          </div>
          <div>
            <div style={{ marginBottom: 28 }}>APPROVED BY</div>
            <div style={{ borderTop: '1px solid #333', paddingTop: 4 }}>&nbsp;</div>
          </div>
          <div>
            <div style={{ marginBottom: 28 }}>RECEIVER'S SIGNATURE</div>
            <div style={{ borderTop: '1px solid #333', paddingTop: 4 }}>&nbsp;</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SalesVoucherPrint;