import React, { useState } from 'react';
import {
  Table,
  Tag,
  Button,
  Space,
  message,
  Popconfirm,
  Tooltip,
} from 'antd';
import {
  EyeOutlined,
  CheckCircleOutlined,
  DollarOutlined,
  PrinterOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { payrollApi } from '../api/payrollApi';
import type { PendingSalaryRow, SalaryAccountingPreview } from '../types/payroll.types';
import SalaryPreviewDrawer from './SalaryPreviewDrawer';
import DisburseSalaryModal from './DisburseSalaryModal';
import SalaryVoucherPrint from './SalaryVoucherPrint';
import { Modal } from 'antd';

const SalaryRegister: React.FC = () => {
  const queryClient = useQueryClient();
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [previewData, setPreviewData] = useState<SalaryAccountingPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [disburseRecord, setDisburseRecord] = useState<PendingSalaryRow | null>(null);
  const [printData, setPrintData] = useState<SalaryAccountingPreview | null>(null);
  const [printVoucherNo, setPrintVoucherNo] = useState<string | undefined>();

  const { data: rows = [], isLoading, refetch } = useQuery({
    queryKey: ['payroll-pending'],
    queryFn: payrollApi.getPending,
    staleTime: 30_000,
  });

  const openPreview = async (id: number) => {
    setPreviewId(id);
    setPreviewLoading(true);
    try {
      const data = await payrollApi.getPreview(id);
      setPreviewData(data);
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to load preview');
      setPreviewId(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleAccrue = async (id: number) => {
    setBusyId(id);
    try {
      const res = await payrollApi.accrue(id);
      if (res.status === 'SUCCESS' || res.status === 'ALREADY_POSTED') {
        message.success(
          res.status === 'ALREADY_POSTED'
            ? 'Already posted'
            : `Salary accrued — Voucher ${res.voucherNumber || res.journalEntryId}`,
        );
        queryClient.invalidateQueries({ queryKey: ['payroll-pending'] });
        queryClient.invalidateQueries({ queryKey: ['payroll-pending-count'] });
      } else {
        message.error(res.error || 'Accrual failed');
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to post salary accrual');
    } finally {
      setBusyId(null);
    }
  };

  const openPrint = async (row: PendingSalaryRow) => {
    try {
      const data = await payrollApi.getPreview(row.salary_id);
      setPrintData(data);
      setPrintVoucherNo(row.journal_entry_id ? String(row.journal_entry_id) : undefined);
    } catch {
      message.error('Could not load voucher data');
    }
  };

  const columns = [
    {
      title: 'Employee',
      dataIndex: 'employee_name',
      key: 'employee_name',
      render: (text: string, r: PendingSalaryRow) => (
        <div>
          <div style={{ fontWeight: 500 }}>{text}</div>
          <div style={{ fontSize: 12, color: '#888' }}>{r.employee_code}</div>
        </div>
      ),
    },
    {
      title: 'Period',
      key: 'period',
      width: 100,
      render: (_: any, r: PendingSalaryRow) => `${r.salary_month}/${r.salary_year}`,
    },
    {
      title: 'Gross',
      dataIndex: 'gross_salary',
      key: 'gross_salary',
      align: 'right' as const,
      width: 130,
      render: (v: number) =>
        (v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
    },
    {
      title: 'Net Payable',
      dataIndex: 'net_salary',
      key: 'net_salary',
      align: 'right' as const,
      width: 130,
      render: (v: number) => (
        <span style={{ fontWeight: 600 }}>
          {(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      title: 'Mode',
      dataIndex: 'payment_mode',
      key: 'payment_mode',
      width: 110,
      render: (m: string) => <Tag>{m || 'PENDING'}</Tag>,
    },
    {
      title: 'Status',
      key: 'status',
      width: 120,
      render: (_: any, r: PendingSalaryRow) => {
        if (r.payment_status === 'PAID') {
          return <Tag color="success">PAID</Tag>;
        }
        if (r.accounting_posted) {
          return <Tag color="processing">ACCRUED</Tag>;
        }
        return <Tag color="warning">PENDING</Tag>;
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 280,
      fixed: 'right' as const,
      render: (_: any, r: PendingSalaryRow) => {
        const isBusy = busyId === r.salary_id;
        const isAccrued = !!r.accounting_posted;
        const isPaid = r.payment_status === 'PAID';

        return (
          <Space size="small" wrap>
            <Tooltip title="Accounting Preview">
              <Button
                size="small"
                icon={<EyeOutlined />}
                onClick={() => openPreview(r.salary_id)}
              />
            </Tooltip>

            {!isAccrued && (
              <Popconfirm
                title="Post salary accrual?"
                description="Dr Salary Expense / Cr Statutory Payables / Cr Employee Salary Payable"
                okText="Post Accrual"
                onConfirm={() => handleAccrue(r.salary_id)}
              >
                <Button
                  size="small"
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  loading={isBusy}
                >
                  Accrue
                </Button>
              </Popconfirm>
            )}

            {isAccrued && !isPaid && (
              <Button
                size="small"
                type="primary"
                ghost
                icon={<DollarOutlined />}
                onClick={() => setDisburseRecord(r)}
              >
                Disburse
              </Button>
            )}

            {isAccrued && (
              <Tooltip title="Print Voucher">
                <Button
                  size="small"
                  icon={<PrinterOutlined />}
                  onClick={() => openPrint(r)}
                />
              </Tooltip>
            )}
          </Space>
        );
      },
    },
  ];

  return (
    <>
      <Table
        rowKey="salary_id"
        loading={isLoading}
        columns={columns}
        dataSource={rows}
        pagination={{ pageSize: 20, showSizeChanger: true }}
        size="middle"
        scroll={{ x: 1100 }}
        locale={{ emptyText: 'No pending approved salaries from HRMS' }}
      />

      <SalaryPreviewDrawer
        open={previewId !== null}
        salaryId={previewId}
        data={previewData}
        loading={previewLoading}
        onClose={() => {
          setPreviewId(null);
          setPreviewData(null);
        }}
      />

      <DisburseSalaryModal
        open={!!disburseRecord}
        record={disburseRecord}
        onClose={() => setDisburseRecord(null)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['payroll-pending'] });
          queryClient.invalidateQueries({ queryKey: ['payroll-pending-count'] });
        }}
      />

      <Modal
        title="Salary Voucher"
        open={!!printData}
        onCancel={() => setPrintData(null)}
        footer={null}
        width={720}
        destroyOnClose
      >
        {printData && (
          <SalaryVoucherPrint
            data={printData}
            voucherNumber={printVoucherNo}
          />
        )}
      </Modal>
    </>
  );
};

export default SalaryRegister;