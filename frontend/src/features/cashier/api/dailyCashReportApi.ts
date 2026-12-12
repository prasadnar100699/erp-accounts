import api from '@/lib/api';

export interface DailyCashReportRow {
  id: string;
  reportNo: string;
  handoverId: string;
  handoverNo: string;
  companyKey: number;
  reportDate: string;
  cashierKey: number;
  cashierName: string;
  handedOverToName: string;
  openingCash: number;
  cashReceived: number;
  cashPaid: number;
  actualCash: number;
  handoverAmount: number;
  cashDifference: number;
  currencyCode: string;
  status: 'GENERATED' | 'CANCELLED';
  generatedAt: string;
}

export interface DailyCashReportLine {
  id: string;
  cashTransactionId: string;
  direction: 'IN' | 'OUT';
  sourceType: string;
  sourceId: string | number | null;
  sourceRef: string | null;
  transactionDate: string;
  amount: number;
  currencyCode: string;
  narration: string | null;
  receiverName: string | null;
  voucherNumber: string | null;
  paymentModeName: string | null;
}

export interface DailyCashReportDetail extends Record<string, any> {
  id: string;
  report_no: string;
  report_date: string;
  handover_no: string;
  cashier_name: string;
  handed_over_to_name: string;
  opening_cash: number;
  cash_received: number;
  cash_paid: number;
  actual_cash: number;
  handover_amount: number;
  cash_difference: number;
  status: 'GENERATED' | 'CANCELLED';
  qty_100: number;
  qty_500: number;
  qty_1000: number;
  qty_2000: number;
  qty_5000: number;
  qty_10000: number;
  handover_remarks: string | null;
  cancel_reason: string | null;
  lines: DailyCashReportLine[];
}

const BASE = '/daily-cash-report/handovers';
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const assertYmd = (field: 'fromDate' | 'toDate', value?: string) => {
  if (value && !DATE_PATTERN.test(value)) {
    throw new Error(`${field} must be YYYY-MM-DD`);
  }
  return value;
};

export async function fetchDailyCashReports(params: {
  companyKey: number;
  fromDate?: string;
  toDate?: string;
  cashierKey?: number;
  status?: 'GENERATED' | 'CANCELLED';
  page?: number;
  limit?: number;
}) {
  const query = {
    ...params,
    ...(params.fromDate ? { fromDate: assertYmd('fromDate', params.fromDate) } : {}),
    ...(params.toDate ? { toDate: assertYmd('toDate', params.toDate) } : {}),
  };
  const { data } = await api.get(BASE, { params: query });
  return data as {
    success: boolean;
    data: DailyCashReportRow[];
    total: number;
    page: number;
    limit: number;
  };
}

export async function fetchDailyCashReport(id: string) {
  const { data } = await api.get(`${BASE}/${id}`);
  return data.data as DailyCashReportDetail;
}

export async function printDailyCashReportPdf(id: string) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) throw new Error('Allow pop-ups to view or print the report.');
  try {
    const { data } = await api.get<Blob>(`${BASE}/${id}/pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
    printWindow.location.href = url;
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    printWindow.close();
    throw error;
  }
}


export interface DailyCashDepartmentRow {
  departmentId: number;
  department: string;
  cashInHand: number;
  mplus: number;
  creditNote: number;
  creditSaleAmount?: number;
}

export interface DailyCashDepartmentSection {
  rows: DailyCashDepartmentRow[];
  totals: {
    cashInHand: number;
    mplus: number;
    creditNote: number;
    totalSaleCash: number;
    creditSaleAmount?: number;
  };
}

export interface DailyCashOtherReceipt {
  id: number;
  date: string;
  type: string;
  reference: string;
  receivedFrom: string;
  description: string;
  mode: 'CASH' | 'WALLET' | 'BANK';
  amount: number;
}

export interface DailyCashSalesReceiptRow {
  id: number;
  date: string;
  invoiceNo: string;
  receiptNo: string;
  receivedFrom: string;
  paymentMode: 'Cash' | 'IBB M Plus';
  amount: number;
  currencyCode: string;
}

export interface DailyCashSalesReceiptSummary {
  rows: DailyCashSalesReceiptRow[];
  totals: {
    cash: number;
    ibbMPlus: number;
    total: number;
    count: number;
    cashCount: number;
    ibbMPlusCount: number;
  };
}

export interface DailyCashExpenseRow {
  id: number;
  date: string;
  type: string;
  party: string;
  expenseName?: string;
  description: string;
  amount: number;
  approvedBy: string;
  receiptNo: string;
  hasBill: boolean;
  attachments?: Array<{ documentKey: number; fileName: string }>;
}

export interface DailyCashExpenseGroup {
  key: string;
  label: string;
  rows: DailyCashExpenseRow[];
  total: number;
}

export interface DailyCashFlowReport {
  range: { fromDate: string; toDate: string };
  cashSales: DailyCashDepartmentSection;
  creditSales: DailyCashDepartmentSection;
  cashSalesReceipts: DailyCashSalesReceiptSummary;
  otherCashReceived: { rows: DailyCashOtherReceipt[]; total: number };
  expenses: {
    groups: DailyCashExpenseGroup[];
    total: number;
    withBills: number;
    withoutBills: number;
  };
  cashSummary: {
    openingCashBalance: number;
    netTotalSalesCash: number;
    otherCashReceived: number;
    totalCashCollected: number;
    totalExpenses: number;
    cashAfterExpenses: number;
  };
  warnings: string[];
}

export async function fetchDailyCashFlowReport(params: {
  companyKey: number;
  fromDate: string;
  toDate: string;
}) {
  const query = {
    ...params,
    fromDate: assertYmd('fromDate', params.fromDate),
    toDate: assertYmd('toDate', params.toDate),
  };
  if (query.fromDate > query.toDate) {
    throw new Error('From Date cannot be later than To Date.');
  }
  const { data } = await api.get('/daily-cash-report', { params: query });
  return data.data as DailyCashFlowReport;
}


export async function printDailyCashFlowReport(params: { companyKey: number; fromDate: string; toDate: string }) {
  const win = window.open('', '_blank');
  if (!win) throw new Error('Allow pop-ups to view or print the report.');
  try {
    const { data } = await api.get('/daily-cash-report/print', { params, responseType: 'blob' });
    const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
    win.location.href = url;
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) { win.close(); throw error; }
}

export async function openDailyCashExpenseAttachment(documentKey: number) {
  const win = window.open('', '_blank');
  if (!win) throw new Error('Allow pop-ups to view the attachment.');
  try {
    const { data } = await api.get(`/employee-expense/attachments/${documentKey}/download`, { responseType: 'blob' });
    const url = URL.createObjectURL(data);
    win.location.href = url;
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) { win.close(); throw error; }
}
