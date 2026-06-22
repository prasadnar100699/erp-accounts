// frontend/src/features/approval-request/ExpensePaymentRequest.tsx
import React, { useState } from 'react';
import {
  Search,
  Download,
  Filter,
  CheckCircle2,
  Clock,
  XCircle,
  Eye,
  Edit2,
  Trash2,
  ChevronDown,
  ChevronUp,
  Wallet,
} from 'lucide-react';

interface ExpensePaymentRequest {
  id: string;
  requestNo: string;
  expenseCategory: string;
  amount: number;
  currency: string;
  requestDate: string;
  dueDate: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Processing';
  requestedBy: string;
  department: string;
  approverComments?: string;
}

const MOCK_REQUESTS: ExpensePaymentRequest[] = [
  {
    id: 'epr1',
    requestNo: 'EPR-2024-001',
    expenseCategory: 'Travel & Accommodation',
    amount: 5500,
    currency: 'USD',
    requestDate: '2024-05-10',
    dueDate: '2024-05-20',
    status: 'Pending',
    requestedBy: 'Alice Johnson',
    department: 'Marketing',
  },
  {
    id: 'epr2',
    requestNo: 'EPR-2024-002',
    expenseCategory: 'Office Supplies',
    amount: 1200,
    currency: 'USD',
    requestDate: '2024-05-11',
    dueDate: '2024-05-21',
    status: 'Approved',
    requestedBy: 'Bob Smith',
    department: 'Operations',
    approverComments: 'Approved - within budget',
  },
  {
    id: 'epr3',
    requestNo: 'EPR-2024-003',
    expenseCategory: 'Equipment',
    amount: 15000,
    currency: 'USD',
    requestDate: '2024-05-12',
    dueDate: '2024-05-22',
    status: 'Rejected',
    requestedBy: 'Carol Davis',
    department: 'IT',
    approverComments: 'Rejected - requires vendor quote',
  },
  {
    id: 'epr4',
    requestNo: 'EPR-2024-004',
    expenseCategory: 'Training & Development',
    amount: 3500,
    currency: 'USD',
    requestDate: '2024-05-13',
    dueDate: '2024-05-23',
    status: 'Processing',
    requestedBy: 'David Lee',
    department: 'Human Resources',
  },
  {
    id: 'epr5',
    requestNo: 'EPR-2024-005',
    expenseCategory: 'Meals & Entertainment',
    amount: 850,
    currency: 'USD',
    requestDate: '2024-05-14',
    dueDate: '2024-05-24',
    status: 'Approved',
    requestedBy: 'Emma Wilson',
    department: 'Sales',
    approverComments: 'Approved - client entertainment',
  },
];

const getStatusColor = (status: string) => {
  switch (status) {
    case 'Pending':
      return 'bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 dark:text-yellow-400 border border-yellow-200 dark:border-yellow-800';
    case 'Approved':
      return 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-800';
    case 'Rejected':
      return 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800';
    case 'Processing':
      return 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800';
    default:
      return 'bg-gray-50 dark:bg-gray-900/20 text-gray-700 dark:text-gray-400';
  }
};

const getStatusIcon = (status: string) => {
  switch (status) {
    case 'Pending':
      return <Clock className="w-4 h-4" />;
    case 'Approved':
      return <CheckCircle2 className="w-4 h-4" />;
    case 'Rejected':
      return <XCircle className="w-4 h-4" />;
    case 'Processing':
      return <Clock className="w-4 h-4 animate-spin" />;
    default:
      return null;
  }
};

const ExpensePaymentRequest: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected' | 'Processing'>('All');
  const [departmentFilter, setDepartmentFilter] = useState<string>('All');
  const [showFilters, setShowFilters] = useState(false);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  const departments = Array.from(new Set(MOCK_REQUESTS.map((r) => r.department)));

  const filteredRequests = MOCK_REQUESTS.filter((req) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      req.requestNo.toLowerCase().includes(q) ||
      req.expenseCategory.toLowerCase().includes(q) ||
      req.requestedBy.toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'All' || req.status === statusFilter;
    const matchesDepartment = departmentFilter === 'All' || req.department === departmentFilter;
    return matchesQuery && matchesStatus && matchesDepartment;
  });

  const handleExport = () => {
    const csv = [
      ['Request No', 'Category', 'Amount', 'Currency', 'Date', 'Status', 'Department', 'Requested By'],
      ...filteredRequests.map((r) => [
        r.requestNo,
        r.expenseCategory,
        r.amount,
        r.currency,
        r.requestDate,
        r.status,
        r.department,
        r.requestedBy,
      ]),
    ]
      .map((row) => row.join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'expense-payment-requests.csv';
    a.click();
  };

  const totalAmount = filteredRequests.reduce((sum, r) => sum + r.amount, 0);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">
            Expense Payment Request
          </h1>
          <p className="text-slate-600 dark:text-slate-400">
            Approve and manage expense claims and payments
          </p>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-600 dark:text-slate-400">Total Requests</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white">
                  {MOCK_REQUESTS.length}
                </p>
              </div>
              <Wallet className="w-8 h-8 text-slate-400" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-600 dark:text-slate-400">Pending</p>
                <p className="text-2xl font-bold text-yellow-600 dark:text-yellow-400">
                  {MOCK_REQUESTS.filter((r) => r.status === 'Pending').length}
                </p>
              </div>
              <Clock className="w-8 h-8 text-yellow-400" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-600 dark:text-slate-400">Total Amount</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white">
                  ${totalAmount.toLocaleString()}
                </p>
              </div>
              <Wallet className="w-8 h-8 text-slate-400" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-600 dark:text-slate-400">Approved</p>
                <p className="text-2xl font-bold text-green-600 dark:text-green-400">
                  {MOCK_REQUESTS.filter((r) => r.status === 'Approved').length}
                </p>
              </div>
              <CheckCircle2 className="w-8 h-8 text-green-400" />
            </div>
          </div>
        </div>

        {/* Controls */}
        <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 p-4 mb-6">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-2.5 w-5 h-5 text-slate-400" />
              <input
                type="text"
                placeholder="Search by request #, category, or requester..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg 
                         bg-white dark:bg-slate-700 text-slate-900 dark:text-white
                         focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              onClick={() => setShowFilters(!showFilters)}
              className="flex items-center gap-2 px-4 py-2 border border-slate-300 dark:border-slate-600 
                       rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700
                       transition-colors"
            >
              <Filter className="w-5 h-5" />
              Filters
            </button>

            <button
              onClick={handleExport}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg 
                       hover:bg-blue-700 transition-colors"
            >
              <Download className="w-5 h-5" />
              Export
            </button>
          </div>

          {showFilters && (
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-3">
                  Status
                </label>
                <div className="flex flex-wrap gap-2">
                  {['All', 'Pending', 'Approved', 'Rejected', 'Processing'].map((status) => (
                    <button
                      key={status}
                      onClick={() => setStatusFilter(status as any)}
                      className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                        statusFilter === status
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-3">
                  Department
                </label>
                <div className="flex flex-wrap gap-2">
                  {['All', ...departments].map((dept) => (
                    <button
                      key={dept}
                      onClick={() => setDepartmentFilter(dept)}
                      className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                        departmentFilter === dept
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'
                      }`}
                    >
                      {dept}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Table */}
        <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Request No
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Category
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Amount
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Department
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {filteredRequests.length > 0 ? (
                  filteredRequests.map((request) => (
                    <React.Fragment key={request.id}>
                      <tr className="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-white">
                          {request.requestNo}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600 dark:text-slate-400">
                          {request.expenseCategory}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-white">
                          {request.amount.toLocaleString()} {request.currency}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600 dark:text-slate-400">
                          {request.department}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(
                              request.status
                            )}`}
                          >
                            {getStatusIcon(request.status)}
                            {request.status}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm">
                          <div className="flex items-center gap-2">
                            <button className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors">
                              <Eye className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                            </button>
                            {request.status === 'Pending' && (
                              <>
                                <button className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors">
                                  <Edit2 className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                                </button>
                                <button className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors">
                                  <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />
                                </button>
                              </>
                            )}
                            <button
                              onClick={() =>
                                setExpandedRow(expandedRow === request.id ? null : request.id)
                              }
                              className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                            >
                              {expandedRow === request.id ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {expandedRow === request.id && (
                        <tr className="bg-slate-50 dark:bg-slate-700/30">
                          <td colSpan={6} className="px-6 py-4">
                            <div className="space-y-3">
                              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                <div>
                                  <p className="text-xs text-slate-600 dark:text-slate-400 uppercase font-semibold">
                                    Requested By
                                  </p>
                                  <p className="text-sm text-slate-900 dark:text-white mt-1">
                                    {request.requestedBy}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-xs text-slate-600 dark:text-slate-400 uppercase font-semibold">
                                    Request Date
                                  </p>
                                  <p className="text-sm text-slate-900 dark:text-white mt-1">
                                    {request.requestDate}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-xs text-slate-600 dark:text-slate-400 uppercase font-semibold">
                                    Due Date
                                  </p>
                                  <p className="text-sm text-slate-900 dark:text-white mt-1">
                                    {request.dueDate}
                                  </p>
                                </div>
                                <div className="md:col-span-0">
                                  <p className="text-xs text-slate-600 dark:text-slate-400 uppercase font-semibold">
                                    Comments
                                  </p>
                                  <p className="text-sm text-slate-900 dark:text-white mt-1">
                                    {request.approverComments || 'No comments'}
                                  </p>
                                </div>
                              </div>
                              {request.status === 'Pending' && (
                                <div className="flex gap-2 pt-2">
                                  <button className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm font-medium">
                                    Approve
                                  </button>
                                  <button className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm font-medium">
                                    Reject
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-600 dark:text-slate-400">
                      No payment requests found
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExpensePaymentRequest;
