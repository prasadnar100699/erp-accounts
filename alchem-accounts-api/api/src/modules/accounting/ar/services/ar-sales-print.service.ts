import { Injectable, NotFoundException } from '@nestjs/common';
import { ARSalesPrintRepository } from '../repositories/ar-sales-print.repository';
import { SalesInvoicePrintDto } from '../dto/sales-invoice-print.dto';

@Injectable()
export class ARSalesPrintService {
  constructor(private readonly repo: ARSalesPrintRepository) {}

  async getSalesInvoicePrint(salesInvId: number): Promise<SalesInvoicePrintDto> {
    const header = await this.repo.getHeader(salesInvId);
    if (!header) throw new NotFoundException(`Sales invoice ${salesInvId} not found`);

    const [products, termsConditions] = await Promise.all([
      this.repo.getProducts(salesInvId),
      this.repo.getTerms(salesInvId),
    ]);

    return {
      ...header,
      products,
      termsConditions: termsConditions.filter((t) => t.description),
      banks: [], // TODO: wire to your company-bank source (see note below)
    };
  }
}