import React from 'react';
import { VoucherLine } from '../types/voucher';
import { formatCurrency } from '@/lib/currencyFormatting';

interface Props {
  lines: VoucherLine[];
  highlightAccountId?: number | null;
  onAccountClick?: (line: VoucherLine) => void;
}

const hasAnyOf = (lines: VoucherLine[], key: keyof VoucherLine) =>
  lines.some((l) => l[key]);

const fmt = (n: number) => (n ? formatCurrency(n) : '—');

const VoucherLinesTable: React.FC<Props> = ({
  lines,
  highlightAccountId,
  onAccountClick,
}) => {
  const showCostCenter = hasAnyOf(lines, 'cost_center');
  const showDepartment = hasAnyOf(lines, 'department');
  const showProject = hasAnyOf(lines, 'project');

  return (
    <div className="overflow-auto border border-slate-200 rounded-md">
      <table className="w-full text-[12px] border-separate border-spacing-0 min-w-[520px]">
        <thead className="sticky top-0 bg-slate-100 z-10">
          <tr className="text-[10px] uppercase tracking-wider text-slate-500">
            <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">
              Account Code
            </th>
            <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">
              Account Name
            </th>
            <th className="px-3 py-2 text-right font-semibold border-b border-slate-200">
              Debit
            </th>
            <th className="px-3 py-2 text-right font-semibold border-b border-slate-200">
              Credit
            </th>
            {showCostCenter && (
              <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">
                Cost Center
              </th>
            )}
            {showDepartment && (
              <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">
                Department
              </th>
            )}
            {showProject && (
              <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">
                Project
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const isCurrent = highlightAccountId === line.account_id;
            return (
              <tr
                key={line.line_id}
                onClick={() => !isCurrent && onAccountClick?.(line)}
                className={[
                  'odd:bg-white even:bg-slate-50/60 h-8 transition-colors',
                  isCurrent
                    ? 'bg-blue-50 border-l-2 border-l-blue-600 font-semibold'
                    : onAccountClick
                    ? 'hover:bg-blue-50/60 cursor-pointer'
                    : '',
                ].join(' ')}
                title={
                  isCurrent
                    ? 'Currently opened ledger'
                    : onAccountClick
                    ? 'Click to open this ledger'
                    : undefined
                }
              >
                <td className="px-3 py-1 font-mono text-slate-500 whitespace-nowrap">
                  {line.account_code}
                </td>
                <td className="px-3 py-1 text-slate-900">
                  {line.account_name}
                  {isCurrent && (
                    <span className="ml-2 text-[9px] px-1.5 py-0.5 rounded-full bg-blue-600 text-white uppercase tracking-wide">
                      Current Ledger
                    </span>
                  )}
                </td>
                <td className="px-3 py-1 text-right font-mono whitespace-nowrap">
                  {fmt(line.debit)}
                </td>
                <td className="px-3 py-1 text-right font-mono whitespace-nowrap">
                  {fmt(line.credit)}
                </td>
                {showCostCenter && (
                  <td className="px-3 py-1 text-slate-600">{line.cost_center || '—'}</td>
                )}
                {showDepartment && (
                  <td className="px-3 py-1 text-slate-600">{line.department || '—'}</td>
                )}
                {showProject && (
                  <td className="px-3 py-1 text-slate-600">{line.project || '—'}</td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default VoucherLinesTable;