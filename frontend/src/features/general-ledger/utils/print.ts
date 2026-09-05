// frontend/src/features/general-ledger/utils/print.ts

const PRINT_STYLE = `
@media print {
  body * { visibility: hidden !important; }
  #gl-print-region, #gl-print-region * { visibility: visible !important; }
  #gl-print-region {
    display: block !important;
    position: fixed !important;
    inset: 0 !important;
    width: 100% !important;
    background: #fff !important;
    padding: 24px 32px !important;
    box-sizing: border-box !important;
    overflow: visible !important;
  }
  .print-header { display: flex !important; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; padding-bottom: 10px; border-bottom: 2px solid #1e293b; }
  .print-header-left h1 { font-size: 15px; font-weight: 700; color: #0f172a; margin: 0 0 2px 0; }
  .print-header-left p { font-size: 10px; color: #64748b; margin: 0; }
  .print-header-right { text-align: right; font-size: 10px; color: #64748b; }
  .print-table { width: 100%; border-collapse: collapse; font-size: 10px; }
  .print-table thead tr { background: #1e293b !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .print-table thead th { color: #fff !important; padding: 6px 10px; text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600; }
  .print-table thead th.text-right { text-align: right; }
  .print-table tbody tr { border-bottom: 1px solid #e2e8f0; }
  .print-table tbody tr:nth-child(even) { background: #f8fafc !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .print-table tbody td { padding: 5px 10px; color: #1e293b; }
  .print-table tbody td.text-right { text-align: right; font-family: monospace; }
  .print-table tbody td.text-blue { color: #1d4ed8; }
  .print-table tbody td.text-green { color: #059669; font-weight: 600; }
  .print-table tbody td.text-red { color: #dc2626; font-weight: 600; }
  .print-table tbody td .narration { font-size: 9px; color: #94a3b8; font-style: italic; display: block; margin-top: 1px; }
  .print-footer { margin-top: 12px; padding: 8px 12px; background: #1e293b !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; border-radius: 4px; display: flex; justify-content: space-between; align-items: center; }
  .print-footer .pf-label { font-size: 8px; text-transform: uppercase; letter-spacing: 0.08em; color: #94a3b8; font-weight: 700; }
  .print-footer .pf-value { font-size: 11px; font-family: monospace; font-weight: 700; color: #e2e8f0; }
  .print-footer .pf-value.green { color: #34d399; }
  .print-footer .pf-value.red { color: #f87171; }
  .print-footer .pf-cell { text-align: right; }
  @page { margin: 12mm 10mm; size: A4 landscape; }
}
`;

export function injectPrintStyle() {
  if (document.getElementById('gl-print-style')) return;
  const s = document.createElement('style');
  s.id = 'gl-print-style';
  s.innerHTML = PRINT_STYLE;
  document.head.appendChild(s);
}
