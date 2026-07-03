// src/modules/accounting/ap/controllers/ap.controller.ts
import { Controller, Get, Param, ParseIntPipe, NotFoundException, Post, Body, Req, Query, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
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

  @Get('supplier-payments/:paymentId')
  async getSupplierPaymentDetails(
    @Param('paymentId', ParseIntPipe) paymentId: number,
  ) {
    return this.apService.getSupplierPaymentDetails(paymentId);
  }

  @Post('payments/:paymentId/generate-slip')
  async generateBankSlip(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Req() request: UserRequest,
  ) {
    return this.apService.generateBankSlip(
      paymentId,
      request.user,
    );
  }

  @Get('payments/:paymentId/slip')
  async downloadBankSlip(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Res() res: Response,
  ) {
    const buffer = await this.apService.getBankSlipBuffer(paymentId);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="BankSlip_${paymentId}.pdf"`,
    );
    res.send(buffer);
  }
  
}