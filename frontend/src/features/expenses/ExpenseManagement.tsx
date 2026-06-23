// src/features/expenses/ExpenseManagement.tsx
import React, { useState, useEffect } from 'react';
import {
  Table,
  Button,
  Input,
  Select,
  DatePicker,
  Space,
  Tag,
  Tooltip,
  Spin,
  Empty,
  message,
  Modal,
  Alert,
  Typography,
  Row,
  Col,
  Card,
  Statistic,
} from 'antd';
import {
  SearchOutlined,
  ReloadOutlined,
  DownloadOutlined,
  PlusOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  EyeOutlined,
  FilePdfOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import NewManualExpense from './NewManualExpense';
import api from '../../lib/api';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

interface ExpenseClaim {
  id: number;
  hrms_claim_id: string;
  employee_id: string;
  employee_name: string;
  claim_date: string;
  amount: number;
  currency: string;
  category: string;
  status: 'Draft' | 'Submitted' | 'Approved' | 'Paid' | 'Rejected' | 'Cancelled';
  description?: string;
  created_at?: string;
  receipt_url?: string;
}

interface PaginatedResponse {
  data: ExpenseClaim[];
  total: number;
  skip: number;
  limit: number;
}

interface Statistics {
  total_claims: number;
  total_amount: number;
  by_status: Record<string, number>;
  by_category: Record<string, number>;
  pending_amount: number;
  approved_this_month: number;
}

const STATUS_COLORS: Record<string, string> = {
  Draft: 'default',
  Submitted: 'warning',
  Approved: 'success',
  Paid: 'processing',
  Rejected: 'error',
  Cancelled: 'default',
};

const CATEGORIES = [
  'Travel',
  'Meals',
  'Accommodation',
  'Software',
  'Logistics',
  'Office Supplies',
  'Client Entertainment',
  'Training',
  'Other',
];

export const ExpenseManagement: React.FC = () => {
  // State: Modal
  const [modalVisible, setModalVisible] = useState(false);

  // State: Data
  const [claims, setClaims] = useState<ExpenseClaim[]>([]);
  const [statistics, setStatistics] = useState<Statistics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // State: Pagination
  const [pagination, setPagination] = useState({ skip: 0, limit: 20, total: 0 });

  // State: Filters
  const [searchText, setSearchText] = useState('');
  const [dateRange, setDateRange] = useState<[string, string] | null>(null);
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string[]>([]);

  // State: Selection
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  // API CALLS
  const fetchClaims = async (skip: number = 0, limit: number = 20) => {
    setLoading(true);
    try {
      console.log('📥 Fetching expense claims...', { skip, limit, statusFilter, categoryFilter, searchText, dateRange });

      const params: any = {
        skip,
        limit,
        ...(searchText && { q: searchText }),
        ...(statusFilter.length > 0 && { status: statusFilter.join(',') }),
        ...(categoryFilter.length > 0 && { category: categoryFilter.join(',') }),
        ...(dateRange && dateRange[0] && { date_from: dateRange[0] }),
        ...(dateRange && dateRange[1] && { date_to: dateRange[1] }),
      };

      const res = await api.get('/expenses/claims', { params });
      const data = res.data as PaginatedResponse;

      console.log('✅ Claims response:', data);

      setClaims(data.data || []);
      setPagination({
        skip: data.skip || 0,
        limit: data.limit || 20,
        total: data.total || 0,
      });
      setError(null);
    } catch (err: any) {
      console.error('❌ Error fetching claims:', err);
      setError('Failed to load expense claims');
      setClaims([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchStatistics = async () => {
    try {
      console.log('📊 Fetching expense statistics...');
      const res = await api.get('/expenses/statistics');
      console.log('✅ Statistics response:', res.data);
      setStatistics(res.data);
    } catch (err: any) {
      console.warn('⚠️ Statistics fetch failed:', err);
      // Don't fail the page if stats fail
    }
  };

  const handleSyncFromHRMS = async () => {
    let messageKey = message.loading('Syncing from HRMS...', 0);
    try {
      console.log('🔄 Syncing claims from HRMS...');
      await api.post('/expenses/claims/sync');
      message.destroy(messageKey as any);
      message.success('✓ Claims synced from HRMS', 2);
      await fetchClaims(pagination.skip, pagination.limit);
    } catch (err: any) {
      message.destroy(messageKey as any);
      console.error('❌ Sync failed:', err);
      message.error('Failed to sync from HRMS');
    }
  };

  // LOAD DATA ON MOUNT
  useEffect(() => {
    fetchClaims(0, 20);
    fetchStatistics();
  }, []);

  // FILTER HANDLING
  const applyFilters = async () => {
    await fetchClaims(0, pagination.limit); // Reset to page 1
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      applyFilters();
    }, 500); // Debounce search
    return () => clearTimeout(timer);
  }, [searchText, dateRange, statusFilter, categoryFilter]);

  // BULK ACTIONS
  const handleBulkApprove = () => {
    if (selectedRowKeys.length === 0) {
      message.warning('Please select claims to approve');
      return;
    }

    Modal.confirm({
      title: `Approve ${selectedRowKeys.length} Claims?`,
      icon: <CheckCircleOutlined style={{ color: '#52c41a' }} />,
      content: (
        <>
          <p>You are about to approve {selectedRowKeys.length} expense claim(s).</p>
          <p>This action can be reversed if needed.</p>
        </>
      ),
      okText: 'Approve',
      okType: 'primary',
      cancelText: 'Cancel',
      destroyOnHidden: true,
      mask: { closable: true },
      onOk: async () => {
        let msgKey = message.loading('Approving claims...', 0);
        try {
          // TODO: Implement backend endpoint for bulk approve
          console.log('Approving claims:', selectedRowKeys);
          message.destroy(msgKey as any);
          message.success(`✓ ${selectedRowKeys.length} claims approved`, 2);
          setSelectedRowKeys([]);
          await fetchClaims(pagination.skip, pagination.limit);
        } catch (err) {
          message.destroy(msgKey as any);
          message.error('Failed to approve claims');
        }
      },
    });
  };

  const handleBulkReject = () => {
    if (selectedRowKeys.length === 0) {
      message.warning('Please select claims to reject');
      return;
    }

    Modal.confirm({
      title: `Reject ${selectedRowKeys.length} Claims?`,
      icon: <CloseCircleOutlined style={{ color: '#f5222d' }} />,
      content: (
        <>
          <p>You are about to reject {selectedRowKeys.length} expense claim(s).</p>
          <p style={{ color: '#f5222d', fontWeight: 'bold' }}>This action can be reversed if needed.</p>
        </>
      ),
      okText: 'Reject',
      okType: 'danger',
      cancelText: 'Cancel',
      destroyOnHidden: true,
      mask: { closable: true },
      onOk: async () => {
        let msgKey = message.loading('Rejecting claims...', 0);
        try {
          // TODO: Implement backend endpoint for bulk reject
          console.log('Rejecting claims:', selectedRowKeys);
          message.destroy(msgKey as any);
          message.success(`✓ ${selectedRowKeys.length} claims rejected`, 2);
          setSelectedRowKeys([]);
          await fetchClaims(pagination.skip, pagination.limit);
        } catch (err) {
          message.destroy(msgKey as any);
          message.error('Failed to reject claims');
        }
      },
    });
  };

  const handleBulkMarkPaid = () => {
    if (selectedRowKeys.length === 0) {
      message.warning('Please select claims to mark as paid');
      return;
    }

    Modal.confirm({
      title: `Mark ${selectedRowKeys.length} Claims as Paid?`,
      icon: <CheckCircleOutlined style={{ color: '#1890ff' }} />,
      content: (
        <>
          <p>You are about to mark {selectedRowKeys.length} expense claim(s) as paid.</p>
          <p>Ensure all payments have been processed before confirming.</p>
        </>
      ),
      okText: 'Mark as Paid',
      okType: 'primary',
      cancelText: 'Cancel',
      destroyOnHidden: true,
      mask: { closable: true },
      onOk: async () => {
        let msgKey = message.loading('Marking claims as paid...', 0);
        try {
          // TODO: Implement backend endpoint for bulk mark paid
          console.log('Marking as paid:', selectedRowKeys);
          message.destroy(msgKey as any);
          message.success(`✓ ${selectedRowKeys.length} claims marked as paid`, 2);
          setSelectedRowKeys([]);
          await fetchClaims(pagination.skip, pagination.limit);
        } catch (err) {
          message.destroy(msgKey as any);
          message.error('Failed to mark claims as paid');
        }
      },
    });
  };

  // EXPORT CSV
  const exportToCSV = () => {
    if (claims.length === 0) {
      message.warning('No claims to export');
      return;
    }

    const headers = ['Claim ID', 'Date', 'Employee', 'Category', 'Amount', 'Status', 'Created'];
    const rows = claims.map((claim) => [
      claim.hrms_claim_id,
      new Date(claim.claim_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      claim.employee_name,
      claim.category,
      `${claim.currency} ${claim.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
      claim.status,
      claim.created_at ? new Date(claim.created_at).toLocaleDateString('en-IN') : '',
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map((row) => row.map((cell) => `"${cell}"`).join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `expenses-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    window.URL.revokeObjectURL(url);

    message.success('✓ Claims exported to CSV', 2);
  };

  // TABLE COLUMNS
  const columns: ColumnsType<ExpenseClaim> = [
    {
      title: 'Claim ID',
      dataIndex: 'hrms_claim_id',
      key: 'claim_id',
      width: 140,
      render: (id) => (
        <Text strong copyable>
          {id}
        </Text>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'claim_date',
      key: 'claim_date',
      width: 120,
      render: (date) =>
        new Date(date).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
    },
    {
      title: 'Employee',
      key: 'employee',
      width: 200,
      render: (_, record) => (
        <div>
          <Text strong>{record.employee_name}</Text>
          <br />
          <Text type="secondary" style={{ fontSize: '0.85em' }}>
            {record.employee_id}
          </Text>
        </div>
      ),
    },
    {
      title: 'Category',
      dataIndex: 'category',
      key: 'category',
      width: 140,
      render: (category) => <Tag color="geekblue">{category}</Tag>,
    },
    {
      title: 'Amount',
      dataIndex: 'amount',
      key: 'amount',
      width: 140,
      align: 'right',
      render: (amount, record) => (
        <Text strong>
          {record.currency} {amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </Text>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 110,
      render: (status) => <Tag color={STATUS_COLORS[status] || 'default'}>{status}</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 140,
      align: 'center',
      fixed: 'right',
      render: (_, record) => (
        <Space size="middle">
          <Tooltip title="View Details">
            <Button
              type="text"
              icon={<EyeOutlined />}
              onClick={() => message.info(`Viewing claim #${record.hrms_claim_id} – detail view coming soon`)}
            />
          </Tooltip>
          {record.receipt_url && (
            <Tooltip title="View Receipt">
              <Button type="text" icon={<FilePdfOutlined />} onClick={() => window.open(record.receipt_url, '_blank')} />
            </Tooltip>
          )}
          {record.status === 'Submitted' && (
            <Tooltip title="Approve">
              <Button
                type="text"
                icon={<CheckCircleOutlined style={{ color: '#52c41a' }} />}
                onClick={() => message.info('Approve feature coming soon')}
              />
            </Tooltip>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div className="flex flex-col h-full bg-white">
      {/* ═════════════════════════════════════════════════════════════════ */}
      {/* HEADER + CONTROLS */}
      {/* ═════════════════════════════════════════════════════════════════ */}
      <div className="border-b border-slate-200 bg-slate-50 px-6 py-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <Title level={5} style={{ margin: 0 }}>
            Expense Claims
          </Title>
          <Text type="secondary" className="text-sm">
            Manage employee expense claims and reimbursement requests
          </Text>
        </div>

        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={() => fetchClaims(pagination.skip, pagination.limit)}>
            Refresh
          </Button>
          <Button icon={<DownloadOutlined />} onClick={exportToCSV} disabled={claims.length === 0}>
            Export CSV
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalVisible(true)}>
            New Expense Voucher
          </Button>
        </Space>
      </div>

      {/* ═════════════════════════════════════════════════════════════════ */}
      {/* STATISTICS CARDS */}
      {/* ═════════════════════════════════════════════════════════════════ */}
      {statistics && (
        <div className="border-b border-slate-200 bg-white px-6 py-4">
          <Row gutter={16}>
            <Col xs={24} sm={12} md={6}>
              <Card size="small" bordered={false} className="bg-blue-50">
                <Statistic
                  title="Total Claims"
                  value={statistics.total_claims}
                  prefix="📋"
                  valueStyle={{ color: '#1890ff' }}
                />
              </Card>
            </Col>
            <Col xs={24} sm={12} md={6}>
              <Card size="small" bordered={false} className="bg-green-50">
                <Statistic
                  title="Approved This Month"
                  value={statistics.approved_this_month}
                  prefix="✓"
                  valueStyle={{ color: '#52c41a' }}
                />
              </Card>
            </Col>
            <Col xs={24} sm={12} md={6}>
              <Card size="small" bordered={false} className="bg-orange-50">
                <Statistic
                  title="Pending Amount"
                  value={statistics.pending_amount}
                  prefix="⏳"
                  valueStyle={{ color: '#fa8c16' }}
                  precision={2}
                  // suffix="INR"
                />
              </Card>
            </Col>
            <Col xs={24} sm={12} md={6}>
              <Card size="small" bordered={false} className="bg-purple-50">
                <Statistic
                  title="Total Amount"
                  value={statistics.total_amount}
                  prefix="₹"
                  valueStyle={{ color: '#722ed1' }}
                  precision={2}
                />
              </Card>
            </Col>
          </Row>
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════════ */}
      {/* FILTERS BAR */}
      {/* ═════════════════════════════════════════════════════════════════ */}
      <div className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="flex flex-wrap gap-4 items-end">
          {/* Search */}
          <div className="flex-1 min-w-[240px]">
            <Input
              placeholder="Search Claim ID, employee name, description..."
              prefix={<SearchOutlined className="text-slate-400" />}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              allowClear
            />
          </div>

          {/* Date Range */}
          <div className="min-w-[240px]">
            <RangePicker
              style={{ width: '100%' }}
              onChange={(_, strings) => setDateRange(strings[0] && strings[1] ? strings : null)}
              placeholder={['From Date', 'To Date']}
              format="DD-MMM-YYYY"
            />
          </div>

          {/* Status Filter */}
          <div className="min-w-[160px]">
            <Select
              mode="multiple"
              placeholder="Status"
              style={{ width: '100%' }}
              value={statusFilter}
              onChange={setStatusFilter}
              allowClear
              options={[
                { label: '✏️ Draft', value: 'Draft' },
                { label: '📤 Submitted', value: 'Submitted' },
                { label: '✓ Approved', value: 'Approved' },
                { label: '💳 Paid', value: 'Paid' },
                { label: '❌ Rejected', value: 'Rejected' },
                { label: '🚫 Cancelled', value: 'Cancelled' },
              ]}
            />
          </div>

          {/* Category Filter */}
          <div className="min-w-[160px]">
            <Select
              mode="multiple"
              placeholder="Category"
              style={{ width: '100%' }}
              value={categoryFilter}
              onChange={setCategoryFilter}
              allowClear
              options={CATEGORIES.map((cat) => ({ label: cat, value: cat }))}
            />
          </div>

          {/* Sync Button */}
          <Button icon={<ReloadOutlined />} onClick={handleSyncFromHRMS}>
            Sync HRMS
          </Button>
        </div>
      </div>

      {/* ═════════════════════════════════════════════════════════════════ */}
      {/* BULK ACTIONS BAR */}
      {/* ═════════════════════════════════════════════════════════════════ */}
      {selectedRowKeys.length > 0 && (
        <div className="border-b border-slate-200 bg-blue-50 px-6 py-3 flex justify-between items-center">
          <Text strong>
            {selectedRowKeys.length} claim(s) selected
          </Text>
          <Space>
            <Button type="primary" size="small" onClick={handleBulkApprove}>
              Approve Selected
            </Button>
            <Button danger size="small" onClick={handleBulkReject}>
              Reject Selected
            </Button>
            <Button size="small" onClick={handleBulkMarkPaid}>
              Mark Paid
            </Button>
          </Space>
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════════ */}
      {/* ERROR ALERT */}
      {/* ═════════════════════════════════════════════════════════════════ */}
      {error && (
        <div className="border-b border-slate-200 bg-white px-6 py-3">
          <Alert
            message="Error Loading Claims"
            description={error}
            type="error"
            showIcon
            closable
            onClose={() => setError(null)}
          />
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════════ */}
      {/* MAIN TABLE */}
      {/* ═════════════════════════════════════════════════════════════════ */}
      <div className="flex-1 overflow-hidden">
        <Spin spinning={loading}>
          {error ? (
            <Empty description="Failed to load claims" />
          ) : claims.length === 0 ? (
            <Empty
              description="No expense claims found"
              style={{ marginTop: '60px' }}
            />
          ) : (
            <Table
              columns={columns}
              dataSource={claims}
              rowKey="id"
              pagination={{
                pageSize: pagination.limit,
                total: pagination.total,
                showSizeChanger: true,
                showTotal: (total) => `Total ${total} claims`,
                onChange: (page, pageSize) => {
                  const skip = (page - 1) * pageSize;
                  fetchClaims(skip, pageSize);
                },
              }}
              scroll={{ x: 1400, y: 'calc(100vh - 300px)' }}
              size="middle"
              sticky={{ offsetHeader: 0 }}
              rowSelection={{
                selectedRowKeys,
                onChange: (keys) => setSelectedRowKeys(keys),
              }}
            />
          )}
        </Spin>
      </div>

      {/* ═════════════════════════════════════════════════════════════════ */}
      {/* FOOTER STATS */}
      {/* ═════════════════════════════════════════════════════════════════ */}
      {!loading && claims.length > 0 && (
        <div className="border-t border-slate-200 bg-slate-50 px-6 py-3 text-right text-sm text-slate-600">
          Showing {claims.length} of {pagination.total} expense claims • Manage reimbursement requests
        </div>
      )}
      
      {/* NEW MANUAL EXPENSE MODAL */}
      <NewManualExpense 
        visible={modalVisible} 
        onClose={() => {
          setModalVisible(false);
          fetchClaims(pagination.skip, pagination.limit);
        }} 
      />
    </div>
  );
};

export default ExpenseManagement;