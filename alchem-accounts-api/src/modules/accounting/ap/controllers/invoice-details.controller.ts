import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApService } from '../services/ap.service';

@Controller('invoice')
export class InvoiceDetailsController {
  constructor(private readonly apService: ApService) {}

  @Get(':invoiceId/details')
  getInvoiceDetails(@Param('invoiceId', ParseIntPipe) invoiceId: number) {
    return this.apService.getInvoiceDetails(invoiceId);
  }
}
