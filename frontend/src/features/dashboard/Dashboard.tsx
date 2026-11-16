import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  CreditCard,
  Download,
  FileText,
  Landmark,
  Plus,
  ReceiptText,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';

type Period = '6 months' | 'Year to date';

const MONTHLY_DATA = [
  { month: 'Jan', revenue: 528, expenses: 396, cash: 910 },
  { month: 'Feb', revenue: 572, expenses: 418, cash: 945 },
  { month: 'Mar', revenue: 548, expenses: 405, cash: 925 },
  { month: 'Apr', revenue: 630, expenses: 447, cash: 1002 },
  { month: 'May', revenue: 684, expenses: 482, cash: 1048 },
  { month: 'Jun', revenue: 652, expenses: 461, cash: 1031 },
  { month: 'Jul', revenue: 721, expenses: 494, cash: 1094 },
  { month: 'Aug', revenue: 706, expenses: 512, cash: 1078 },
  { month: 'Sep', revenue: 758, expenses: 526, cash: 1142 },
  { month: 'Oct', revenue: 792, expenses: 548, cash: 1198 },
  { month: 'Nov', revenue: 825, expenses: 566, cash: 1284 },
];

const TRANSACTIONS = [
  {
    ref: 'RC-1048',
    description: 'Kivu Retail Group',
    category: 'Customer receipt',
    date: 'Today, 10:42 AM',
    amount: '+ 12,450,000',
    status: 'Completed',
    direction: 'in',
  },
  {
    ref: 'AP-2281',
    description: 'East Africa Supplies',
    category: 'Supplier payment',
    date: 'Today, 9:18 AM',
    amount: '− 8,200,000',
    status: 'Completed',
    direction: 'out',
  },
  {
    ref: 'JV-0136',
    description: 'November accrual adjustment',
    category: 'Journal voucher',
    date: 'Yesterday',
    amount: '− 3,600,000',
    status: 'Pending',
    direction: 'journal',
  },
  {
    ref: 'SI-7022',
    description: 'Musanze Wholesale',
    category: 'Sales invoice',
    date: 'Yesterday',
    amount: '+ 6,780,000',
    status: 'Posted',
    direction: 'in',
  },
];

const formatDate = () =>
  new Intl.DateTimeFormat('en', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
};

const MetricCard: React.FC<{
  label: string;
  value: string;
  note: string;
  change: string;
  positive: boolean;
  icon: React.ReactNode;
  iconClass: string;
}> = ({ label, value, note, change, positive, icon, iconClass }) => (
  <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-950">
    <div className="flex items-start justify-between gap-3">
      <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${iconClass}`}>
        {icon}
      </div>
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
          positive
            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
            : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
        }`}
      >
        {positive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
        {change}
      </span>
    </div>
    <p className="mt-4 text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
    <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{value}</p>
    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{note}</p>
  </article>
);

const PanelHeading: React.FC<{
  title: string;
  detail?: string;
  action?: React.ReactNode;
}> = ({ title, detail, action }) => (
  <div className="flex items-start justify-between gap-4">
    <div>
      <h2 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h2>
      {detail && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p>}
    </div>
    {action}
  </div>
);

const Dashboard: React.FC = () => {
  const [period, setPeriod] = useState<Period>('6 months');
  const chartData = period === '6 months' ? MONTHLY_DATA.slice(-6) : MONTHLY_DATA;

  const exportSample = () => {
    const rows = [
      ['Metric', 'Sample value'],
      ['Cash and bank balance', '1284500000'],
      ['Accounts receivable', '386400000'],
      ['Accounts payable', '241800000'],
      ['Month-to-date revenue', '824600000'],
      ['Month-to-date net income', '168200000'],
    ];
    const csv = rows.map((row) => row.map((value) => `"${value}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'alchem-dashboard-sample.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto min-h-full max-w-[1600px] space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              Sample workspace
            </span>
            <span className="text-xs text-slate-400">{formatDate()}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
            {getGreeting()}, Alex
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Here&apos;s what&apos;s happening across your finances.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              aria-label="Dashboard reporting period"
              value={period}
              onChange={(event) => setPeriod(event.target.value as Period)}
              className="h-10 appearance-none rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-9 text-sm font-medium text-slate-700 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:focus:ring-blue-950"
            >
              <option>6 months</option>
              <option>Year to date</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          </label>
          <button
            type="button"
            onClick={exportSample}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4" />
            Export sample
          </button>
          <Link
            to="/accounting/vouchers/new"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2A4A97] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#213c7d]"
          >
            <Plus className="h-4 w-4" />
            New journal
          </Link>
        </div>
      </header>

      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#172957] via-[#223f82] to-[#3157a4] p-6 text-white shadow-lg shadow-blue-950/10 sm:p-8">
        <div className="pointer-events-none absolute -right-20 -top-32 h-80 w-80 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-8 -top-20 h-56 w-56 rounded-full border border-white/10" />
        <div className="relative grid gap-8 lg:grid-cols-[1fr_1.15fr] lg:items-center">
          <div>
            <div className="flex items-center gap-2 text-blue-100">
              <Wallet className="h-4 w-4" />
              <span className="text-sm font-medium">Cash &amp; bank balance</span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-100">
                Mock data
              </span>
            </div>
            <p className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">BIF 1.28B</p>
            <p className="mt-2 flex items-center gap-2 text-sm text-blue-100">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-1 font-semibold text-emerald-200">
                <ArrowUpRight className="h-3.5 w-3.5" />
                8.4%
              </span>
              versus last month
            </p>
            <div className="mt-7 flex flex-wrap gap-x-8 gap-y-3 border-t border-white/15 pt-5">
              <div>
                <p className="text-xs text-blue-200">Available</p>
                <p className="mt-1 text-sm font-semibold">BIF 1.19B</p>
              </div>
              <div>
                <p className="text-xs text-blue-200">In transit</p>
                <p className="mt-1 text-sm font-semibold">BIF 94.5M</p>
              </div>
              <div>
                <p className="text-xs text-blue-200">Accounts</p>
                <p className="mt-1 text-sm font-semibold">6 active</p>
              </div>
            </div>
          </div>
          <div className="h-44 min-w-0 lg:h-52">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-medium text-blue-100">Cash position trend</p>
              <span className="text-xs text-blue-200">BIF · millions</span>
            </div>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="cashArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#bfdbfe" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#bfdbfe" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="month" hide />
                <YAxis hide domain={['dataMin - 80', 'dataMax + 40']} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid rgba(255,255,255,.15)',
                    background: '#172957',
                    color: '#fff',
                    fontSize: 12,
                  }}
                  formatter={(value) => [`BIF ${Number(value).toLocaleString()}M`, 'Cash balance']}
                  labelStyle={{ color: '#bfdbfe' }}
                />
                <Area
                  type="monotone"
                  dataKey="cash"
                  stroke="#bfdbfe"
                  strokeWidth={3}
                  fill="url(#cashArea)"
                  activeDot={{ r: 5, fill: '#fff', stroke: '#93c5fd', strokeWidth: 3 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section aria-label="Financial metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Revenue this month"
          value="BIF 824.6M"
          note="Across 146 posted invoices"
          change="12.8%"
          positive
          icon={<CircleDollarSign className="h-5 w-5" />}
          iconClass="bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300"
        />
        <MetricCard
          label="Accounts receivable"
          value="BIF 386.4M"
          note="18 open customer invoices"
          change="4.2%"
          positive
          icon={<ArrowDownLeft className="h-5 w-5" />}
          iconClass="bg-violet-50 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300"
        />
        <MetricCard
          label="Accounts payable"
          value="BIF 241.8M"
          note="12 supplier bills outstanding"
          change="2.6%"
          positive={false}
          icon={<CreditCard className="h-5 w-5" />}
          iconClass="bg-amber-50 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300"
        />
        <MetricCard
          label="Net income this month"
          value="BIF 168.2M"
          note="20.4% net profit margin"
          change="6.1%"
          positive
          icon={<TrendingUp className="h-5 w-5" />}
          iconClass="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
        />
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.65fr_1fr]">
        <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-6">
          <PanelHeading
            title="Revenue & expenses"
            detail="Monthly performance · BIF millions"
            action={
              <div className="hidden items-center gap-4 sm:flex">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                  Revenue
                </span>
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span className="h-2.5 w-2.5 rounded-full bg-violet-300" />
                  Expenses
                </span>
              </div>
            }
          />
          <div className="mt-5 h-64 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} barGap={8} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="#e8edf5" />
                <XAxis
                  dataKey="month"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  dy={8}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickFormatter={(value) => `${value}`}
                />
                <Tooltip
                  cursor={{ fill: '#f1f5f9', opacity: 0.6 }}
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                  formatter={(value) => [`${Number(value).toLocaleString()}M`, 'BIF millions']}
                  labelStyle={{ color: '#334155', fontWeight: 600 }}
                />
                <Bar dataKey="revenue" name="Revenue" fill="#3157a4" radius={[5, 5, 0, 0]} maxBarSize={24} />
                <Bar dataKey="expenses" name="Expenses" fill="#b9c9eb" radius={[5, 5, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex items-center justify-center gap-5 sm:hidden">
            <span className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-700" /> Revenue
            </span>
            <span className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="h-2.5 w-2.5 rounded-full bg-violet-300" /> Expenses
            </span>
          </div>
        </article>

        <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-6">
          <PanelHeading
            title="Receivables aging"
            detail="BIF 386.4M outstanding"
            action={
              <Link
                to="/receivables/aging"
                className="text-xs font-semibold text-[#2A4A97] hover:underline dark:text-blue-300"
              >
                View aging
              </Link>
            }
          />
          <div className="mt-6 flex h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="w-[48%] bg-emerald-500" title="Current" />
            <div className="w-[24%] bg-blue-500" title="1–30 days" />
            <div className="w-[15%] bg-amber-400" title="31–60 days" />
            <div className="w-[8%] bg-orange-500" title="61–90 days" />
            <div className="w-[5%] bg-rose-500" title="90+ days" />
          </div>
          <div className="mt-5 space-y-3">
            {[
              { label: 'Current', amount: 'BIF 185.5M', percent: '48%', color: 'bg-emerald-500' },
              { label: '1–30 days', amount: 'BIF 92.7M', percent: '24%', color: 'bg-blue-500' },
              { label: '31–60 days', amount: 'BIF 57.9M', percent: '15%', color: 'bg-amber-400' },
              { label: '61–90 days', amount: 'BIF 30.9M', percent: '8%', color: 'bg-orange-500' },
              { label: '90+ days', amount: 'BIF 19.4M', percent: '5%', color: 'bg-rose-500' },
            ].map((bucket) => (
              <div key={bucket.label} className="flex items-center gap-3">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${bucket.color}`} />
                <span className="min-w-0 flex-1 text-sm text-slate-600 dark:text-slate-300">{bucket.label}</span>
                <span className="text-xs text-slate-400">{bucket.percent}</span>
                <span className="w-28 text-right text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                  {bucket.amount}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-6 flex items-start gap-3 rounded-xl bg-amber-50 p-3.5 dark:bg-amber-950/30">
            <Bell className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">Follow-up recommended</p>
              <p className="mt-0.5 text-xs leading-5 text-amber-800/80 dark:text-amber-400/80">
                5 invoices are more than 60 days overdue.
              </p>
            </div>
          </div>
        </article>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.65fr_1fr]">
        <article className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
          <div className="p-5 sm:p-6">
            <PanelHeading
              title="Recent transactions"
              detail="Latest activity across your books"
              action={
                <Link
                  to="/accounting/vouchers"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2A4A97] hover:underline dark:text-blue-300"
                >
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left">
              <thead>
                <tr className="border-y border-slate-100 bg-slate-50/70 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:border-slate-800 dark:bg-slate-900/60">
                  <th className="px-6 py-3">Transaction</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-6 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {TRANSACTIONS.map((transaction) => (
                  <tr key={transaction.ref} className="transition hover:bg-slate-50/70 dark:hover:bg-slate-900/50">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                            transaction.direction === 'in'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                              : transaction.direction === 'out'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {transaction.direction === 'in' ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : transaction.direction === 'out' ? (
                            <ArrowUpRight className="h-4 w-4" />
                          ) : (
                            <FileText className="h-4 w-4" />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                            {transaction.description}
                          </span>
                          <span className="mt-0.5 block text-xs text-slate-400">{transaction.category}</span>
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-4 font-mono text-xs font-medium text-slate-500 dark:text-slate-400">
                      {transaction.ref}
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">{transaction.date}</td>
                    <td
                      className={`px-4 py-4 text-right text-sm font-semibold tabular-nums ${
                        transaction.direction === 'out'
                          ? 'text-slate-800 dark:text-slate-100'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {transaction.amount}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          transaction.status === 'Pending'
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400'
                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                        }`}
                      >
                        {transaction.status === 'Pending' ? (
                          <Clock3 className="h-3 w-3" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                        {transaction.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <div className="space-y-5">
          <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-6">
            <PanelHeading title="Quick actions" detail="Jump back into your workflow" />
            <div className="mt-4 grid gap-2">
              {[
                { label: 'Create journal entry', detail: 'Record a manual adjustment', to: '/accounting/vouchers/new', icon: <ReceiptText className="h-4 w-4" /> },
                { label: 'Supplier payments', detail: 'Review and complete payments', to: '/payables/payments', icon: <BriefcaseBusiness className="h-4 w-4" /> },
                { label: 'Open cash desk', detail: 'Receive or pay cash', to: '/cashier/cash-desk', icon: <Wallet className="h-4 w-4" /> },
              ].map((action) => (
                <Link
                  key={action.to}
                  to={action.to}
                  className="group flex items-center gap-3 rounded-xl border border-slate-100 p-3 transition hover:border-blue-200 hover:bg-blue-50/60 dark:border-slate-800 dark:hover:border-blue-900 dark:hover:bg-blue-950/30"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition group-hover:bg-white group-hover:text-[#2A4A97] dark:bg-slate-800 dark:text-slate-300 dark:group-hover:bg-slate-900 dark:group-hover:text-blue-300">
                    {action.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{action.label}</span>
                    <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{action.detail}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-[#2A4A97] dark:group-hover:text-blue-300" />
                </Link>
              ))}
            </div>
          </article>

          <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-6">
            <PanelHeading
              title="Upcoming due dates"
              detail="Items that need your attention"
              action={<Landmark className="h-4 w-4 text-slate-400" />}
            />
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400">
                    <CreditCard className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Supplier payments</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">4 payments due this week</p>
                  </div>
                </div>
                <span className="whitespace-nowrap text-xs font-semibold text-amber-700 dark:text-amber-400">BIF 32.4M</span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                    <CalendarDays className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Month-end close</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Checklist · 7 of 10 complete</p>
                  </div>
                </div>
                <span className="whitespace-nowrap text-xs font-semibold text-slate-500 dark:text-slate-400">In 3 days</span>
              </div>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
};

export default Dashboard;
