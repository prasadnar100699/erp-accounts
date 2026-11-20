import type { jsPDF } from 'jspdf';

/** Call `openBlankTab()` synchronously in the click handler, then `showPdf()` after the data loads. */
export const openBlankTab = (): Window | null => window.open('', '_blank');

export function showPdf(doc: jsPDF, filename: string, tab: Window | null) {
  const url = URL.createObjectURL(doc.output('blob'));
  if (tab && !tab.closed) tab.location.href = url;
  else doc.save(filename);                       // popup blocked → download instead
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}