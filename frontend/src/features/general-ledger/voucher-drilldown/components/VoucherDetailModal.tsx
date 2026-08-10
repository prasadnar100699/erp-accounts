import React, { useEffect, useState, useCallback } from 'react';
import { X, Printer, RefreshCw, AlertCircle } from 'lucide-react';
import { useVoucherDetails } from '../hooks/useVoucherDetails';
import VoucherHeader from './VoucherHeader';
import VoucherLinesTable from './VoucherLinesTable';
import VoucherSummary from './VoucherSummary';
import VoucherNarration from './VoucherNarration';
import OpenLedgerConfirm from './OpenLedgerConfirm';
import { VoucherLine } from '../types/voucher';

interface Props {
  journalId: number | null;
  currentAccountId?: number | null;
  onClose: () => void;
  /** Bonus: called when the user confirms opening a different ledger from inside the voucher */
  onOpenLedger?: (accountId: number) => void;
}

const SKELETON_ROWS = 3;

const VoucherDetailModal: React.FC<Props> = ({
  journalId,
  currentAccountId,
  onClose,
  onOpenLedger,
}) => {
  const { voucher, loading, error, fetchVoucher, reset } = useVoucherDetails();
  const [pendingLedgerLine, setPendingLedgerLine] = useState<VoucherLine | null>(null);

  useEffect(() => {
    if (journalId != null) {
      fetchVoucher(journalId);
    } else {
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [journalId]);

  useEffect(() => {
    if (journalId == null) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [journalId, onClose]);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const handleRetry = useCallback(() => {
    if (journalId != null) fetchVoucher(journalId, true);
  }, [journalId, fetchVoucher]);

  if (journalId == null) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] px-4 print:hidden"
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full max-w-3xl max-h-[88vh] bg-white rounded-lg shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          {/* Fixed header */}
          <div className="flex items-center justify-between px-5 py-3 border-b bg-white flex-shrink-0">
            <h2 className="text-sm font-bold text-slate-800">Voucher Details</h2>
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleRetry}
                disabled={loading}
                className="p-1.5 hover:bg-slate-100 rounded text-slate-500 disabled:opacity-40"
                title="Refresh"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={handlePrint}
                disabled={!voucher}
                className="p-1.5 hover:bg-slate-100 rounded text-slate-500 disabled:opacity-40"
                title="Print Voucher"
              >
                <Printer className="w-4 h-4" />
              </button>
              <button
                onClick={onClose}
                className="p-1.5 hover:bg-slate-100 rounded text-slate-500"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scrollable body */}
          <div className="flex-1 overflow-y-auto">
            {loading && !voucher && (
              <div className="p-5 space-y-4 animate-pulse">
                <div className="grid grid-cols-4 gap-4">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-8 bg-slate-100 rounded" />
                  ))}
                </div>
                <div className="space-y-2">
                  {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
                    <div key={i} className="h-6 bg-slate-100 rounded" />
                  ))}
                </div>
              </div>
            )}

            {error && (
              <div className="p-8 flex flex-col items-center gap-3 text-center">
                <AlertCircle className="w-8 h-8 text-red-400" />
                <p className="text-sm text-slate-600">{error}</p>
                <button
                  onClick={handleRetry}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded"
                >
                  Retry
                </button>
              </div>
            )}

            {!loading && !error && voucher && (
              <div id="voucher-print-region">
                <VoucherHeader voucher={voucher} />
                <div className="p-4">
                  {voucher.lines.length === 0 ? (
                    <div className="py-10 text-center text-slate-400 text-sm">
                      No lines found for this voucher
                    </div>
                  ) : (
                    <VoucherLinesTable
                      lines={voucher.lines}
                      highlightAccountId={currentAccountId}
                      onAccountClick={
                        onOpenLedger ? (line) => setPendingLedgerLine(line) : undefined
                      }
                    />
                  )}
                  <VoucherSummary voucher={voucher} />
                  <VoucherNarration narration={voucher.narration} />
                </div>
              </div>
            )}
          </div>

          {/* Fixed footer */}
          <div className="px-5 py-3 border-t bg-slate-50 flex justify-end gap-2 flex-shrink-0">
            <button
              onClick={onClose}
              className="px-4 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded"
            >
              Close
            </button>
            <button
              onClick={handlePrint}
              disabled={!voucher}
              className="px-4 py-1.5 text-sm font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded disabled:opacity-40"
            >
              Print Voucher
            </button>
          </div>
        </div>
      </div>

      <OpenLedgerConfirm
        line={pendingLedgerLine}
        onCancel={() => setPendingLedgerLine(null)}
        onConfirm={(line) => {
          setPendingLedgerLine(null);
          onOpenLedger?.(line.account_id);
        }}
      />
    </>
  );
};

export default VoucherDetailModal;