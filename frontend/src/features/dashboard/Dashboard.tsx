// src/features/dashboard/Dashboard.tsx
import React from 'react';
import { 
  BarChart as RechartsBarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell 
} from 'recharts';
import { TrendingUp, TrendingDown, DollarSign, Wallet, AlertCircle, RefreshCw } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';  

const AGING_DATA = [
  { name: 'Current', value: 850000, color: '#3b82f6' },
  { name: '1-30 Days', value: 240000, color: '#60a5fa' },
  { name: '31-60 Days', value: 120000, color: '#f59e0b' },
  { name: '61-90 Days', value: 45000, color: '#fbbf24' },
  { name: '90+ Days', value: 15000, color: '#ef4444' },
];

const KPICard: React.FC<{ 
  label: string; 
  value: string; 
  subValue?: string; 
  icon: React.ReactNode; 
  trend?: string; 
  trendUp?: boolean 
}> = ({ label, value, subValue, icon, trend, trendUp }) => (
  <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm transition-colors duration-200">
    <div className="flex justify-between items-start mb-4">
      <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-400">{icon}</div>
      {trend && (
        <span className={`text-xs font-bold px-2 py-1 rounded-full ${trendUp ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'}`}>
          {trendUp ? '↑' : '↓'} {trend}
        </span>
      )}
    </div>
    <p className="text-sm font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">{label}</p>
    <h3 className="text-3xl font-bold text-slate-900 dark:text-slate-100 mt-1 font-mono">{value}</h3>
    {subValue && <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 font-mono">{subValue}</p>}
  </div>
);

const Dashboard: React.FC = () => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <div className="p-8 space-y-8mx-auto">
      <div className="flex justify-between items-end">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">Financial Overview</h2>
          <p className="text-slate-500 dark:text-slate-400 mt-1">Real-time accounting dashboard for Alchem Industries</p>
        </div>
        <div className="flex gap-3">
          <button className="px-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 rounded-md text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors">
            <RefreshCw className="w-4 h-4" />
            Refresh Data
          </button>
          <button className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-blue-700 shadow-sm shadow-blue-200 transition-colors">
            Export Report
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <KPICard 
          label="Total Cash (USD Eq.)" 
          value="$4,250,000" 
          subValue="USD: $1.2M | EUR: €2.8M" 
          icon={<DollarSign className="w-6 h-6" />} 
          trend="8.2%" 
          trendUp 
        />
        <KPICard 
          label="Receivables" 
          value="$1,270,000" 
          subValue="128 active invoices" 
          icon={<TrendingUp className="w-6 h-6 text-blue-600" />} 
        />
        <KPICard 
          label="Payables" 
          value="$840,000" 
          subValue="42 pending bills" 
          icon={<TrendingDown className="w-6 h-6 text-red-600" />} 
        />
        <KPICard 
          label="FX Exposure (Net)" 
          value="-$12,400" 
          subValue="Mark-to-market loss" 
          icon={<Wallet className="w-6 h-6" />} 
          trend="2.1%" 
          trendUp={false}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm transition-colors duration-200">
          <div className="flex justify-between items-center mb-8">
            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">Accounts Receivable Aging</h3>
            <select className="text-sm border border-slate-200 dark:border-slate-700 rounded p-1 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 outline-none">
              <option>By Amount</option>
              <option>By Count</option>
            </select>
          </div>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <RechartsBarChart data={AGING_DATA}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDark ? "#334155" : "#f1f5f9"} />
                <XAxis 
                  dataKey="name" 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{fill: isDark ? '#94a3b8' : '#64748b', fontSize: 12}} 
                />
                <YAxis 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{fill: isDark ? '#94a3b8' : '#64748b', fontSize: 12}} 
                  tickFormatter={(value) => `$${value/1000}k`} 
                />
                <Tooltip 
                  cursor={{fill: isDark ? '#1e293b' : '#f8fafc'}} 
                  contentStyle={{
                    borderRadius: '8px', 
                    border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
                    backgroundColor: isDark ? '#0f172a' : '#fff',
                    color: isDark ? '#f1f5f9' : '#0f172a'
                  }} 
                />
                <Bar dataKey="value" radius={[4, 4, 0, 0]} barSize={40}>
                  {AGING_DATA.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </RechartsBarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-6 transition-colors duration-200">
          <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-amber-500" />
            Critical Alerts
          </h3>
          <div className="space-y-4">
            {[
              { title: 'Payment Overdue', desc: 'SwissMed Import Co - $89,000', days: '25d', severity: 'high' },
              { title: 'FX Revaluation Due', desc: 'CHF balance needs mark-to-market', days: 'Today', severity: 'medium' },
              { title: 'Tax Filing Deadline', desc: 'VAT Q2 Submission due in 5 days', days: '5d', severity: 'high' }
            ].map((alert, i) => (
              <div key={i} className="flex gap-4 p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 hover:border-slate-200 dark:hover:border-slate-700 transition-colors">
                <div className={`w-1.5 rounded-full ${alert.severity === 'high' ? 'bg-red-500' : 'bg-amber-500'}`} />
                <div className="flex-1">
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{alert.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{alert.desc}</p>
                </div>
                <span className="text-xs font-medium text-slate-400 dark:text-slate-500">{alert.days}</span>
              </div>
            ))}
          </div>
          <button className="w-full py-3 text-sm font-semibold text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors">
            View All Notifications
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-colors duration-200">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-slate-50/50 dark:bg-slate-800/50">
          <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">Recent Sync Activities</h3>
          <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-2 py-1 rounded">Last run: 12 mins ago</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full erp-table">
            <thead>
              <tr className="text-left text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest border-b border-slate-100 dark:border-slate-800">
                <th className="px-6 py-4">Sync ID</th>
                <th className="px-6 py-4">Module</th>
                <th className="px-6 py-4">Timestamp</th>
                <th className="px-6 py-4 text-center">Records</th>
                <th className="px-6 py-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {[
                { id: 'SYNC-8821', mod: 'Sales Invoices', time: '2024-05-15 14:20:11', rec: 12, status: 'Success' },
                { id: 'SYNC-8820', mod: 'Customer Master', time: '2024-05-15 14:15:02', rec: 3, status: 'Success' },
                { id: 'SYNC-8819', mod: 'Purchase Bills', time: '2024-05-15 13:45:55', rec: 8, status: 'Success' }
              ].map((sync) => (
                <tr key={sync.id} className="text-slate-600 dark:text-slate-400">
                  <td className="px-6 py-4 font-mono font-medium text-slate-900 dark:text-slate-200">{sync.id}</td>
                  <td className="px-6 py-4">{sync.mod}</td>
                  <td className="px-6 py-4 text-slate-400 dark:text-slate-500">{sync.time}</td>
                  <td className="px-6 py-4 text-center font-mono">{sync.rec}</td>
                  <td className="px-6 py-4">
                    <span className="px-2 py-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-xs font-bold rounded-full">
                      {sync.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;