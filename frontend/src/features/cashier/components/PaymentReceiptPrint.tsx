import type { FC } from 'react';
import { Button, Descriptions, message, Modal, Space, Tag, Typography } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import type { SIExpense } from '../types/cashier.types';

const { Text } = Typography;

interface Props {
  open: boolean;
  expense: SIExpense | null;
  onClose: () => void;
}

function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return value.replace(/[&<>"']/g, (character) => entities[character]);
}

function printReceipt(expense: SIExpense): void {
  const printWindow = window.open('', '_blank', 'width=800,height=700');
  if (!printWindow) {
    message.error('Allow pop-ups to print the receipt.');
    return;
  }

  const amount = Number(expense.expenseAmount ?? 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const rows = [
    ['Receipt No.', expense.receiptNo || '—'],
    ['Expense No.', expense.expenseNo || '—'],
    ['Date', expense.paymentDate || expense.createdDate || '—'],
    ['Sales Invoice', expense.salesInvoice || '—'],
    ['Expense Type', expense.expenseType || '—'],
    ['Client', expense.client || '—'],
    ['Contact Person', expense.contactPerson || '—'],
    ['Amount', amount],
    ['Cashier', expense.cashierName || '—'],
    ['Remarks', expense.remarks || '—'],
  ];
  const details = rows
    .map(
      ([label, value]) =>
        `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`,
    )
    .join('');

  printWindow.document.write(`<!doctype html>
    <html>
      <head>
        <meta charset="utf-8">
        <title>Payment Receipt</title>
        <style>
          body { font: 14px Arial, sans-serif; color: #222; margin: 40px; }
          h1 { font-size: 20px; margin-bottom: 24px; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border: 1px solid #ddd; padding: 10px; text-align: left; }
          th { background: #f5f5f5; width: 32%; }
        </style>
      </head>
      <body>
        <h1>Payment Receipt</h1>
        <table><tbody>${details}</tbody></table>
      </body>
    </html>`);
  printWindow.document.close();
  printWindow.onafterprint = () => printWindow.close();
  printWindow.focus();
  printWindow.print();
}

const PaymentReceiptPrint: FC<Props> = ({ open, expense, onClose }) => (
  <Modal
    title="Payment Receipt"
    open={open}
    onCancel={onClose}
    destroyOnHidden
    footer={
      <Space>
        <Button onClick={onClose}>Close</Button>
        <Button
          type="primary"
          icon={<PrinterOutlined />}
          disabled={!expense}
          onClick={() => expense && printReceipt(expense)}
        >
          Print
        </Button>
      </Space>
    }
  >
    {expense ? (
      <Descriptions bordered size="small" column={1}>
        <Descriptions.Item label="Receipt No.">
          {expense.receiptNo || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Expense No.">
          {expense.expenseNo || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Date">
          {expense.paymentDate || expense.createdDate || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Sales Invoice">
          {expense.salesInvoice || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Expense Type">
          {expense.expenseType || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Client">{expense.client || '—'}</Descriptions.Item>
        <Descriptions.Item label="Contact Person">
          {expense.contactPerson || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Amount">
          <Text strong>
            {Number(expense.expenseAmount ?? 0).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </Text>
        </Descriptions.Item>
        <Descriptions.Item label="Status">
          <Tag color={expense.status === 'Paid' ? 'green' : 'orange'}>
            {expense.status}
          </Tag>
        </Descriptions.Item>
        <Descriptions.Item label="Cashier">
          {expense.cashierName || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Remarks">{expense.remarks || '—'}</Descriptions.Item>
      </Descriptions>
    ) : null}
  </Modal>
);

export default PaymentReceiptPrint;
