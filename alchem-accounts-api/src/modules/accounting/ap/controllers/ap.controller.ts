// src/modules/accounting/ap/controllers/ap.controller.ts
import { Controller, Get, Param, ParseIntPipe, NotFoundException, Post, Body, Req, Query } from '@nestjs/common';
import { Request } from 'express';
import { ApService, SupplierPaymentResponse, SupplierWithInvoicesResponse } from '../services/ap.service';
import { SupplierResponse } from '../dto/supplier-response.dto';
import { CreateSupplierVoucherDto } from '../dto/create-supplier-voucher.dto';

type UserRequest = Request & { user?: any };

@Controller('ap')
export class ApController {
  constructor(private readonly apService: ApService) {}

  @Get('suppliers')
  async getSuppliers(): Promise<SupplierResponse[]> {
    return this.apService.getSuppliers();
  }

  @Get('suppliers/:supplier_id')
  async getSupplierDetail(
    @Param('supplier_id', ParseIntPipe) supplierId: number,
  ): Promise<SupplierWithInvoicesResponse> {
    try {
      return await this.apService.getSupplierDetail(supplierId);
    } catch (error) {
      if (error.message === 'Supplier not found') {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get('supplier-payments')
  async getSupplierPayments(
    @Query('fiscal_period_id') fiscalPeriodId?: string,
  ): Promise<SupplierPaymentResponse[]> {
    const parsedFiscalPeriodId = fiscalPeriodId ? Number(fiscalPeriodId) : undefined;
    return this.apService.getSupplierPayments(parsedFiscalPeriodId);
  }

  @Post('supplier-payments/create-voucher')
  createVoucher(
    @Body() dto: CreateSupplierVoucherDto,
    @Req() request: UserRequest,
  ) {
    console.log('========== CREATE VOUCHER ==========');
    console.log(dto);

    return this.apService.createVoucher(dto, request.user);
  }

  
}