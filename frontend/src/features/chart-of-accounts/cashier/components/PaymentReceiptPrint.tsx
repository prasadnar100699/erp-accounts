// src/features/cashier/components/PaymentReceiptPrint.tsx
//
// Printable A4 payment confirmation. Rendered inside an Ant Design Modal;
// the "Print" button calls window.print() scoped to #receipt-print-area via
// the injected @media print rule, so surrounding chrome (modal footer etc.)
// disappears from the printed / "Save as PDF" output. "Download PDF" reuses
// the same print flow -- the browser's print dialog offers "Save as PDF" as
// a destination, so no extra client-side PDF library is required.

import React from 'react';
import { Modal, Button, Space, Typography, Divider, Row, Col } from 'antd';
import { PrinterOutlined, DownloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { SIExpense } from '../types/cashier.types';

const { Title, Text } = Typography;

const currency = (v: number) =>
  v.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface PaymentReceiptPrintProps {
  open: boolean;
  expense: SIExpense | null;
  onClose: () => void;
}

const PaymentReceiptPrint: React.FC<PaymentReceiptPrintProps> = ({ open, expense, onClose }) => {
  if (!expense) return null;

  const handlePrint = () => window.print();

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={780}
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
          #receipt-print-area, #receipt-print-area * { visibility: visible; }
          #receipt-print-area {
            position: absolute;
            top: 0;
            left: 0;
            width: 210mm;
            padding: 16mm;
          }
        }
      `}</style>

      <div id="receipt-print-area" style={{ padding: 32, background: '#fff' }}>
        {/* Header */}
        <Row justify="space-between" align="middle" style={{ marginBottom: 24 }}>
          <Col>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 8,
                background: '#1677ff',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: 18,
              }}
            >
              CO
            </div>
          </Col>
          <Col style={{ textAlign: 'right' }}>
            <Title level={4} style={{ margin: 0 }}>
              Payment Confirmation
            </Title>
            <Text type="secondary">Receipt No: {expense.receiptNo || '—'}</Text>
          </Col>
        </Row>

        <Divider style={{ margin: '12px 0 24px' }} />

        {/* Details */}
        <Row gutter={[16, 12]}>
          <Col span={12}>
            <Text type="secondary">Expense Number</Text>
            <div><Text strong>{expense.expenseNo}</Text></div>
          </Col>
          <Col span={12}>
            <Text type="secondary">Sales Invoice</Text>
            <div><Text strong>{expense.salesInvoice}</Text></div>
          </Col>
          <Col span={12}>
            <Text type="secondary">Client</Text>
            <div><Text strong>{expense.client}</Text></div>
          </Col>
          <Col span={12}>
            <Text type="secondary">Contact Person</Text>
            <div><Text strong>{expense.contactPerson}</Text></div>
          </Col>
          <Col span={12}>
            <Text type="secondary">Expense Amount</Text>
            <div><Text strong>AED {currency(expense.expenseAmount)}</Text></div>
          </Col>
          <Col span={12}>
            <Text type="secondary">Payment Date</Text>
            <div>
              <Text strong>
                {expense.paymentDate ? dayjs(expense.paymentDate).format('DD-MMM-YYYY') : '—'}
              </Text>
            </div>
          </Col>
          <Col span={12}>
            <Text type="secondary">Cashier Name</Text>
            <div><Text strong>{expense.cashierName || '—'}</Text></div>
          </Col>
          <Col span={24}>
            <Text type="secondary">Remarks</Text>
            <div><Text>{expense.remarks || '—'}</Text></div>
          </Col>
        </Row>

        <Divider style={{ margin: '32px 0 24px' }} />

        {/* Signature / seal area */}
        <Row gutter={16} style={{ marginTop: 48 }}>
          <Col span={12}>
            <div style={{ borderTop: '1px solid #d9d9d9', paddingTop: 8, width: 200 }}>
              <Text type="secondary">Cashier Signature</Text>
            </div>
          </Col>
          <Col span={12} style={{ textAlign: 'right' }}>
            <div
              style={{
                display: 'inline-block',
                border: '1px dashed #d9d9d9',
                borderRadius: '50%',
                width: 96,
                height: 96,
                textAlign: 'center',
                lineHeight: '96px',
                color: '#bfbfbf',
                fontSize: 11,
              }}
            >
              Company Seal
            </div>
          </Col>
        </Row>
      </div>
    </Modal>
  );
};

export default PaymentReceiptPrint;
