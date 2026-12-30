import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { SupplierLedgerService } from '../services/supplier-ledger.service';
import { PurchaseInvoiceService } from '../services/purchase-invoice.service';

@Controller('ap/suppliers')
@UseGuards(JwtAuthGuard)
export class SupplierLedgerController {
  constructor(
    private readonly supplierLedgerService: SupplierLedgerService,
    private readonly purchaseInvoiceService: PurchaseInvoiceService,
  ) {}

  /** Complete supplier statement in the supplier's transaction currency/currencies. */
  @Get(':supplierId/ledger')
  async getSupplierLedger(
    @Param('supplierId', ParseIntPipe) supplierId: number,
    @Query('companyKey') companyKey?: string,
  ) {
    const key = Number(companyKey);
    const ledger = await this.supplierLedgerService.getLedger(supplierId, key > 0 ? key : undefined);

    const waitingId = (t: any) =>
      Number((t.type === 'Invoice' ? t.sourceId : t.sourcePaymentWaitingId) ?? 0);
    const ids = [...new Set(ledger.transactions.map(waitingId).filter(Boolean))];
    if (!ids.length) return ledger;

    const { data } = await this.purchaseInvoiceService.list({
      waitingIds: ids.join(','),
      includeAllStatuses: 'true',
      limit: '5000',
    });
    const byId = new Map(data.map((r) => [r.id, r]));

    ledger.transactions = ledger.transactions.map((t) => {
      const row = byId.get(waitingId(t));
      if (!row) return t;
      const isSpi = String(row.againstType ?? '').toUpperCase() === 'SPI';
      const spi = row.proformaInvoiceNumber || (isSpi ? row.invoiceNumber : '');
      const ci = isSpi ? '' : row.invoiceNumber;
      const old = `Invoice ${t.invoiceNo}`;
      const label = ci ? `Invoice ${ci}` : `SPI ${spi}`;
      return {
        ...t,
        proforma: spi,
        invoiceNo: ci,
        docNo: t.type === 'Invoice' ? ci || spi : t.docNo,
        particulars: t.particulars?.endsWith(old)
          ? t.particulars.slice(0, -old.length) + label
          : t.particulars,
      };
    });
    return ledger;
  }
}