import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { SupplierLedgerService } from '../services/supplier-ledger.service';

@Controller('ap/suppliers')
@UseGuards(JwtAuthGuard)
export class SupplierLedgerController {
  constructor(private readonly supplierLedgerService: SupplierLedgerService) {}

  /** Complete supplier statement in the supplier's transaction currency/currencies. */
  @Get(':supplierId/ledger')
  getSupplierLedger(
    @Param('supplierId', ParseIntPipe) supplierId: number,
    @Query('companyKey') companyKey?: string,
  ) {
    const parsedCompanyKey = companyKey ? Number(companyKey) : undefined;
    return this.supplierLedgerService.getLedger(
      supplierId,
      Number.isFinite(parsedCompanyKey) && parsedCompanyKey! > 0 ? parsedCompanyKey : undefined,
    );
  }
}
