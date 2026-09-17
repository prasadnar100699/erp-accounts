// src/features/cashier/components/CashPaymentVoucherPrint.tsx
//
// Printable A4 Cash Payment Voucher that mirrors the official ALCHEM paper form.
// Uses the same window.print() scoped approach as PaymentReceiptPrint.

import React from 'react';
import { Modal, Button, Typography } from 'antd';
import { PrinterOutlined, DownloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { CashPaymentVoucher } from '../types/cashPayroll.types';

const { Text } = Typography;

const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const currency = (v?: number) =>
  (v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

/** Simple number-to-words (English) for BIF amounts */
function numberToWords(n: number): string {
  if (!n || n === 0) return 'ZERO';
  const ones = [
    '', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE',
    'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN',
    'SEVENTEEN', 'EIGHTEEN', 'NINETEEN',
  ];
  const tens = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];

  const toWords = (num: number): string => {
    if (num < 20) return ones[num];
    if (num < 100) return tens[Math.floor(num / 10)] + (num % 10 ? ' ' + ones[num % 10] : '');
    if (num < 1000) return ones[Math.floor(num / 100)] + ' HUNDRED' + (num % 100 ? ' ' + toWords(num % 100) : '');
    if (num < 1000000) {
      return toWords(Math.floor(num / 1000)) + ' THOUSAND' + (num % 1000 ? ' ' + toWords(num % 1000) : '');
    }
    return toWords(Math.floor(num / 1000000)) + ' MILLION' + (num % 1000000 ? ' ' + toWords(num % 1000000) : '');
  };

  return toWords(Math.floor(n)) + ' BIF ONLY';
}

interface CashPaymentVoucherPrintProps {
  open: boolean;
  voucher: CashPaymentVoucher | null;
  onClose: () => void;
}

const CashPaymentVoucherPrint: React.FC<CashPaymentVoucherPrintProps> = ({
  open,
  voucher,
  onClose,
}) => {
  if (!voucher) return null;

  const handlePrint = () => window.print();

  const period = voucher.salaryMonth
    ? `${MONTH_NAMES[voucher.salaryMonth]} ${voucher.salaryYear}`
    : '—';

  const voucherNo = voucher.voucherNumber || String(voucher.journalEntryId || '—');
  const paymentDate = voucher.paymentDate
    ? dayjs(voucher.paymentDate).format('DD/MM/YYYY')
    : dayjs().format('DD/MM/YYYY');
  const amountWords = numberToWords(Number(voucher.amount || 0));

  const labelStyle: React.CSSProperties = {
    fontWeight: 600,
    fontSize: 12,
    minWidth: 140,
    display: 'inline-block',
  };

  const rowStyle: React.CSSProperties = {
    borderBottom: '1px solid #333',
    padding: '8px 4px',
    display: 'flex',
    alignItems: 'baseline',
    fontSize: 13,
    minHeight: 36,
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={820}
      footer={[
        <Button key="close" onClick={onClose}>
          Close
        </Button>,
        <Button key="download" icon={<DownloadOutlined />} onClick={handlePrint}>
          Download PDF
        </Button>,
        <Button key="print" type="primary" icon={<PrinterOutlined />} onClick={handlePrint}>
          Print
        </Button>,
      ]}
      styles={{ body: { padding: 0 } }}
    >
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #cash-voucher-print-area, #cash-voucher-print-area * { visibility: visible; }
          #cash-voucher-print-area {
            position: absolute;
            top: 0;
            left: 0;
            width: 210mm;
            padding: 10mm 12mm;
            background: #fff;
          }
          @page { size: A4; margin: 8mm; }
        }
      `}</style>

      <div id="cash-voucher-print-area" style={{ padding: 28, background: '#fff', fontFamily: 'Arial, sans-serif' }}>
        {/* ========== HEADER ========== */}
        <div style={{ textAlign: 'center', marginBottom: 6 }}>
          <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase' }}>
            CASH PAYMENT VOUCHER
          </div>
        </div>

        <div
          style={{
            border: '1.5px solid #222',
            padding: '10px 14px 12px',
            marginBottom: 0,
          }}
        >
          {/* Company header row */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {/* Simple logo placeholder – replace with real logo if available */}
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: '50%',
                  border: '2px solid #1677ff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: 11,
                  color: '#1677ff',
                  lineHeight: 1.1,
                  textAlign: 'center',
                }}
              >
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

          {/* Voucher No + Date */}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 13 }}>
            <div>
              <span style={labelStyle}>VOUCHER NO:</span>
              <strong style={{ marginLeft: 8 }}>{voucherNo}</strong>
            </div>
            <div>
              <span style={labelStyle}>DATE:</span>
              <strong style={{ marginLeft: 8 }}>{paymentDate}</strong>
            </div>
          </div>

          {/* Form rows matching paper */}
          <div style={rowStyle}>
            <span style={labelStyle}>NATURE DE LA EXPENSE / LEDGER:</span>
            <span style={{ marginLeft: 8 }}>Salary Payment – Cash</span>
          </div>

          <div style={rowStyle}>
            <span style={labelStyle}>MONTANT / AMOUNT:</span>
            <strong style={{ marginLeft: 8, fontSize: 15 }}>BIF {currency(voucher.amount)}</strong>
          </div>

          <div style={rowStyle}>
            <span style={labelStyle}>NOUS DISONS / IN WORDS:</span>
            <span style={{ marginLeft: 8, fontWeight: 600 }}>{amountWords}</span>
          </div>

          <div style={rowStyle}>
            <span style={labelStyle}>BENEFICIAIRE / TO PAY:</span>
            <span style={{ marginLeft: 8 }}>
              <strong>{voucher.employeeName || '—'}</strong>
              {voucher.employeeCode ? ` (${voucher.employeeCode})` : ''}
            </span>
          </div>

          <div style={rowStyle}>
            <span style={labelStyle}>MOTIF / NARRATION:</span>
            <span style={{ marginLeft: 8 }}>
              Being cash paid towards salary for the period of {period}
            </span>
          </div>

          <div style={rowStyle}>
            <span style={labelStyle}>NATURE DE LA DEPENSE:</span>
            <span style={{ marginLeft: 8 }}>Staff Salary – Cash Disbursement</span>
          </div>

          <div style={{ ...rowStyle, borderBottom: 'none' }}>
            <span style={labelStyle}>DATE OF PAYMENT:</span>
            <span style={{ marginLeft: 8 }}>{paymentDate}</span>
          </div>
        </div>

        {/* Signature section */}
        <div
          style={{
            border: '1.5px solid #222',
            borderTop: 'none',
            padding: '16px 14px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            minHeight: 110,
          }}
        >
          <div style={{ textAlign: 'center', width: '22%' }}>
            <div style={{ borderTop: '1px solid #333', paddingTop: 4, marginTop: 48, fontSize: 11 }}>
              PREPARED BY
            </div>
            <div style={{ fontSize: 11, marginTop: 2 }}>{voucher.cashierName || '—'}</div>
          </div>

          <div style={{ textAlign: 'center', width: '22%' }}>
            <div style={{ borderTop: '1px solid #333', paddingTop: 4, marginTop: 48, fontSize: 11 }}>
              VERIFIED BY
            </div>
          </div>

          <div style={{ textAlign: 'center', width: '22%' }}>
            <div style={{ borderTop: '1px solid #333', paddingTop: 4, marginTop: 48, fontSize: 11 }}>
              APPROVED BY
            </div>
          </div>

          <div style={{ textAlign: 'center', width: '28%' }}>
            <div style={{ borderTop: '1px solid #333', paddingTop: 4, marginTop: 48, fontSize: 11 }}>
              RECEIVER&apos;S SIGNATURE
            </div>
            <div style={{ fontSize: 11, marginTop: 2 }}>{voucher.employeeName || '—'}</div>
          </div>
        </div>

        {/* Footer bank details */}
        <div
          style={{
            marginTop: 10,
            fontSize: 9,
            color: '#555',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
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

export default CashPaymentVoucherPrint;