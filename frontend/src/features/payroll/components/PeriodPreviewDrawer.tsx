import React, { useState } from 'react';
import {
  Drawer, Typography, Tag, Spin, Empty, Tabs, Table, Row, Col,
  Statistic, Alert, Card,
} from 'antd';
import {
  CheckCircleFilled, WarningFilled, BankOutlined,
} from '@ant-design/icons';
import type { BankPaymentPreview, PeriodPreview } from '../types/payroll.types';

const { Text } = Typography;

interface Props {
  open: boolean;
  data: PeriodPreview | BankPaymentPreview | null;
  loading?: boolean;
  onClose: () => void;
  mode?: 'accrual' | 'bank';
}

const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const money = (v?: number) =>
  (v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Pull a named aggregate line out of the ledger summary for the stat cards.
const findLine = (summary: PeriodPreview['summary'], match: string) =>
  summary.find((l) => l.account.toLowerCase().includes(match.toLowerCase()))?.amount ?? 0;

const PeriodPreviewDrawer: React.FC<Props> = ({
  open,
  data,
  loading,
  onClose,
  mode = 'accrual',
}) => {
  const [tab, setTab] = useState('ledger');
  const isBankPreview = mode === 'bank';

  const salaryExpense = data ? findLine(data.summary, 'Salary Expense') : 0;
  const employerSsExpense = data ? findLine(data.summary, 'Employer Social Security Exp') : 0;
  const employeeSsPayable = data ? findLine(data.summary, 'Employee SS Payable') : 0;
  const employerSsPayable = data ? findLine(data.summary, 'Employer SS Payable') : 0;
  const taxPayable = data ? findLine(data.summary, 'IPR / TDS Payable') : 0;
  const pensionPayable = data ? findLine(data.summary, 'Pension Payable') : 0;
  const loanRecovery = data ? findLine(data.summary, 'Staff Loan Recovery') : 0;
  const otherRecovery = data ? findLine(data.summary, 'Other Recovery Clearing') : 0;
  const totalPayable = data
    ? ((data as PeriodPreview).totalPayable ?? findLine(data.summary, 'Salary Payable'))
    : 0;

  const employeeSum = data
    ? data.employees.reduce(
        (sum, employee) =>
          sum + (isBankPreview ? (employee as any).bank_amount : (employee as any).net_amount),
        0,
      )
    : 0;
  const displayedPayable = isBankPreview ? employeeSum : totalPayable;
  const reconciled = data
    ? ((data as PeriodPreview).reconciled ?? Math.abs(employeeSum - totalPayable) < 0.01)
    : true;
  const isBalanced = data ? Math.abs(data.totals.totalDebit - data.totals.totalCredit) < 0.01 : true;

  return (
    <Drawer
      title={
        data
          ? `${isBankPreview ? 'Bank payment preview' : 'Accrual preview'} — ${MONTH_NAMES[data.period.month]} ${data.period.year}`
          : isBankPreview ? 'Bank payment preview' : 'Accrual preview'
      }
      open={open}
      onClose={onClose}
      width={760}
      destroyOnClose
    >
      {loading ? (
        <div style={{ textAlign: 'center', padding: 48 }}>
          <Spin size="large" />
        </div>
      ) : !data ? (
        <Empty description="No preview data" />
      ) : data.employeeCount === 0 ? (
        <Alert
          type="info"
          showIcon
          message={
            (data as any).message ||
            (isBankPreview
              ? 'No bank entries ready. Accrue in Payroll first; bank amount must be > 0.'
              : 'No pending accrual entries for this period.')
          }
        />
      ) : (
        <>
          <div style={{ marginBottom: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Tag color="blue">{data.employeeCount} employees</Tag>
            <Tag color={isBalanced ? 'success' : 'error'} icon={isBalanced ? <CheckCircleFilled /> : <WarningFilled />}>
              {isBalanced ? 'Ledger balanced' : 'Out of balance'}
            </Tag>
            <Tag color={reconciled ? 'success' : 'error'} icon={reconciled ? <CheckCircleFilled /> : <WarningFilled />}>
              {reconciled ? 'Employee amounts reconciled' : 'Employee amounts do not reconcile'}
            </Tag>
          </div>

          {!isBalanced && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 12 }}
              message="This voucher does not balance"
              description={`Total Debit ${money(data.totals.totalDebit)} vs Total Credit ${money(data.totals.totalCredit)}. Do not post until this is resolved.`}
            />
          )}
          {!reconciled && !isBankPreview && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 12 }}
              message="Employee-wise total does not match the ledger"
              description={`Sum of employee net payable (${money(employeeSum)}) differs from the aggregate Salary Payable ledger line (${money(totalPayable)}).`}
            />
          )}

          {/* Summary stat cards — the numbers that actually hit the GL */}
          <Card size="small" style={{ marginBottom: 16, borderRadius: 8 }}>
            {isBankPreview ? (
              <Statistic
                title={<span><BankOutlined /> Total Bank Payment</span>}
                value={displayedPayable}
                precision={2}
                valueStyle={{ fontWeight: 700 }}
              />
            ) : (
              <Row gutter={[16, 16]}>
                <Col span={8}><Statistic title="Salary Expense (Dr)" value={salaryExpense} precision={2} /></Col>
                <Col span={8}><Statistic title="Employer SS Expense (Dr)" value={employerSsExpense} precision={2} /></Col>
                <Col span={8}><Statistic title="Employee SS Payable (Cr)" value={employeeSsPayable} precision={2} /></Col>
                <Col span={8}><Statistic title="Employer SS Payable (Cr)" value={employerSsPayable} precision={2} /></Col>
                <Col span={8}><Statistic title="Tax / IPR Payable (Cr)" value={taxPayable} precision={2} /></Col>
                <Col span={8}><Statistic title="Pension Payable (Cr)" value={pensionPayable} precision={2} /></Col>
                <Col span={8}><Statistic title="Loan Recovery (Cr)" value={loanRecovery} precision={2} /></Col>
                <Col span={8}><Statistic title="Other Recovery (Cr)" value={otherRecovery} precision={2} /></Col>
                <Col span={8}>
                  <Statistic
                    title={<span><BankOutlined /> Total Net Payable (Cr)</span>}
                    value={totalPayable}
                    precision={2}
                    valueStyle={{ fontWeight: 700 }}
                  />
                </Col>
              </Row>
            )}
          </Card>

          <Tabs
            activeKey={tab}
            onChange={setTab}
            items={[
              {
                key: 'ledger',
                label: 'Ledger Entries (posts to GL)',
                children: (
                  <>
                    <Text type="secondary" style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>
                      {isBankPreview
                        ? 'Preview only — these are the debit and credit lines that Pay Bank would post.'
                        : 'Aggregated totals only — these are the actual lines that post to the general ledger for this batch.'}
                    </Text>
                    <div style={{ marginBottom: 16 }}>
                      {data.summary.map((line, i) => (
                        <div
                          key={i}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '8px 0',
                            borderBottom: '1px solid #f0f0f0',
                          }}
                        >
                          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Tag color={line.entry_type === 'DEBIT' ? 'green' : 'red'}>
                              {line.entry_type === 'DEBIT' ? 'Dr' : 'Cr'}
                            </Tag>
                            {line.account}
                            {line.description && (
                              <Text type="secondary" style={{ fontSize: 12 }}>
                                ({line.description})
                              </Text>
                            )}
                          </span>
                          <strong>{money(line.amount)}</strong>
                        </div>
                      ))}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontWeight: 700,
                        paddingTop: 8,
                        borderTop: '2px solid #d9d9d9',
                      }}
                    >
                      <span>Total Debit: {money(data.totals.totalDebit)}</span>
                      <span>Total Credit: {money(data.totals.totalCredit)}</span>
                    </div>
                  </>
                ),
              },
              {
                key: 'details',
                label: 'Employee-wise Payable Report',
                children: (
                  <>
                    <Text type="secondary" style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>
                      {isBankPreview
                        ? 'Employees included in this bank payment batch.'
                        : 'Breakdown only — no separate ledger lines are posted per employee except their own Salary Payable share.'}
                    </Text>
                    <Table
                      size="small"
                      pagination={false}
                      rowKey="salary_id"
                      dataSource={data.employees}
                      scroll={{ x: 900 }}
                      columns={isBankPreview ? [
                        {
                          title: 'Employee',
                          dataIndex: 'employee_name',
                          fixed: 'left' as const,
                          width: 220,
                          render: (t: string, r: any) => (
                            <div>
                              <div>{t}</div>
                              <Text type="secondary" style={{ fontSize: 11 }}>{r.employee_code}</Text>
                            </div>
                          ),
                        },
                        {
                          title: 'Bank Amount',
                          dataIndex: 'bank_amount',
                          align: 'right' as const,
                          width: 150,
                          render: (v: number) => <Text strong>{money(v)}</Text>,
                        },
                      ] : [
                        {
                          title: 'Employee',
                          dataIndex: 'employee_name',
                          fixed: 'left' as const,
                          width: 160,
                          render: (t: string, r: any) => (
                            <div>
                              <div>{t}</div>
                              <Text type="secondary" style={{ fontSize: 11 }}>{r.employee_code}</Text>
                            </div>
                          ),
                        },
                        { title: 'Gross', dataIndex: 'gross_amount', align: 'right' as const, width: 110, render: money },
                        { title: 'Employer SS', dataIndex: 'employer_ss', align: 'right' as const, width: 110, render: money },
                        { title: 'Employee SS', dataIndex: 'employee_ss', align: 'right' as const, width: 110, render: money },
                        { title: 'Tax', dataIndex: 'tax', align: 'right' as const, width: 100, render: money },
                        { title: 'Pension', dataIndex: 'pension', align: 'right' as const, width: 100, render: money },
                        { title: 'Loan Recovery', dataIndex: 'loan_recovery', align: 'right' as const, width: 110, render: money },
                        {
                          title: 'Net Payable',
                          dataIndex: 'net_amount',
                          align: 'right' as const,
                          width: 130,
                          render: (v: number) => <Text strong>{money(v)}</Text>,
                        },
                        {
                          title: 'Mode',
                          dataIndex: 'payment_mode',
                          width: 90,
                          render: (m: string) => <Tag>{m || '—'}</Tag>,
                        },
                      ]}
                      summary={() => (
                        <Table.Summary.Row style={{ fontWeight: 700, background: '#fafafa' }}>
                          <Table.Summary.Cell index={0}>Total ({data.employeeCount})</Table.Summary.Cell>
                          {isBankPreview ? (
                            <Table.Summary.Cell index={1} align="right">{money(employeeSum)}</Table.Summary.Cell>
                          ) : (
                            <>
                              <Table.Summary.Cell index={1} align="right">{money(salaryExpense)}</Table.Summary.Cell>
                              <Table.Summary.Cell index={2} align="right">{money(employerSsPayable)}</Table.Summary.Cell>
                              <Table.Summary.Cell index={3} align="right">{money(employeeSsPayable)}</Table.Summary.Cell>
                              <Table.Summary.Cell index={4} align="right">{money(taxPayable)}</Table.Summary.Cell>
                              <Table.Summary.Cell index={5} align="right">{money(pensionPayable)}</Table.Summary.Cell>
                              <Table.Summary.Cell index={6} align="right">{money(loanRecovery)}</Table.Summary.Cell>
                              <Table.Summary.Cell index={7} align="right">
                                <span style={{ color: reconciled ? '#389e0d' : '#cf1322' }}>{money(employeeSum)}</span>
                              </Table.Summary.Cell>
                              <Table.Summary.Cell index={8} />
                            </>
                          )}
                        </Table.Summary.Row>
                      )}
                    />
                  </>
                ),
              },
            ]}
          />
        </>
      )}
    </Drawer>
  );
};

export default PeriodPreviewDrawer;