// src/features/expenses/sti-expense/components/AccountingVoucherPrint.tsx
//
// Prints a Cash Payment Voucher for a single booking (one row of a
// Booking History / audit entry) — an expense can have several partial
// bookings, each gets its own voucher_number and its own print.
// Ledger name and received-by come from the backend (real COA account
// debited on the journal, and the name captured at Book Expense time) —
// no longer inferred client-side from expenseType/paidByName.

import React from 'react';
import { Modal, Button, Space } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { amountInWords } from '../utils/numberToWords';
import type { AccountingVoucherPrintData } from '../types/expenseJournal.types';
import { formatCurrency, getDefaultCurrencyCode } from '@/lib/currencyFormatting';

interface AccountingVoucherPrintProps {
  open: boolean;
  voucher: AccountingVoucherPrintData | null;
  onClose: () => void;
}

const VoucherRow: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div style={{ display: 'flex', borderBottom: '1px solid #000', fontSize: 13 }}>
    <div style={{ width: 230, padding: '8px 12px', fontWeight: 600, borderRight: '1px solid #000' }}>
      {label}
    </div>
    <div style={{ flex: 1, padding: '8px 12px' }}>{value}</div>
  </div>
);

const AccountingVoucherPrint: React.FC<AccountingVoucherPrintProps> = ({ open, voucher, onClose }) => {
  if (!voucher) return null;
  const currency = voucher.currency || getDefaultCurrencyCode();

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={820}
      title={<span className="no-print">Cash Payment Voucher — {voucher.voucherNo}</span>}
      footer={
        <Space className="no-print">
          <Button onClick={onClose}>Close</Button>
          <Button type="primary" icon={<PrinterOutlined />} onClick={() => window.print()}>
            Print
          </Button>
        </Space>
      }
    >
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #voucher-print-area, #voucher-print-area * { visibility: visible; }
          #voucher-print-area { position: absolute; top: 0; left: 0; width: 100%; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div
        id="voucher-print-area"
        style={{
          border: '2px solid #000',
          fontFamily:
            '"Segoe UI Variable", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, Arial, sans-serif',
        }}
      >
        <div style={{ textAlign: 'center', padding: '8px 0', borderBottom: '2px solid #000' }}>
          <strong style={{ fontSize: 18, letterSpacing: 1 }}>CASH PAYMENT VOUCHER</strong>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '8px 16px',
            borderBottom: '2px solid #000',
          }}
        >
          {/* Swap for the real letterhead/logo per entity (Alchem / Tej Group) once available */}
          <div style={{ fontSize: 22, fontWeight: 700 }}>ALCHEM</div>
          <div style={{ textAlign: 'right', fontSize: 11 }}>
            <div>Voucher No: <strong>{voucher.voucherNo}</strong></div>
            <div>Date: <strong>{dayjs(voucher.voucherDate).format('DD-MMM-YYYY')}</strong></div>
          </div>
        </div>

        <VoucherRow label="Nature De La Dépense (Ledger Name)" value={voucher.ledgerName || '—'} />
        <VoucherRow
          label="Montant (Amount)"
          value={formatCurrency(voucher.amount, { currencyCode: currency })}
        />
        <VoucherRow label="Nous Disons (In Words)" value={amountInWords(voucher.amount, currency)} />
        <VoucherRow label="Reçu Par (Received By)" value={voucher.receivedByName || '—'} />
        <VoucherRow label="Motif (Narration)" value={voucher.narration || '—'} />

        <div style={{ display: 'flex', borderTop: '1px solid #000' }}>
          {['Prepared By', 'Verified By', 'Approved By'].map((label, i) => (
            <div
              key={label}
              style={{ flex: 1, padding: '24px 12px 8px', textAlign: 'center', borderLeft: i > 0 ? '1px solid #000' : undefined }}
            >
              <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 11 }}>{label}</div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
};

export default AccountingVoucherPrint;