import React from 'react';
import { Button } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import { useSalesDocumentPrint } from './useSalesDocumentPrint';
import type { SalesDocType } from './salesDocumentPdf';

export const SalesDocumentPrintButton: React.FC<{
  salesInvId: number; type?: SalesDocType; label?: string;
}> = ({ salesInvId, type = 'SI', label }) => {
  const { print, printingId } = useSalesDocumentPrint();
  return (
    <Button size="small" icon={<PrinterOutlined />} loading={printingId === salesInvId}
            onClick={() => print(salesInvId, type)}>
      {label}
    </Button>
  );
};