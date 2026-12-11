// frontend/src/features/general-ledger/utils/print.ts

const PRINT_STYLE = `
@media print {
  body * { visibility: hidden !important; }
  #gl-print-region, #gl-print-region * { visibility: visible !important; }
  #gl-print-region {
    display: block !important;
    position: static !important;
    inset: auto !important;
    width: 100% !important;
    background: #fff !important;
    padding: 24px 32px !important;
    box-sizing: border-box !important;
    overflow: visible !important;
  }
  .gl-print-company-header { display: grid !important; grid-template-columns: 110px 1fr 150px; align-items: center; gap: 12px; min-height: 76px; border-bottom: 1px solid #334155; padding-bottom: 10px; }
  .gl-print-logo { display: flex; align-items: center; justify-content: flex-start; }
  .gl-print-logo img { max-width: 100px; max-height: 64px; object-fit: contain; }
  .gl-print-company-details { text-align: center; color: #334155; font-size: 9px; line-height: 1.5; }
  .gl-print-company-details h1 { margin: 0 0 3px; font-size: 15px; font-weight: 700; color: #0f172a; }
  .gl-print-document-meta { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; font-size: 9px; color: #475569; }
  .gl-print-ledger-heading { text-align: center; padding: 10px 0 12px; border-bottom: 1px solid #cbd5e1; margin-bottom: 12px; color: #334155; font-size: 10px; }
  .gl-print-ledger-heading h2 { margin: 0 0 3px; font-size: 14px; font-weight: 700; color: #0f172a; }
  .print-table thead { display: table-header-group; }
  .print-table tr { break-inside: avoid; page-break-inside: avoid; }
  .gl-print-summary-page { break-before: page; page-break-before: always; padding-top: 12mm; color: #0f172a; }
  .gl-print-summary-page h2 { text-align: center; font-size: 16px; margin: 0 0 20px; }
  .gl-print-summary-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; font-size: 10px; margin-bottom: 20px; }
  .gl-print-summary-table { width: 100%; max-width: 680px; margin: 0 auto; border-collapse: collapse; font-size: 11px; }
  .gl-print-summary-table th, .gl-print-summary-table td { border: 1px solid #cbd5e1; padding: 10px 14px; }
  .gl-print-summary-table th { text-align: left; background: #f1f5f9 !important; }
  .gl-print-summary-table td { text-align: right; font-family: monospace; }
  .gl-print-summary-table .closing th, .gl-print-summary-table .closing td { font-weight: 700; border-top: 2px solid #334155; }
  .gl-print-summary-note { text-align: center; margin-top: 18px; font-size: 9px; color: #64748b; }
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
