// frontend/src/features/dashboard/Dashboard.tsx
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '@/lib/api';
import {
  Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  AlertCircle, ArrowDownLeft, ArrowRight, ArrowUpRight, Banknote, BriefcaseBusiness,
  CheckCircle2, Clock3, CreditCard, Download, FileSpreadsheet, FileText, Layers,
  Plus, ReceiptText, RefreshCw, Scale, TrendingDown, TrendingUp, Wallet,
} from 'lucide-react';

type Period = '6M' | 'YTD';

interface SeriesPoint { ym: string; month: string; year: number; revenue: number; expenses: number; cash: number }
interface Bucket { key: string; label: string; amount: number; percent: number }
interface Recent {
  id: number; ref: string; description: string; category: string; date: string;
  amount: number; status: 'Posted' | 'Pending'; direction: 'in' | 'out' | 'journal';
}
interface Summary {
  asOf: string; currency: string; warnings: string[]; user: { name: string | null };
  cash: { total: number; cashTotal: number; bankTotal: number; accountCount: number; changePct: number | null } | null;
  metrics: {
    revenue: { value: number; changePct: number | null; voucherCount: number };
    receivable: { value: number; changePct: number | null; ledgers: number };
    payable: { value: number; changePct: number | null; openBills: number };
    netIncome: { value: number; changePct: number | null; marginPct: number };
  };
  series: SeriesPoint[];
  payablesAging: { total: number; openCount: number; over60Count: number; buckets: Bucket[] } | null;
  recent: Recent[];
  attention: {
    pendingPayments: { count: number; amount: number } | null;
    draftJournals: number;
    fiscalPeriod: { name: string; endDate: string; daysLeft: number | null } | null;
  };
}

// ── formatting ───────────────────────────────────────────────────────────────
const compact = (v: number, cur?: string) => {
  const a = Math.abs(v);
  const s = v < 0 ? '−' : '';
  const p = cur ? `${cur} ` : '';
  if (a >= 1e9) return `${s}${p}${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}${p}${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${s}${p}${(a / 1e3).toFixed(1)}K`;
  return `${s}${p}${a.toFixed(0)}`;
};

const full = (v: number) => Math.round(v).toLocaleString('en-IN');

const shortDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((t.getTime() - d.getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yest';
  return new Intl.DateTimeFormat('en', { day: '2-digit', month: 'short' }).format(d);
};

const AGING_COLORS = ['bg-emerald-500', 'bg-sky-500', 'bg-amber-400', 'bg-rose-500'];

const TrendPill: React.FC<{ val: number | null; upIsGood: boolean }> = ({ val, upIsGood }) => {
  if (val === null) return <span className="font-mono text-[10px] text-slate-400">—</span>;
  const up = val >= 0;
  const good = up === upIsGood;
  return (
    <span className={`inline-flex items-center gap-0.5 rounded px-1 py-0.2 font-mono text-[10px] font-semibold tabular-nums ${
      good
        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400'
        : 'bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-400'
    }`}>
      {up ? <TrendingUp className="h-2.5 w-2.5" /> : <TrendingDown className="h-2.5 w-2.5" />}
      {Math.abs(val).toFixed(1)}%
    </span>
  );
};

const Skeleton: React.FC = () => (
  <div className="animate-pulse space-y-2.5 p-3">
    <div className="h-9 rounded-lg bg-slate-200/80 dark:bg-slate-800" />
    <div className="h-24 rounded-lg bg-slate-200/80 dark:bg-slate-800" />
    <div className="grid gap-2.5 lg:grid-cols-12">
      <div className="h-72 rounded-lg bg-slate-200/80 dark:bg-slate-800 lg:col-span-7" />
      <div className="h-72 rounded-lg bg-slate-200/80 dark:bg-slate-800 lg:col-span-5" />
    </div>
  </div>
);

const Dashboard: React.FC = () => {
  const [period, setPeriod] = useState<Period>('6M');
  const [showCashLine, setShowCashLine] = useState(false);
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
    force ? setRefreshing(true) : setLoading(true);
    setError(null);
    try {
      const r = await api.get('/dashboard/summary', { params: force ? { refresh: true } : {} });
      setData(r.data.data);
    } catch (e: any) {
      setError(e?.response?.data?.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Smart unit scaling: uses K (thousands) if max P&L bar < 1M so bars never look tiny
  const { chartData, unitLabel, divisor } = useMemo(() => {
    if (!data) return { chartData: [], unitLabel: 'M', divisor: 1e6 };
    const rows = period === '6M'
      ? data.series.slice(-6)
      : data.series.filter((p) => p.year === new Date().getFullYear());

    const maxPnl = Math.max(0, ...rows.flatMap((r) => [Math.abs(r.revenue), Math.abs(r.expenses)]));
    const useK = maxPnl > 0 && maxPnl < 1_000_000;
    const div = useK ? 1e3 : 1e6;

    return {
      unitLabel: useK ? 'K' : 'M',
      divisor: div,
      chartData: rows.map((p) => ({
        month: p.month,
        revenue: +(p.revenue / div).toFixed(2),
        expenses: +(p.expenses / div).toFixed(2),
        cash: +(p.cash / 1e6).toFixed(2), // cash always in M
      })),
    };
  }, [data, period]);

  const exportCsv = () => {
    if (!data) return;
    const m = data.metrics;
    const rows = [
      ['Metric', `Value (${data.currency})`],
      ['As of', data.asOf],
      ['Net Liquidity', data.cash?.total ?? ''],
      ['Bank Balance', data.cash?.bankTotal ?? ''],
      ['Cash in Hand', data.cash?.cashTotal ?? ''],
      ['MTD Revenue', m.revenue.value],
      ['MTD Net Income', m.netIncome.value],
      ['Accounts Receivable', m.receivable.value],
      ['Accounts Payable', m.payable.value],
    ];
    const csv = rows.map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url; a.download = `alchem-ledger-${data.asOf}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <Skeleton />;
  if (error || !data) {
    return (
      <div className="m-4 rounded-lg border border-rose-200 bg-rose-50 p-4 text-center text-xs text-rose-800">
        {error ?? 'No data'} — <button onClick={() => load()} className="font-bold underline">Retry</button>
      </div>
    );
  }

  const cur = data.currency;
  const m = data.metrics;
  const aging = data.payablesAging;
  const att = data.attention;

  return (
    <div className="mx-auto max-w-[1680px] space-y-2.5 p-3">
      {/* ── 1. Ultra-Slim Control Strip (36px) ────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-800 dark:bg-slate-950">
        <div className="flex items-center gap-2.5 text-xs">
          <span className="font-bold text-slate-900 dark:text-white">Ledger Summary</span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span className="font-mono text-[11px] text-slate-500">As of {data.asOf}</span>
          {att.fiscalPeriod?.daysLeft !== null && att.fiscalPeriod?.daysLeft !== undefined && (
            <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#2A4A97] dark:bg-blue-950 dark:text-blue-300">
              {att.fiscalPeriod.daysLeft < 0 ? `${-att.fiscalPeriod.daysLeft}d overdue` : `${att.fiscalPeriod.daysLeft}d to close`}
            </span>
          )}
          {data.warnings.length > 0 && (
            <span
              title={`Degraded modules: ${data.warnings.join(', ')}`}
              className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
            >
              <AlertCircle className="h-3 w-3" /> {data.warnings.length} warning
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Quick Report Tabs inline */}
          <div className="mr-1 hidden items-center gap-1 xl:flex">
            {[
              { label: 'Trial Balance', to: '/accounting/reports/trial-balance' },
              { label: 'P&L', to: '/accounting/reports/profit-loss' },
              { label: 'Balance Sheet', to: '/accounting/reports/balance-sheet' },
              { label: 'Cash Flow', to: '/accounting/reports/cash-flow' },
            ].map((r) => (
              <Link
                key={r.to}
                to={r.to}
                className="rounded px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-[#2A4A97] dark:text-slate-400 dark:hover:bg-slate-900"
              >
                {r.label}
              </Link>
            ))}
          </div>

          <div className="inline-flex rounded-md bg-slate-100 p-0.5 dark:bg-slate-900">
            {(['6M', 'YTD'] as Period[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold transition ${
                  period === p
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => load(true)}
            disabled={refreshing}
            title="Refresh"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:text-slate-300"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={exportCsv}
            title="Export CSV"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-200"
          >
            <Download className="h-3 w-3" /> CSV
          </button>

          <Link
            to="/accounting/vouchers/new"
            className="inline-flex h-7 items-center gap-1 rounded-md bg-[#2A4A97] px-2.5 text-[11px] font-semibold text-white hover:bg-[#1e3775]"
          >
            <Plus className="h-3 w-3" /> Voucher
          </Link>
        </div>
      </div>

      {/* ── 2. Unified 5-Column Financial Ticker Strip (Zero Wasted Space) ─── */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950 sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-5">
        {/* Cell 1: Net Cash & Bank (replaces giant empty blue box) */}
        <Link to="/accounting/reports/cash-flow" className="group block border-l-4 border-l-[#2A4A97] p-3 transition hover:bg-slate-50/80 dark:hover:bg-slate-900/40">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <Wallet className="h-3 w-3 text-[#2A4A97]" /> Net Liquidity
            </span>
            <TrendPill val={data.cash?.changePct ?? null} upIsGood />
          </div>
          <p className={`mt-1 font-mono text-lg font-bold tracking-tight tabular-nums ${
            (data.cash?.total ?? 0) < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
          }`}>
            {data.cash ? compact(data.cash.total, cur) : '—'}
          </p>
          {data.cash && (
            <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-500 tabular-nums">
              <span>Bank: <strong className="text-slate-700 dark:text-slate-300">{compact(data.cash.bankTotal)}</strong></span>
              <span>Cash: <strong className="text-emerald-700 dark:text-emerald-400">{compact(data.cash.cashTotal)}</strong></span>
            </div>
          )}
        </Link>

        {/* Cell 2: Revenue MTD */}
        <Link to="/accounting/reports/profit-loss" className="group block border-l-4 border-l-blue-500 p-3 transition hover:bg-slate-50/80 dark:hover:bg-slate-900/40 xl:border-l-0">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <Banknote className="h-3 w-3 text-blue-600" /> Revenue (MTD)
            </span>
            <TrendPill val={m.revenue.changePct} upIsGood />
          </div>
          <p className="mt-1 font-mono text-lg font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
            {compact(m.revenue.value, cur)}
          </p>
          <p className="mt-1 text-[10px] text-slate-400">{m.revenue.voucherCount} posted income vouchers</p>
        </Link>

        {/* Cell 3: Net Income MTD */}
        <Link to="/accounting/reports/profit-loss" className="group block border-l-4 border-l-emerald-500 p-3 transition hover:bg-slate-50/80 dark:hover:bg-slate-900/40 xl:border-l-0">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <TrendingUp className="h-3 w-3 text-emerald-600" /> Net Income
            </span>
            <TrendPill val={m.netIncome.changePct} upIsGood />
          </div>
          <p className="mt-1 font-mono text-lg font-bold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-400">
            {compact(m.netIncome.value, cur)}
          </p>
          <p className="mt-1 font-mono text-[10px] text-slate-400">{m.netIncome.marginPct}% profit margin</p>
        </Link>

        {/* Cell 4: Accounts Receivable */}
        <Link to="/accounting/reports/balance-sheet" className="group block border-l-4 border-l-violet-500 p-3 transition hover:bg-slate-50/80 dark:hover:bg-slate-900/40 xl:border-l-0">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <ArrowDownLeft className="h-3 w-3 text-violet-600" /> Receivables
            </span>
            <TrendPill val={m.receivable.changePct} upIsGood={false} />
          </div>
          <p className="mt-1 font-mono text-lg font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
            {compact(m.receivable.value, cur)}
          </p>
          <p className="mt-1 text-[10px] text-slate-400">{m.receivable.ledgers} customer ledgers open</p>
        </Link>

        {/* Cell 5: Accounts Payable */}
        <Link to="/payables/payments" className="group block border-l-4 border-l-amber-500 p-3 transition hover:bg-slate-50/80 dark:hover:bg-slate-900/40 xl:border-l-0">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <CreditCard className="h-3 w-3 text-amber-600" /> Payables
            </span>
            <TrendPill val={m.payable.changePct} upIsGood={false} />
          </div>
          <p className="mt-1 font-mono text-lg font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
            {compact(m.payable.value, cur)}
          </p>
          <p className="mt-1 text-[10px] text-slate-400">{m.payable.openBills} supplier bills open</p>
        </Link>
      </section>

      {/* ── 3. Main 12-Column Analytical & Ledger Workspace ───────────────── */}
      <section className="grid gap-2.5 lg:grid-cols-12">
        {/* LEFT (7 cols): Auto-Scaled Chart + Payables Aging Bar */}
        <div className="flex flex-col gap-2.5 lg:col-span-7">
          {/* Chart Panel */}
          <article className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100">
                  Income vs. Expense
                </h2>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-slate-900">
                  {cur} ({unitLabel})
                </span>
              </div>

              <div className="flex items-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                  <span className="h-2 w-2 rounded-xs bg-[#2A4A97]" /> Revenue
                </span>
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                  <span className="h-2 w-2 rounded-xs bg-rose-400" /> Expenses
                </span>
                <button
                  type="button"
                  onClick={() => setShowCashLine((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold transition ${
                    showCashLine
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-800'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Cash Overlay (M)
                </button>
              </div>
            </div>

            <div className="mt-2 h-48 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} barGap={4} margin={{ top: 6, right: showCashLine ? -12 : 4, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.6} />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 11 }} />
                  <YAxis yAxisId="pnl" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 10 }} />
                  {showCashLine && (
                    <YAxis yAxisId="cash" orientation="right" axisLine={false} tickLine={false} tick={{ fill: '#10b981', fontSize: 10 }} />
                  )}
                  <Tooltip
                    contentStyle={{ borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 11, padding: '6px 10px' }}
                    formatter={(v, name) => [
                      name === 'Cash (M)' ? `${cur} ${Number(v).toLocaleString()}M` : `${cur} ${Number(v).toLocaleString()}${unitLabel}`,
                      String(name),
                    ]}
                  />
                  <Bar yAxisId="pnl" dataKey="revenue" name="Revenue" fill="#2A4A97" radius={[3, 3, 0, 0]} maxBarSize={24} />
                  <Bar yAxisId="pnl" dataKey="expenses" name="Expenses" fill="#fb7185" radius={[3, 3, 0, 0]} maxBarSize={24} />
                  {showCashLine && (
                    <Line yAxisId="cash" type="monotone" dataKey="cash" name="Cash (M)" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </article>

          {/* Compact Horizontal Payables Aging + Action Queue Row */}
          <div className="grid gap-2.5 sm:grid-cols-12">
            {/* Payables Aging (7 cols) */}
            <article className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950 sm:col-span-7">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100">Payables Aging</h2>
                  {aging && (
                    <span className="font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {compact(aging.total, cur)} ({aging.openCount})
                    </span>
                  )}
                </div>
                <Link to="/payables/payments" className="text-[11px] font-semibold text-[#2A4A97] hover:underline dark:text-blue-400">
                  Settle →
                </Link>
              </div>

              {aging ? (
                <>
                  <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    {aging.buckets.map((b, i) => (
                      <div key={b.key} className={AGING_COLORS[i]} style={{ width: `${b.percent}%` }} />
                    ))}
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                    {aging.buckets.map((b, i) => (
                      <div key={b.key} className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-slate-500">
                          <span className={`h-2 w-2 rounded-full ${AGING_COLORS[i]}`} />
                          {b.label}
                        </span>
                        <span className="font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                          {compact(b.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="mt-3 text-[11px] text-slate-400">Aging data unavailable.</p>
              )}
            </article>

            {/* Pending Tasks & Quick Desks (5 cols) */}
            <article className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950 sm:col-span-5">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100">Work Queue</h2>
              <div className="mt-2 space-y-1.5 text-[11px]">
                {att.pendingPayments && (
                  <Link
                    to="/payables/payments"
                    className="flex items-center justify-between rounded bg-amber-50/80 px-2 py-1.5 font-medium text-amber-900 hover:bg-amber-100/70 dark:bg-amber-950/30 dark:text-amber-300"
                  >
                    <span className="flex items-center gap-1.5">
                      <BriefcaseBusiness className="h-3 w-3" /> Pending Pay ({att.pendingPayments.count})
                    </span>
                    <span className="font-mono font-bold tabular-nums">{compact(att.pendingPayments.amount)}</span>
                  </Link>
                )}
                <Link
                  to="/accounting/vouchers"
                  className="flex items-center justify-between rounded bg-slate-100/80 px-2 py-1.5 font-medium text-slate-700 hover:bg-slate-200/70 dark:bg-slate-900 dark:text-slate-300"
                >
                  <span className="flex items-center gap-1.5">
                    <ReceiptText className="h-3 w-3 text-violet-600" /> Draft Vouchers
                  </span>
                  <span className="font-mono font-bold tabular-nums">{att.draftJournals}</span>
                </Link>
                <Link
                  to="/cashier/cash-desk"
                  className="flex items-center justify-between rounded border border-slate-200 px-2 py-1.5 font-semibold text-[#2A4A97] hover:bg-blue-50/50 dark:border-slate-800 dark:text-blue-400"
                >
                  <span className="flex items-center gap-1.5">
                    <Wallet className="h-3 w-3" /> Open Cash Desk
                  </span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </article>
          </div>
        </div>

        {/* RIGHT (5 cols): High-Density Recent Vouchers Feed */}
        <article className="flex flex-col justify-between overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2.5 dark:border-slate-800">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100">
                Recent Vouchers
              </h2>
              <Link to="/accounting/vouchers" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2A4A97] hover:underline dark:text-blue-400">
                Ledger <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {data.recent.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">No vouchers found.</p>
              ) : (
                data.recent.slice(0, 7).map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs transition hover:bg-slate-50 dark:hover:bg-slate-900/40">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded ${
                        t.direction === 'in'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400'
                          : t.direction === 'out'
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-400'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}>
                        {t.direction === 'in' ? <ArrowDownLeft className="h-3 w-3" /> : t.direction === 'out' ? <ArrowUpRight className="h-3 w-3" /> : <FileText className="h-3 w-3" />}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800 dark:text-slate-100">{t.description}</p>
                        <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400">
                          <span>{t.ref}</span>
                          <span>·</span>
                          <span>{shortDate(t.date)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className={`font-mono text-xs font-bold tabular-nums ${
                        t.direction === 'in' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-100'
                      }`}>
                        {t.direction === 'in' ? '+' : t.direction === 'out' ? '−' : ''}{full(t.amount)}
                      </p>
                      <span className={`inline-flex items-center gap-0.5 text-[10px] font-medium ${
                        t.status === 'Pending' ? 'text-amber-600' : 'text-emerald-600'
                      }`}>
                        {t.status === 'Pending' ? <Clock3 className="h-2.5 w-2.5" /> : <CheckCircle2 className="h-2.5 w-2.5" />}
                        {t.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Bottom Report Quick-Bar */}
          <div className="grid grid-cols-3 divide-x divide-slate-200 border-t border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
            <Link to="/accounting/reports/trial-balance" className="flex items-center justify-center gap-1 py-2 hover:bg-white hover:text-[#2A4A97] dark:hover:bg-slate-950">
              <Scale className="h-3 w-3" /> Trial Bal
            </Link>
            <Link to="/accounting/reports/profit-loss" className="flex items-center justify-center gap-1 py-2 hover:bg-white hover:text-[#2A4A97] dark:hover:bg-slate-950">
              <FileSpreadsheet className="h-3 w-3" /> P&amp;L
            </Link>
            <Link to="/accounting/reports/balance-sheet" className="flex items-center justify-center gap-1 py-2 hover:bg-white hover:text-[#2A4A97] dark:hover:bg-slate-950">
              <Layers className="h-3 w-3" /> Bal Sheet
            </Link>
          </div>
        </article>
      </section>
    </div>
  );
};

export default Dashboard;