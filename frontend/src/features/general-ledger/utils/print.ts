
// frontend/src/features/general-ledger/utils/print.ts

const PRINT_STYLE = `
@media print {
  * {
    box-sizing: border-box !important;
    color: #111 !important;
    box-shadow: none !important;
    text-shadow: none !important;
  }

  html, body {
    width: 100% !important;
    height: auto !important;
    margin: 0 !important;
    padding: 0 !important;
    overflow: visible !important;
    background: #fff !important;
    font-family: Arial, Helvetica, sans-serif !important;
    font-size: 9px !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  body > *:not(#gl-print-region) {
    display: none !important;
  }

  #gl-print-region {
    display: block !important;
    position: static !important;
    width: 100% !important;
    margin: 0 !important;
    padding: 0 !important;
    background: #fff !important;
    overflow: visible !important;
  }

  /* Compact company header */
  .gl-print-company-header {
    display: grid !important;
    grid-template-columns: 75px 1fr 135px;
    align-items: center;
    gap: 8px;
    min-height: 0 !important;
    padding: 0 0 5px !important;
    margin-bottom: 5px !important;
    border-bottom: 1px solid #555 !important;
  }

  .gl-print-logo {
    display: flex;
    align-items: center;
  }

  .gl-print-logo img {
    max-width: 65px !important;
    max-height: 42px !important;
    object-fit: contain;
    filter: grayscale(1) contrast(1.15);
  }

  .gl-print-company-details {
    text-align: center;
    color: #333 !important;
    font-size: 8px !important;
    line-height: 1.3 !important;
  }

  .gl-print-company-details h1 {
    margin: 0 0 2px !important;
    font-size: 12px !important;
    font-weight: 700 !important;
    color: #000 !important;
  }

  .gl-print-document-meta {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px !important;
    font-size: 8px !important;
    color: #333 !important;
  }

  /* Ledger heading */
  .gl-print-ledger-heading {
    text-align: center;
    padding: 4px 0 5px !important;
    margin-bottom: 5px !important;
    border-bottom: 1px solid #999 !important;
    color: #222 !important;
    font-size: 8px !important;
    line-height: 1.4 !important;
  }

  .gl-print-ledger-heading h2 {
    margin: 0 0 2px !important;
    font-size: 12px !important;
    font-weight: 700 !important;
    letter-spacing: .05em !important;
    color: #000 !important;
  }

  .gl-print-filter-summary {
    margin-top: 3px !important;
    padding: 3px 5px !important;
    background: #f5f5f5 !important;
    border: 1px solid #ccc !important;
    color: #333 !important;
    font-size: 7px !important;
    line-height: 1.3 !important;
  }

  /* Ledger table */
  .print-table {
    width: 100% !important;
    border-collapse: collapse !important;
    table-layout: auto !important;
    font-size: 8px !important;
    margin: 0 !important;
  }

  .print-table thead {
    display: table-header-group !important;
  }

  .print-table tfoot {
    display: table-footer-group !important;
  }

  .print-table thead tr {
    background: #e5e5e5 !important;
  }

  .print-table thead th {
    padding: 4px 4px !important;
    border-top: 1px solid #555 !important;
    border-bottom: 1px solid #555 !important;
    background: #e5e5e5 !important;
    color: #000 !important;
    font-size: 7px !important;
    font-weight: 700 !important;
    text-align: left;
    text-transform: uppercase;
    letter-spacing: .02em !important;
    white-space: nowrap !important;
  }

  .print-table thead th.text-right {
    text-align: right !important;
  }

  .print-table tbody tr {
    border-bottom: 1px solid #d5d5d5 !important;
    break-inside: avoid !important;
    page-break-inside: avoid !important;
  }

  .print-table tbody tr:nth-child(even) {
    background: #f7f7f7 !important;
  }

  .print-table tbody tr {
    orphans: 2 !important;
    widows: 2 !important;
  }

  .print-table td,
  .print-table th {
    overflow-wrap: anywhere !important;
  }

  .print-table tbody td {
    padding: 3px 4px !important;
    color: #222 !important;
    font-size: 8px !important;
    line-height: 1.2 !important;
    vertical-align: top !important;
  }

  /* Column sizing */
  .print-table tbody td:first-child {
    width: 8%;
    white-space: nowrap !important;
  }

  .print-table tbody td:nth-child(2) {
    width: 27%;
    word-break: normal !important;
    overflow-wrap: anywhere !important;
  }

  .print-table tbody td:nth-child(3) {
    width: 10%;
    overflow-wrap: anywhere;
  }

  .print-table tbody td:nth-child(4) {
    width: 12%;
    overflow-wrap: anywhere;
  }

  .print-table tbody td.text-right {
    text-align: right !important;
    white-space: nowrap !important;
    font-family: "Courier New", monospace !important;
    font-size: 7.5px !important;
    font-variant-numeric: tabular-nums;
  }

  /* Strict grayscale financial styling */
  .print-table tbody td.text-blue,
  .print-table tbody td.text-green,
  .print-table tbody td.text-red {
    color: #111 !important;
    font-weight: 600 !important;
  }

  .print-table tbody tr.gl-print-opening-row {
    background: #ededed !important;
    font-weight: 700 !important;
  }

  .print-table tbody tr.gl-print-opening-row td {
    color: #000 !important;
    border-top: 1px solid #888 !important;
    border-bottom: 1px solid #888 !important;
  }

  .print-table tbody td .narration {
    display: block !important;
    margin-top: 1px !important;
    color: #555 !important;
    font-size: 7px !important;
    font-style: normal !important;
    line-height: 1.15 !important;
    white-space: normal !important;
  }

  /* Period summary - no forced new page */
  .gl-print-summary-page {
    break-before: auto !important;
    page-break-before: auto !important;
    break-inside: avoid !important;
    page-break-inside: avoid !important;
    margin-top: 9px !important;
    padding: 5px 0 0 !important;
    border-top: 1px solid #777 !important;
    color: #111 !important;
  }

  .gl-print-summary-page h2 {
    margin: 0 0 5px !important;
    font-size: 11px !important;
    font-weight: 700 !important;
    text-align: center !important;
    color: #000 !important;
  }

  .gl-print-summary-meta {
    display: grid !important;
    grid-template-columns: 1fr 1fr !important;
    gap: 2px 12px !important;
    margin-bottom: 5px !important;
    font-size: 8px !important;
  }

  .gl-print-summary-table {
    width: 100% !important;
    max-width: 460px !important;
    margin: 0 auto !important;
    border-collapse: collapse !important;
    font-size: 8px !important;
  }

  .gl-print-summary-table th,
  .gl-print-summary-table td {
    padding: 3px 6px !important;
    border: 1px solid #bbb !important;
    background: #fff !important;
    color: #111 !important;
  }

  .gl-print-summary-table th {
    width: 60%;
    text-align: left !important;
    font-weight: 600 !important;
  }

  .gl-print-summary-table td {
    text-align: right !important;
    font-family: "Courier New", monospace !important;
  }

  .gl-print-summary-table .closing th,
  .gl-print-summary-table .closing td {
    background: #e5e5e5 !important;
    font-weight: 700 !important;
    border-top: 1.5px solid #555 !important;
  }

  .gl-print-summary-note {
    margin-top: 4px !important;
    font-size: 7px !important;
    text-align: center !important;
    color: #555 !important;
  }

  /* Remove obsolete colour-based print elements */
  .print-footer {
    background: #fff !important;
    border: 1px solid #999 !important;
    border-radius: 0 !important;
  }

  .print-footer,
  .print-footer * {
    color: #111 !important;
  }

  @page {
    size: A4 landscape;
    margin: 8mm 9mm;
  }
}
`;

export function injectPrintStyle() {
  let style = document.getElementById('gl-print-style');

  if (!style) {
    style = document.createElement('style');
    style.id = 'gl-print-style';
    document.head.appendChild(style);
  }

  style.textContent = PRINT_STYLE;
}
