// Printable A4 Employee Expense Payment Voucher (Cash / Bank), same layout as the ALCHEM paper form.
import React, { useRef } from 'react';
import { Modal, Button, message } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import { openPdfPrintPreview } from '@/lib/pdfPrintPreview';
import { formatCurrency } from '@/lib/currencyFormatting';
import type { EmployeePaymentVoucher } from '../types/employeeExpense.types';

const amountFmt = (v?: number, currencyCode?: string | null) =>
  formatCurrency(v, { currencyCode, minimumFractionDigits: 0 });

function numberToWords(n: number, cur: string): string {
  if (!n) return `ZERO ${cur} ONLY`;
  const ones = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN',
    'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'];
  const tens = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];
  const w = (x: number): string => {
    if (x < 20) return ones[x];
    if (x < 100) return tens[Math.floor(x / 10)] + (x % 10 ? ' ' + ones[x % 10] : '');
    if (x < 1000) return ones[Math.floor(x / 100)] + ' HUNDRED' + (x % 100 ? ' ' + w(x % 100) : '');
    if (x < 1_000_000) return w(Math.floor(x / 1000)) + ' THOUSAND' + (x % 1000 ? ' ' + w(x % 1000) : '');
    return w(Math.floor(x / 1_000_000)) + ' MILLION' + (x % 1_000_000 ? ' ' + w(x % 1_000_000) : '');
  };
  return `${w(Math.floor(n))} ${cur} ONLY`;
}

const MODE_LABEL: Record<string, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank Transfer',
  CHEQUE: 'Cheque',
};

interface Props {
  open: boolean;
  voucher: EmployeePaymentVoucher | null;
  onClose: () => void;
}

const EmployeePaymentVoucherPrint: React.FC<Props> = ({ open, voucher, onClose }) => {
  const printAreaRef = useRef<HTMLDivElement>(null);

  if (!voucher) return null;

  const isCash = (voucher.paymentMode || '').toUpperCase() === 'CASH';
  const isCheque = (voucher.paymentMode || '').toUpperCase() === 'CHEQUE';
  const title = isCash ? 'CASH PAYMENT VOUCHER' : 'BANK PAYMENT VOUCHER';
  const kindLabel = voucher.kind === 'advance' ? 'Employee Advance' : 'Expense Claim';
  const date = voucher.paymentDate ? dayjs(voucher.paymentDate).format('DD/MM/YYYY') : dayjs(todayYmd()).format('DD/MM/YYYY');
  const cur = voucher.currency;
  const voucherNo = voucher.voucherNumber || `EMP-PAY-${voucher.paymentId}`;

  const labelStyle: React.CSSProperties = { fontWeight: 600, fontSize: 12, minWidth: 190, display: 'inline-block' };
  const rowStyle: React.CSSProperties = {
    borderBottom: '1px solid #333', padding: '8px 4px', display: 'flex', alignItems: 'baseline', fontSize: 13, minHeight: 36,
  };
  const sig = (label: string, name?: string | null, width = '22%') => (
    <div style={{ textAlign: 'center', width }}>
      <div style={{ borderTop: '1px solid #333', paddingTop: 4, marginTop: 48, fontSize: 11 }}>{label}</div>
      {name ? <div style={{ fontSize: 11, marginTop: 2 }}>{name}</div> : null}
    </div>
  );

  const handlePrint = async () => {
    try {
      await openPdfPrintPreview(async () => {
        const printArea = printAreaRef.current;
        if (!printArea) {
          throw new Error('Voucher print area is not available');
        }

        const canvas = await html2canvas(printArea, {
          scale: 2,
          backgroundColor: '#ffffff',
        });
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const margin = 6;
        const scale = Math.min(
          (pageWidth - margin * 2) / canvas.width,
          (pageHeight - margin * 2) / canvas.height,
        );
        const imageWidth = canvas.width * scale;
        const imageHeight = canvas.height * scale;

        pdf.addImage(
          canvas.toDataURL('image/png'),
          'PNG',
          (pageWidth - imageWidth) / 2,
          margin,
          imageWidth,
          imageHeight,
        );
        return pdf.output('blob');
      });
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Failed to prepare payment voucher');
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={820}
      destroyOnHidden
      styles={{ body: { padding: 0 } }}
      footer={[
        <Button key="close" onClick={onClose}>Close</Button>,
        <Button key="print" type="primary" icon={<PrinterOutlined />} onClick={handlePrint}>
          Print
        </Button>,
      ]}
    >
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #emp-voucher-print-area, #emp-voucher-print-area * { visibility: visible; }
          #emp-voucher-print-area { position: absolute; top: 0; left: 0; width: 210mm; padding: 10mm 12mm; background: #fff; }
          @page { size: A4; margin: 8mm; }
        }
      `}</style>

      <div
        ref={printAreaRef}
        id="emp-voucher-print-area"
        style={{
          padding: 28,
          background: '#fff',
          fontFamily:
            '"Segoe UI Variable", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, Arial, sans-serif',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 6 }}>
          <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: 1 }}>{title}</div>
        </div>

        <div style={{ border: '1.5px solid #222', padding: '10px 14px 12px' }}>
          {/* Company header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 52, height: 52, borderRadius: '50%', border: '2px solid #1677ff', display: 'flex',
                alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 11, color: '#1677ff',
              }}>
                ALCHEM
              </div>
              <div>
                <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: 0.5 }}>ALCHEM</div>
                <div style={{ fontSize: 10, color: '#555' }}>An ISO 9001 2015 Certified Company</div>
              </div>
            </div>
            <div style={{ textAlign: 'right', fontSize: 10, lineHeight: 1.45, maxWidth: 260 }}>
              <div>• Produits pharmaceutiques à usage humain</div>
              <div>• Produits pharmaceutiques à usage vétérinaire</div>
              <div>• Equipements médicaux et diagnostiques</div>
              <div>• Produits pour l&apos;agriculture</div>
              <div>• Produits chimiques et produits de piscine</div>
            </div>
          </div>
          <div style={{ fontSize: 9, color: '#555', marginBottom: 10, borderBottom: '1px solid #ccc', paddingBottom: 6 }}>
            13, Rue de la Victoire • B.P. 2491 Bujumbura Burundi • Tel: 22 22 26 22 / 22 24 98 84 • Mob: 75 741 915 • Fax: 22 22 29 55
          </div>

          {/* Voucher no + date */}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 13 }}>
            <div><span style={{ ...labelStyle, minWidth: 110 }}>VOUCHER NO:</span><strong>{voucherNo}</strong></div>
            <div><span style={{ ...labelStyle, minWidth: 60 }}>DATE:</span><strong>{date}</strong></div>
          </div>

          {/* Form rows */}
          <div style={rowStyle}>
            <span style={labelStyle}>NATURE / EXPENSE:</span>
            <span>{voucher.expenseName || voucher.purpose || kindLabel}</span>
          </div>
          <div style={rowStyle}>
            <span style={labelStyle}>MONTANT / AMOUNT:</span>
            <strong style={{ fontSize: 15 }}>{amountFmt(voucher.amount, cur)}</strong>
          </div>
          <div style={rowStyle}>
            <span style={labelStyle}>NOUS DISONS / IN WORDS:</span>
            <span style={{ fontWeight: 600 }}>{numberToWords(Number(voucher.amount || 0), cur)}</span>
          </div>
          <div style={rowStyle}>
            <span style={labelStyle}>BENEFICIAIRE / TO PAY:</span>
            <span>
              <strong>{voucher.employeeName || '—'}</strong>
              {voucher.employeeId != null ? ` (#${voucher.employeeId})` : ''}
            </span>
          </div>
          <div style={rowStyle}>
            <span style={labelStyle}>AGAINST / REFERENCE:</span>
            <span>{kindLabel} – {voucher.refNo || `#${voucher.recordId}`}</span>
          </div>
          <div style={rowStyle}>
            <span style={labelStyle}>MODE OF PAYMENT:</span>
            <span>{MODE_LABEL[(voucher.paymentMode || '').toUpperCase()] || voucher.paymentMode || '—'}</span>
          </div>
          {!isCash && (
            <div style={rowStyle}>
              <span style={labelStyle}>{isCheque ? 'CHEQUE NO:' : 'TXN / REFERENCE:'}</span>
              <span>{voucher.referenceNo || '—'}</span>
            </div>
          )}
          <div style={{ ...rowStyle, borderBottom: 'none' }}>
            <span style={labelStyle}>MOTIF / NARRATION:</span>
            <span>{voucher.narration || '—'}</span>
          </div>

          {/* Accounting entry */}
          {voucher.lines.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10, fontSize: 11 }}>
              <thead>
                <tr style={{ background: '#f5f5f5' }}>
                  <th style={{ border: '1px solid #333', padding: '3px 6px', textAlign: 'left', width: 90 }}>Code</th>
                  <th style={{ border: '1px solid #333', padding: '3px 6px', textAlign: 'left' }}>Account</th>
                  <th style={{ border: '1px solid #333', padding: '3px 6px', textAlign: 'right', width: 110 }}>Debit</th>
                  <th style={{ border: '1px solid #333', padding: '3px 6px', textAlign: 'right', width: 110 }}>Credit</th>
                </tr>
              </thead>
              <tbody>
                {voucher.lines.map((l, i) => (
                  <tr key={i}>
                    <td style={{ border: '1px solid #333', padding: '3px 6px' }}>{l.code || ''}</td>
                    <td style={{ border: '1px solid #333', padding: '3px 6px' }}>{l.name || ''}</td>
                    <td style={{ border: '1px solid #333', padding: '3px 6px', textAlign: 'right' }}>
                      {l.debit ? amountFmt(l.debit, cur) : ''}
                    </td>
                    <td style={{ border: '1px solid #333', padding: '3px 6px', textAlign: 'right' }}>
                      {l.credit ? amountFmt(l.credit, cur) : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Signatures */}
        <div style={{
          border: '1.5px solid #222', borderTop: 'none', padding: '16px 14px 20px', display: 'flex',
          justifyContent: 'space-between', alignItems: 'flex-end', minHeight: 110,
        }}>
          {sig('PREPARED BY')}
          {sig('VERIFIED BY')}
          {sig('APPROVED BY')}
          {sig("RECEIVER'S SIGNATURE", voucher.employeeName, '28%')}
        </div>

        {/* Footer */}
        <div style={{ marginTop: 10, fontSize: 9, color: '#555', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div>BCB A/C N°: 131120-00100062846-02</div>
            <div>IBB A/C N°: 701-0099301-93</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div>BANCOBU A/C N°: 301-00196020101-45</div>
            <div>BSF A/C N°: 800/001/50/25074/1/92</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div>info@alchemburundi.com</div>
            <div>www.alchemburundi.com</div>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default EmployeePaymentVoucherPrint;