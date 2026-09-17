import React, { useRef } from 'react';
import { Button, Typography, Divider, Table } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import type { SalaryAccountingPreview } from '../types/payroll.types';

const { Title, Text } = Typography;

interface Props {
  data: SalaryAccountingPreview;
  voucherNumber?: string;
  journalEntryId?: number;
}

const SalaryVoucherPrint: React.FC<Props> = ({ data, voucherNumber, journalEntryId }) => {
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    if (!printRef.current) return;
    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) return;

    printWindow.document.write(`
      <html>
        <head>
          <title>Salary Voucher - ${data.salary.employee_name}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #000; }
            .header { text-align: center; margin-bottom: 24px; }
            .meta { display: flex; justify-content: space-between; margin-bottom: 16px; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th, td { border: 1px solid #333; padding: 8px 12px; text-align: left; }
            th { background: #f5f5f5; }
            .amount { text-align: right; }
            .totals { margin-top: 16px; font-weight: bold; display: flex; justify-content: space-between; }
            .footer { margin-top: 40px; display: flex; justify-content: space-between; }
            @media print { button { display: none; } }
          </style>
        </head>
        <body>
          ${printRef.current.innerHTML}
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => printWindow.print(), 300);
  };

  const columns = [
    {
      title: 'Particulars',
      dataIndex: 'account',
      key: 'account',
      render: (text: string, row: any) => (
        <span>
          <strong>{row.entry_type === 'DEBIT' ? 'Dr' : 'Cr'}</strong> {text}
          {row.description && (
            <div style={{ fontSize: 12, color: '#666' }}>{row.description}</div>
          )}
        </span>
      ),
    },
    {
      title: 'Debit',
      key: 'debit',
      width: 140,
      align: 'right' as const,
      render: (_: any, row: any) =>
        row.entry_type === 'DEBIT'
          ? Number(row.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })
          : '',
    },
    {
      title: 'Credit',
      key: 'credit',
      width: 140,
      align: 'right' as const,
      render: (_: any, row: any) =>
        row.entry_type === 'CREDIT'
          ? Number(row.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })
          : '',
    },
  ];

  return (
    <div>
      <div style={{ marginBottom: 12, textAlign: 'right' }}>
        <Button type="primary" icon={<PrinterOutlined />} onClick={handlePrint}>
          Print Voucher
        </Button>
      </div>

      <div ref={printRef}>
        <div className="header">
          <Title level={3} style={{ margin: 0 }}>
            SALARY VOUCHER
          </Title>
          <Text type="secondary">Payroll Journal</Text>
        </div>

        <div className="meta">
          <div>
            <div>
              <Text strong>Employee:</Text> {data.salary.employee_name}
            </div>
            <div>
              <Text strong>Code:</Text> {data.salary.employee_code}
            </div>
            <div>
              <Text strong>Period:</Text> {data.salary.month}/{data.salary.year}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div>
              <Text strong>Voucher No:</Text>{' '}
              {voucherNumber || journalEntryId || '—'}
            </div>
            <div>
              <Text strong>Status:</Text> {data.salary.posting_status}
            </div>
          </div>
        </div>

        <Divider />

        <Table
          dataSource={data.accountingPreview}
          columns={columns}
          pagination={false}
          size="small"
          rowKey={(_, i) => String(i)}
          bordered
        />

        <div className="totals" style={{ marginTop: 16 }}>
          <span>
            Total Debit:{' '}
            {data.totals.totalDebit.toLocaleString('en-IN', {
              minimumFractionDigits: 2,
            })}
          </span>
          <span>
            Total Credit:{' '}
            {data.totals.totalCredit.toLocaleString('en-IN', {
              minimumFractionDigits: 2,
            })}
          </span>
        </div>

        <div className="footer" style={{ marginTop: 48 }}>
          <div>
            <div style={{ borderTop: '1px solid #333', width: 160, paddingTop: 4 }}>
              Prepared By
            </div>
          </div>
          <div>
            <div style={{ borderTop: '1px solid #333', width: 160, paddingTop: 4 }}>
              Authorised Signatory
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SalaryVoucherPrint;