import { useState, useCallback } from 'react';
import { message } from 'antd';
import api from '@/lib/api';
import { useCompanyCurrency } from '@/hooks/useCompanyCurrency';
import { buildSalesDocumentPdf, SalesDocType } from './salesDocumentPdf';
import { openBlankTab, showPdf } from './openPdf';

export function useSalesDocumentPrint() {
  const [printingId, setPrintingId] = useState<number | null>(null);
  const { currency } = useCompanyCurrency();

  const print = useCallback(
    async (salesInvId: number, type: SalesDocType = 'SI') => {
      const tab = openBlankTab();                      // keeps the user gesture → no popup block
      setPrintingId(salesInvId);
      try {
        const { data } = await api.get(`/ar/sales-invoices/${salesInvId}/print`);
        const doc = await buildSalesDocumentPdf(data, type, { currency: currency || undefined });
        showPdf(doc, `${type}-${data.salInvNo}.pdf`.replace(/[\\/]/g, '_'), tab);
      } catch (err: any) {
        console.error('Sales PDF failed:', err);
        tab?.close();
        const d = err?.response?.data;
        message.error(d?.message || d?.detail || err?.message || 'Failed to generate PDF');
      } finally {
        setPrintingId(null);
      }
    },
    [currency],
  );

  return { print, printingId };
}