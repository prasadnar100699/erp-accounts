import React from 'react';
import { Drawer, Typography, Tag, Divider, Spin, Empty } from 'antd';
import type { SalaryAccountingPreview } from '../types/payroll.types';

const { Text, Title } = Typography;

interface Props {
  open: boolean;
  salaryId: number | null;
  data: SalaryAccountingPreview | null;
  loading?: boolean;
  onClose: () => void;
}

const SalaryPreviewDrawer: React.FC<Props> = ({
  open,
  salaryId,
  data,
  loading,
  onClose,
}) => {
  return (
    <Drawer
      title={`Salary Accounting Preview #${salaryId ?? ''}`}
      open={open}
      onClose={onClose}
      width={560}
      destroyOnClose
    >
      {loading ? (
        <div style={{ textAlign: 'center', padding: 48 }}>
          <Spin size="large" />
        </div>
      ) : !data ? (
        <Empty description="No preview data" />
      ) : (
        <>
          <div style={{ marginBottom: 12 }}>
            <Title level={5} style={{ marginBottom: 4 }}>
              {data.salary.employee_name}
            </Title>
            <Text type="secondary">
              {data.salary.employee_code} · {data.salary.month}/{data.salary.year}
            </Text>
            <div style={{ marginTop: 8 }}>
              <Tag color={data.salary.posting_status === 'POSTED' ? 'green' : 'orange'}>
                {data.salary.posting_status}
              </Tag>
            </div>
          </div>

          <Divider style={{ margin: '12px 0' }} />

          <div style={{ marginBottom: 16 }}>
            {data.accountingPreview.map((line, i) => (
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
                  <span>
                    <div>{line.account}</div>
                    {line.description && (
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {line.description}
                      </Text>
                    )}
                  </span>
                </span>
                <strong style={{ whiteSpace: 'nowrap' }}>
                  {Number(line.amount).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </strong>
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
        </>
      )}
    </Drawer>
  );
};

export default SalaryPreviewDrawer;