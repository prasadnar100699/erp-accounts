// src/modules/accounting/integration/integration.module.ts
import { Module } from '@nestjs/common';
import { PurchaseRepository } from '../sync/repositories/purchase.repository';
import { SalesRepository } from '../sync/repositories/sales.repository';

@Module({
  providers: [PurchaseRepository, SalesRepository],
  exports: [PurchaseRepository, SalesRepository],
})
export class IntegrationModule {}