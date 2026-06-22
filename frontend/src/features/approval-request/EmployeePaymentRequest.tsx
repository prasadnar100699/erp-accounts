// frontend/src/features/approval-request/EmployeePaymentRequest.tsx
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
  User,
} from 'lucide-react';

interface EmployeePaymentRequest {
  id: string;
  requestNo: string;
  employeeName: string;
  employeeId: string;
  amount: number;
  currency: string;
  paymentType: string;
  requestDate: string;
  dueDate: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Processing';
  requestedBy: string;
  department: string;
  approverComments?: string;
}

const MOCK_REQUESTS: EmployeePaymentRequest[] = [
  {
    id: 'empr1',
    requestNo: 'EMPR-2024-001',
    employeeName: 'John Anderson',
    employeeId: 'EMP-001',
    amount: 50000,
    currency: 'USD',
    paymentType: 'Salary Advance',
    requestDate: '2024-05-10',
    dueDate: '2024-05-20',
    status: 'Pending',
    requestedBy: 'HR Manager',
    department: 'Engineering',
  },
  {
    id: 'empr2',
    requestNo: 'EMPR-2024-002',
    employeeName: 'Sarah Mitchell',
    employeeId: 'EMP-002',
    amount: 15000,
    currency: 'USD',
    paymentType: 'Bonus Payment',
    requestDate: '2024-05-11',
    dueDate: '2024-05-21',
    status: 'Approved',
    requestedBy: 'HR Manager',
    department: 'Sales',
    approverComments: 'Approved - Q1 performance bonus',
  },
  {
    id: 'empr3',
    requestNo: 'EMPR-2024-003',
    employeeName: 'Michael Chen',
    employeeId: 'EMP-003',
    amount: 8500,
    currency: 'USD',
    paymentType: 'Reimbursement',
    requestDate: '2024-05-12',
    dueDate: '2024-05-22',
    status: 'Rejected',
    requestedBy: 'HR Manager',
    department: 'Finance',
    approverComments: 'Rejected - missing receipts',
  },
  {
    id: 'empr4',
    requestNo: 'EMPR-2024-004',
    employeeName: 'Lisa Rodriguez',
    employeeId: 'EMP-004',
    amount: 25000,
    currency: 'USD',
    paymentType: 'Severance',
    requestDate: '2024-05-13',
    dueDate: '2024-05-23',
    status: 'Processing',
    requestedBy: 'HR Manager',
    department: 'Marketing',
  },
  {
    id: 'empr5',
    requestNo: 'EMPR-2024-005',
    employeeName: 'James Wilson',
    employeeId: 'EMP-005',
    amount: 3000,
    currency: 'USD',
    paymentType: 'Medical Reimbursement',
    requestDate: '2024-05-14',
    dueDate: '2024-05-24',
    status: 'Approved',
    requestedBy: 'HR Manager',
    department: 'Operations',
    approverComments: 'Approved - health insurance claim',
  },
  {
    id: 'empr6',
    requestNo: 'EMPR-2024-006',
    employeeName: 'Amanda Thompson',
    employeeId: 'EMP-006',
    amount: 12000,
    currency: 'USD',
    paymentType: 'Training Sponsorship',
    requestDate: '2024-05-15',
    dueDate: '2024-05-25',
    status: 'Pending',
    requestedBy: 'HR Manager',
    department: 'IT',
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

const EmployeePaymentRequest: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected' | 'Processing'>('All');
  const [departmentFilter, setDepartmentFilter] = useState<string>('All');
  const [paymentTypeFilter, setPaymentTypeFilter] = useState<string>('All');
  const [showFilters, setShowFilters] = useState(false);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  const departments = Array.from(new Set(MOCK_REQUESTS.map((r) => r.department)));
  const paymentTypes = Array.from(new Set(MOCK_REQUESTS.map((r) => r.paymentType)));

  const filteredRequests = MOCK_REQUESTS.filter((req) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      req.requestNo.toLowerCase().includes(q) ||
      req.employeeName.toLowerCase().includes(q) ||
      req.employeeId.toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'All' || req.status === statusFilter;
    const matchesDepartment = departmentFilter === 'All' || req.department === departmentFilter;
    const matchesPaymentType = paymentTypeFilter === 'All' || req.paymentType === paymentTypeFilter;
    return matchesQuery && matchesStatus && matchesDepartment && matchesPaymentType;
  });

  const handleExport = () => {
    const csv = [
      ['Request No', 'Employee Name', 'Employee ID', 'Amount', 'Currency', 'Payment Type', 'Date', 'Status', 'Department'],
      ...filteredRequests.map((r) => [
        r.requestNo,
        r.employeeName,
        r.employeeId,
        r.amount,
        r.currency,
        r.paymentType,
        r.requestDate,
        r.status,
        r.department,
      ]),
    ]
      .map((row) => row.join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'employee-payment-requests.csv';
    a.click();
  };

  const totalAmount = filteredRequests.reduce((sum, r) => sum + r.amount, 0);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">
            Employee Payment Request
          </h1>
          <p className="text-slate-600 dark:text-slate-400">
            Manage and approve employee payment requests including advances, bonuses, and reimbursements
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
              <User className="w-8 h-8 text-slate-400" />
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
              <User className="w-8 h-8 text-slate-400" />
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
                placeholder="Search by request #, employee name, or ID..."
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

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-3">
                  Payment Type
                </label>
                <div className="flex flex-wrap gap-2">
                  {['All', ...paymentTypes].map((type) => (
                    <button
                      key={type}
                      onClick={() => setPaymentTypeFilter(type)}
                      className={`px-4 py-2 rounded-lg font-medium transition-colors text-sm ${
                        paymentTypeFilter === type
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'
                      }`}
                    >
                      {type}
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
                    Employee
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Amount
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Payment Type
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
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div>
                            <p className="text-sm font-medium text-slate-900 dark:text-white">
                              {request.employeeName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {request.employeeId}
                            </p>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900 dark:text-white">
                          {request.amount.toLocaleString()} {request.currency}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600 dark:text-slate-400">
                          {request.paymentType}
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
                                    Department
                                  </p>
                                  <p className="text-sm text-slate-900 dark:text-white mt-1">
                                    {request.department}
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
                                <div>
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

export default EmployeePaymentRequest;
