// src/modules/accounting/ap/controllers/ap.controller.ts
import { Controller, Get } from '@nestjs/common';
import { ApService } from '../services/ap.service';
import { SupplierResponse } from '../dto/supplier-response.dto';

@Controller('ap')
export class ApController {
  constructor(private readonly apService: ApService) {}

  @Get('suppliers')
  async getSuppliers(): Promise<SupplierResponse[]> {
    return this.apService.getSuppliers();
  }
}