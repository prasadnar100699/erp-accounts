import { jsPDF } from 'jspdf';
import { toWords } from 'number-to-words';
import { createPdfKit, loadImageAsDataUrl, wrapText } from './pdfKit';
import { formatCurrency, getDefaultCurrencyCode } from '@/lib/currencyFormatting';

export type SalesDocType = 'PI' | 'DN' | 'SI' | 'CN';

export interface SalesPrintData {
  salInvNo: string; salInvDate: string;
  refClientPoNumber?: string | null; DnNumber?: string | null;
  piNumber?: string | null; soNumber?: string | null; tenderRefNumber?: string | null;
  note?: string | null; declaration?: string | null; obrSignature?: string | null;
  createdBy?: string | null;
  companyName?: string; companyAddress?: string; companyCity?: string; companyState?: string;
  companyCountry?: string; companyPostalCode?: string; companyEmail?: string;
  companyContactNo?: string; companyNif?: string; companyAssujettiTva?: any;
  tradeNumber?: string; fiscalCenter?: string; activitySector?: string; legalForm?: string;
  clientName?: string; nifNo?: string; clientAddress?: string; clientCity?: string;
  clientState?: string; countryName?: string; clientPostalCode?: string; clientAssujettiTva?: any;
  products: any[];
  termsConditions?: Array<{ description: string }>;
  banks?: Array<{ bankName: string; accountNumber?: string }>;
}

export interface SalesPdfOptions { currency?: string; baseUrl?: string; }

const NAVY = '#1A3C5E', BRAND = '#1B236E', WHITE = '#FFFFFF', BORDER = '#A0AEC0';
const DARK = '#1A202C', MID = '#2D3748';
const DEFAULT_BANKS = [
  { bankName: 'Banque de Crédit de Bujumbura -BCB', accountNumber: '00100062846-79' },
  { bankName: 'INTERBANK BURUNDI -IBB', accountNumber: '000 000 993-01-51' },
];

const num = (v: any) => Number(String(v ?? 0).replace(/,/g, '')) || 0;
const n0 = (v: number) =>
  Number(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const money0 = (v: number, currencyCode: string) =>
  formatCurrency(v, {
    currencyCode,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
const yesNo = (v: any) => {
  if (v === true || String(v).trim().toUpperCase() === 'YES' || String(v) === '1') return 'YES';
  if (v === false || String(v).trim().toUpperCase() === 'NO' || String(v) === '0') return 'NO';
  return '';
};

function calcRow(row: any) {
  const type = String(row.product_price_category || row.pricetype || row.priceCategory || '')
    .trim().toUpperCase();
  const price = num(row.product_rate);
  const qty = num(row.product_qty);
  const discPct = type === 'WHOLESALE' ? num(row.discount) : 0;
  const tvaPct = type === 'TVA' ? num(row.tax_percentage) : 0;
  const raw = price * qty;
  const discAmt = raw * discPct / 100;
  const net = raw - discAmt;
  const tvaAmt = net * tvaPct / 100;
  const netUnit = price * (1 - discPct / 100);
  return {
    qty, price, discPct, tvaPct, discAmt, net, tvaAmt,
    netUnit, puTTC: netUnit * (1 + tvaPct / 100), ptTTC: net + tvaAmt,
  };
}

function getConfig(d: SalesPrintData, type: SalesDocType) {
  const prep = { label: 'PREPARED BY', name: d.createdBy || '' };
  const served = { label: 'SERVED BY', name: '' };
  const checked = { label: 'CHECKED BY', name: '' };
  const cashier = { label: 'CASHIER / STAMP', name: '' };
  const po = { label: 'Ref. PO No:', value: d.refClientPoNumber };
  const pi = { label: 'Ref. PI No:', value: d.piNumber };
  const so = { label: 'Ref. SO No:', value: d.soNumber };
  const dn = { label: 'Ref. DN No:', value: d.DnNumber };
  const si = { label: 'Ref. SI No:', value: d.salInvNo };
  const map = {
    PI: { title: 'PROFORMA INVOICE',
      references: [{ label: 'Ref. PO No:', value: d.tenderRefNumber },
                   { label: 'Ref. Enquiry No:', value: d.refClientPoNumber }],
      signatures: [prep, checked], electronicSignature: false },
    DN: { title: 'DELIVERY NOTE', references: [po, pi, so],
      signatures: [prep, served, checked], electronicSignature: false },
    SI: { title: 'SALES INVOICE', references: [po, pi, so, dn],
      signatures: [prep, served, checked, cashier], electronicSignature: true },
    CN: { title: 'CREDIT NOTE', references: [po, pi, so, dn, si],
      signatures: [prep, served, checked, cashier], electronicSignature: true },
  };
  return map[type];
}

export async function buildSalesDocumentPdf(
  data: SalesPrintData,
  docType: SalesDocType,
  opts: SalesPdfOptions = {},
): Promise<jsPDF> {
  const currency = opts.currency || getDefaultCurrencyCode();
  const base = opts.baseUrl ?? import.meta.env.BASE_URL ?? '/';
  const doc = new jsPDF();
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const { stroke, font, hline, vline, rect } = createPdfKit(doc);
  const cfg = getConfig(data, docType);
  const rows = data.products || [];

  const [logo, watermark] = await Promise.all([
    loadImageAsDataUrl(`${base}assets/images/logos/HHHH.png`),
    loadImageAsDataUrl(`${base}assets/images/logos/alchem_watermark_transparent.png`),
  ]);

  // ── per-page chrome: watermark + footer ──────────────────────────────
  const drawPageChrome = () => {
    if (watermark) {
      const wm = 85;
      doc.setGState(new (doc as any).GState({ opacity: 0.12 }));
      doc.addImage(watermark, 'PNG', (pw - wm) / 2, (ph - wm) / 2, wm, wm);
      doc.setGState(new (doc as any).GState({ opacity: 1 }));
    }
    const time = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    const made = data.salInvDate
      ? new Date(data.salInvDate).toLocaleString('en-GB', {
          day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
      : '';
    font('normal', 6, DARK);
    doc.text(`Made at ${made} by ${data.createdBy || ''} | Printed at: ${time}`, pw - 10, ph - 16, { align: 'right' });
    rect(0, ph - 13, pw, 13, BRAND);
    font('normal', 6, WHITE);
    doc.text('This is a computer-generated document — no physical signature required.', pw / 2, ph - 8, { align: 'center' });
    font('bold', 6, WHITE);
    doc.text('Thank you for your business!', pw / 2, ph - 4, { align: 'center' });
  };
  const newPage = () => { doc.addPage(); drawPageChrome(); };

  drawPageChrome();

  // ── header band ──────────────────────────────────────────────────────
  const headerH = 31, logoW = 40, tilt = 18, blueBarHeight = 28;
  rect(0, 0, pw, headerH, WHITE);
  doc.setFillColor(BRAND);
  doc.lines([[pw, 0], [0, blueBarHeight], [-(pw - logoW), 0], [tilt, -headerH]], logoW, 0, [1, 1], 'F', true);
  rect(0, 26, pw, 2, BRAND);
  if (logo) doc.addImage(logo, 'PNG', 8, 1, 70, 24);
  font('bold', 14, WHITE); doc.text(cfg.title, pw - 10, 10, { align: 'right' });
  font('bold', 10, WHITE); doc.text(`No: ${data.salInvNo}`, pw - 10, 16, { align: 'right' });
  font('normal', 7, WHITE);
  doc.text(`Date: ${new Date(data.salInvDate).toLocaleDateString('en-GB')}`, pw - 10, 22, { align: 'right' });

  // ── reference strip ──────────────────────────────────────────────────
  const refs = cfg.references;
  const refStripH = refs.length <= 2 ? 10 : 16;
  rect(0, 28, pw, refStripH, WHITE);
  hline(28 + refStripH - 1, 0, pw, BORDER, 0.3);

  const drawRef = (r: { label: string; value?: any }, x: number, y: number, gap: number) => {
    font('bold', 7, NAVY); doc.text(r.label, x, y);
    font('normal', 7, DARK); doc.text(String(r.value || '—'), x + gap, y);
  };
  if (refs.length === 2) {
    refs.forEach((r, i) => drawRef(r, [12, 105][i], 34, 22));
  } else if (refs.length === 3) {
    refs.forEach((r, i) => drawRef(r, [12, 78, 145][i], 34, 22));
  } else if (refs.length === 4) {
    refs.slice(0, 3).forEach((r, i) => drawRef(r, [12, 78, 145][i], 34, 19));
    const dns = String(refs[3].value || '—').split(',').map((s) => s.trim()).filter(Boolean).join(', ');
    font('bold', 7, NAVY); doc.text(refs[3].label, 12, 40);
    font('normal', 7, DARK); doc.text(doc.splitTextToSize(dns, 165), 35, 40);
  } else {
    refs.slice(0, 3).forEach((r, i) => drawRef(r, [12, 80, 148][i], 32, 19));
    refs.slice(3).forEach((r, i) => drawRef(r, [12, 148][i], 39, 19));
  }

  // ── supplier & client cards ──────────────────────────────────────────
  const cardY = 42;
  const companyAddr = `${data.companyAddress || ''}, ${data.companyCity || ''}, ${data.companyState || ''}, ${data.companyCountry || ''} - ${data.companyPostalCode || ''}`;
  const clientAddr = [data.clientAddress, data.clientCity, data.clientState, data.countryName]
    .filter((v) => v && String(v).trim()).join(', ');
  const clientFull = [clientAddr, data.clientPostalCode].filter((v) => v && String(v).trim()).join(' - ');
  font('normal', 6, MID);
  const compLines = doc.splitTextToSize(companyAddr, 88);
  const cliLines = doc.splitTextToSize(clientFull, 88);
  const gap = 3.5;
  const supY = cardY + 14 + compLines.length * 3.2 + 2;
  const cliY = cardY + 14 + cliLines.length * 3.2 + 2;
  const cardH = Math.max(supY + 7 * gap, cliY + gap) - cardY + 4;

  const card = (x: number, title: string, name: string, lines: string[]) => {
    rect(x, cardY, 92, cardH, '#FCFCFC');
    stroke(BORDER, 0.3); doc.rect(x, cardY, 92, cardH);
    rect(x, cardY, 92, 7, BRAND);
    font('bold', 6, WHITE); doc.text(title, x + 46, cardY + 4.5, { align: 'center' });
    font('bold', 7, DARK); doc.text(name || '', x + 2, cardY + 10);
    font('normal', 6, MID); doc.text(lines, x + 2, cardY + 14);
  };
  card(10, 'SUPPLIER', data.companyName || '', compLines);
  card(108, 'CLIENT', data.clientName || '', cliLines);

  font('normal', 5.5, DARK);
  [
    `Email: ${data.companyEmail || ''}`,
    `Contact: +257 ${data.companyContactNo || ''}`,
    `NIF: ${data.companyNif || ''}`,
    `Assujetti a la TVA: ${yesNo(data.companyAssujettiTva)}`,
    `Trade Number: ${data.tradeNumber || ''}`,
    `Fiscal Center: ${data.fiscalCenter || ''}`,
    `Activity Sector: ${data.activitySector || ''}`,
    `Legal Form: ${data.legalForm || ''}`,
  ].forEach((t, i) => doc.text(t, 12, supY + i * gap));
  doc.text(`NIF: ${data.nifNo || ''}`, 110, cliY);
  doc.text(`Assujetti a la TVA: ${yesNo(data.clientAssujettiTva) || 'NO'}`, 110, cliY + gap);

  // ── table geometry ───────────────────────────────────────────────────
  const fixedHeaders = ['S/N', 'Code', 'Description', 'Lot/Batch', 'Exp.'];
  const fixedWidths = [8, 18, 42, 19, 15];
  const dynHeaders = ['Qté', 'PU HTVA', 'Remise (%)', 'PU Net HTVA', 'TVA (%)', 'PU TTC', 'Total TTC'];
  const dynWidths = [11, 15, 14, 14, 12, 16, 18];

  font('normal', 7, DARK);
  rows.forEach((r) => {
    const c = calcRow(r);
    [String(c.qty), money0(c.price, currency), n0(c.discPct), money0(c.netUnit, currency), n0(c.tvaPct), money0(c.puTTC, currency), money0(c.ptTTC, currency)]
      .forEach((v, i) => {
        const need = doc.getTextWidth(v) + 6;
        if (need > dynWidths[i]) dynWidths[i] = Math.ceil(need);
      });
  });
  let colWidths = [...fixedWidths, ...dynWidths];
  const total = colWidths.reduce((a, b) => a + b, 0);
  if (total > 190) colWidths = colWidths.map((w) => Math.max(8, Math.floor((w * 190) / total)));
  const colPos: number[] = [];
  colWidths.reduce((acc, w) => { colPos.push(acc); return acc + w; }, 10);
  const headers = [...fixedHeaders, ...dynHeaders];

  const drawTableHeader = (y: number) => {
    rect(10, y, 190, 8, BRAND);
    font('bold', 5.5, WHITE);
    headers.forEach((h, i) => doc.text(h, colPos[i] + colWidths[i] / 2, y + 5.2, { align: 'center' }));
    colPos.slice(1).forEach((x) => vline(x, y + 1, y + 7, WHITE, 0.15));
    stroke(BORDER, 0.4); doc.rect(10, y, 190, 8);
  };

  let rowY = cardY + cardH + 4;
  drawTableHeader(rowY);
  rowY += 8;

  const lineH = 3.4;
  rows.forEach((r, idx) => {
    const c = calcRow(r);
    font('normal', 7, DARK);
    const desc = wrapText(doc, String(r.product_name || ''), colWidths[2] - 4);
    const rowH = Math.max(7, Math.max(desc.length, 1) * lineH + 2.5);

    if (rowY + rowH > ph - 22) {            // continue table on a new page
      newPage();
      rowY = 20;
      drawTableHeader(rowY);
      rowY += 8;
    }

    colPos.slice(1).forEach((x) => vline(x, rowY, rowY + rowH, BORDER, 0.15));
    hline(rowY + rowH, 10, 200, BORDER, 0.2);

    const exp = r.expiry_date ? new Date(r.expiry_date).toLocaleDateString('en-GB') : '';
    const cells = [String(idx + 1), r.product_code || '', '', r.batch_name || '', exp,
      String(c.qty), money0(c.price, currency), n0(c.discPct), money0(c.netUnit, currency), n0(c.tvaPct), money0(c.puTTC, currency), money0(c.ptTTC, currency)];
    const midY = rowY + rowH / 2 + 1.5;
    cells.forEach((v, ci) => {
      const x = colPos[ci];
      if (ci === 2) {
        desc.forEach((l, li) => doc.text(l, x + 1.5, rowY + 5 + li * lineH));
      } else if (ci >= 5) {
        doc.text(v, x + colWidths[ci] - 1.5, midY, { align: 'right' });
      } else {
        doc.text(v, x + colWidths[ci] / 2, midY, { align: 'center' });
      }
    });
    stroke(BORDER, 0.15); doc.rect(10, rowY, 190, rowH);
    rowY += rowH;
  });

  const banks = data.banks?.length ? data.banks : DEFAULT_BANKS;

  // ── totals ───────────────────────────────────────────────────────────
  const t = rows.reduce(
    (a, r) => {
      const c = calcRow(r);
      a.qty += c.qty; a.net += c.net; a.disc += c.discAmt; a.tva += c.tvaAmt; a.pay += c.ptTTC;
      return a;
    },
    { qty: 0, net: 0, disc: 0, tva: 0, pay: 0 },
  );

  if (rowY + 57 > ph - 20) { newPage(); rowY = 20; }

  stroke(BORDER, 0.3); doc.rect(10, rowY, 190, 8);
  font('bold', 6, DARK);
  doc.text('TOTAL', 14, rowY + 5.2);
  doc.text(String(t.qty), colPos[5] + colWidths[5] / 2, rowY + 5.2, { align: 'center' });
  doc.text(money0(t.pay, currency), 194, rowY + 5.2, { align: 'right' });
  rowY += 10;

  const sx = 125, sw = 75;
  const sRows = [
    { lbl: 'Sub Total', val: money0(t.net, currency) },
    { lbl: 'Discount', val: money0(t.disc, currency) },
    { lbl: 'TVA', val: money0(t.tva, currency) },
    { lbl: 'RECEIVABLE AMOUNT', val: money0(t.pay, currency) },
  ];
  const sy = rowY;
  stroke(BORDER, 0.3); doc.rect(sx, sy, sw, sRows.length * 7 + 1);
  sRows.forEach((s, i) => {
    hline(sy + i * 7, sx, sx + sw, BORDER, 0.2);
    font('bold', 6, MID); doc.text(s.lbl, sx + 3, sy + i * 7 + 5);
    font('bold', 6, DARK); doc.text(s.val, sx + sw - 3, sy + i * 7 + 5, { align: 'right' });
  });
  const payY = sy + sRows.length * 7 + 3;
  const leftY = Math.max(rowY + 5, sy - 5);

  font('bold', 7, NAVY); doc.text(`Amount in Words (${currency}):`, 10, leftY);
  font('normal', 6, DARK);
  const words = `${toWords(Math.round(t.pay))} only`;
  doc.text(doc.splitTextToSize(words.charAt(0).toUpperCase() + words.slice(1), 110), 10, leftY + 5);
  font('bold', 7, NAVY); doc.text('Remark:', 10, leftY + 13);
  font('normal', 6, DARK); doc.text(`${data.note || ''}`, 28, leftY + 13);
  font('bold', 7, NAVY); doc.text('Declaration:', 10, leftY + 19);
  font('normal', 6, DARK);
  doc.text(doc.splitTextToSize(`${data.declaration || ''}`, 110), 10, leftY + 24);

  let nextY = Math.max(leftY + 18, payY + 5);
  rect(10, nextY, 190, 1.5, BRAND);
  nextY += 6;
  font('bold', 7, NAVY);
  doc.text('Terms & Conditions', 10, nextY);
  if (banks.length) doc.text('Bank Details', pw - 10, nextY, { align: 'right' });
  nextY += 5;

  let termY = nextY;
  (data.termsConditions || []).forEach((term, i) => {
    font('normal', 7, DARK);
    const lines = doc.splitTextToSize(`${i + 1}. ${term.description}`, 95);
    doc.text(lines, 10, termY);
    termY += lines.length * 3.2;
  });

  let bankY = nextY;
  banks.slice(0, 5).forEach((b, i) => {
    const acc = ` - A/C: ${b.accountNumber || ''}`;
    doc.setFont('helvetica', 'italic'); doc.setFontSize(6); doc.setTextColor('#000000');
    const w = doc.getTextWidth(acc);
    doc.text(acc, pw - 10, bankY, { align: 'right' });
    font('bold', 6, '#111827');
    doc.text(`${i + 1}. ${b.bankName}`, pw - 10 - w, bankY, { align: 'right' });
    bankY += 4.5;
  });
  nextY = Math.max(termY, bankY) + 10;

  // ── signatures (pinned to bottom of the last page) ───────────────────
  const sigBoxH = cfg.electronicSignature ? 26 : 17;
  const sigY = ph - 16 - sigBoxH - 10;
  if (nextY > sigY) { newPage(); }
  nextY = sigY;

  stroke(BORDER, 0.3); doc.rect(10, nextY, 190, sigBoxH);
  const topRowH = 17;
  const colW = 190 / cfg.signatures.length;
  cfg.signatures.forEach((s, i) => {
    const x = 10 + i * colW;
    if (i > 0) vline(x, nextY + 1, nextY + topRowH, BORDER, 0.2);
    stroke('#888888', 0.4); doc.line(x + 5, nextY + 10, x + colW - 5, nextY + 10);
    if (s.name) { font('normal', 5, DARK); doc.text(s.name, x + colW / 2, nextY + 8.5, { align: 'center' }); }
    font('bold', 5.5, NAVY); doc.text(s.label, x + colW / 2, nextY + 14.5, { align: 'center' });
  });

  if (cfg.electronicSignature) {
    hline(nextY + topRowH, 10, 200, BORDER, 0.3);
    const ey = nextY + topRowH, eh = sigBoxH - topRowH, badgeW = 47.5;
    rect(10, ey, badgeW, eh, BRAND);
    font('bold', 5.8, WHITE);
    doc.text('ELECTRONIC SIGNATURE', 10 + badgeW / 2, ey + eh / 2 + 1, { align: 'center' });
    rect(10 + badgeW, ey, 190 - badgeW, eh, '#EBF4FF', 0.15);
    stroke('#C7CDD6', 0.12); doc.rect(10 + badgeW, ey, 190 - badgeW, eh);

    const maxW = 190 - badgeW - 8;
    const sig = data.obrSignature || '';
    doc.setFont('courier', 'bold');
    let fs = 6; doc.setFontSize(fs);
    const w = doc.getTextWidth(sig);
    if (w > maxW) { fs = Math.max(4.5, (maxW / w) * fs); doc.setFontSize(fs); }
    doc.setTextColor(8, 25, 45);
    doc.text(sig, 10 + badgeW + 3, ey + eh / 2 + 0.8);
  }

  return doc;
}