import type { jsPDF } from 'jspdf';

export const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

export function createPdfKit(doc: jsPDF) {
  const fill = (hex: string) => doc.setFillColor(...rgb(hex));
  const stroke = (hex: string, lw = 0.3) => { doc.setDrawColor(...rgb(hex)); doc.setLineWidth(lw); };
  const font = (style: 'normal' | 'bold', size: number, color = '#111111') => {
    doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...rgb(color));
  };
  const hline = (y: number, x1 = 10, x2 = 200, col = '#A0AEC0', lw = 0.25) => {
    stroke(col, lw); doc.line(x1, y, x2, y);
  };
  const vline = (x: number, y1: number, y2: number, col = '#A0AEC0', lw = 0.2) => {
    stroke(col, lw); doc.line(x, y1, x, y2);
  };
  const rect = (x: number, y: number, w: number, h: number, hex: string, opacity = 1) => {
    const GState = (doc as any).GState;
    if (opacity !== 1) doc.setGState(new GState({ opacity }));
    fill(hex); doc.rect(x, y, w, h, 'F');
    if (opacity !== 1) doc.setGState(new GState({ opacity: 1 }));
  };
  return { fill, stroke, font, hline, vline, rect };
}

export async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) return null;   // SPA fallback returns text/html
    return await new Promise((resolve) => {
      const r = new FileReader();
      r.onloadend = () => resolve(r.result as string);
      r.readAsDataURL(blob);
    });
  } catch { return null; }
}

/** Word-wrap that also breaks words longer than the column. */
export function wrapText(doc: jsPDF, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.replace(/\s+/g, ' ').trim().split(' ')) {
    let w = word;
    while (w && doc.getTextWidth(w) > maxW) {
      let part = '';
      for (const ch of w) { if (doc.getTextWidth(part + ch) > maxW && part) break; part += ch; }
      if (!part) break;
      lines.push(part); w = w.slice(part.length);
    }
    if (w) {
      const cand = current ? `${current} ${w}` : w;
      if (doc.getTextWidth(cand) > maxW && current) { lines.push(current); current = w; }
      else current = cand;
    }
  }
  if (current) lines.push(current);
  return lines;
}