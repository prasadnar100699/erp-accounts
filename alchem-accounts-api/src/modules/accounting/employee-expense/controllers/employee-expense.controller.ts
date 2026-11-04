// src/modules/accounting/employee-expense/controllers/employee-expense.controller.ts
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { EmployeeExpenseService } from '../services/employee-expense.service';
import { BookEmployeeExpenseDto } from '../dto/book-employee-expense.dto';
import { CreateEmployeeExpensePaymentDto } from '../dto/create-employee-expense-payment.dto';
import { MapEmployeeLedgerDto } from '../dto/map-employee-ledger.dto';

@Controller('employee-expenses')
export class EmployeeExpenseController {
  constructor(private readonly service: EmployeeExpenseService) {}

  private resolveCompanyKey(req: any, companyKey?: string): number | undefined {
    if (companyKey) return Number(companyKey);
    return req.user?.company_key ? Number(req.user.company_key) : undefined;
  }

  /** POST /employee-expenses/book-expense  (static path — keep before :id routes) */
  @Post('book-expense')
  async bookExpense(@Body() dto: BookEmployeeExpenseDto, @Req() req: any) {
    return this.service.bookExpense(dto, req.user?.id ?? 1, this.resolveCompanyKey(req));
  }

  @Get('employee-ledger/:employeeKey')
  async getEmployeeLedger(@Param('employeeKey', ParseIntPipe) employeeKey: number) {
    return this.service.getEmployeeLedger(employeeKey);
  }

  @Post('employee-ledger')
  async mapEmployeeLedger(@Body() dto: MapEmployeeLedgerDto) {
    return this.service.mapEmployeeLedger(dto);
  }

  /** GET /employee-expenses/advances */
  @Get('advances')
  async getAdvances(@Req() req: any, @Query('company_key') companyKey?: string) {
    return this.service.getAdvances(this.resolveCompanyKey(req, companyKey));
  }

  /** GET /employee-expenses/advances/:id */
  @Get('advances/:id')
  async getAdvance(@Param('id', ParseIntPipe) id: number) {
    return this.service.getAdvanceDetail(id);
  }

  /** GET /employee-expenses/claims */
  @Get('claims')
  async getClaims(@Req() req: any, @Query('company_key') companyKey?: string) {
    return this.service.getClaims(this.resolveCompanyKey(req, companyKey));
  }

  /** GET /employee-expenses/claims/:id */
  @Get('claims/:id')
  async getClaim(@Param('id', ParseIntPipe) id: number) {
    return this.service.getClaimDetail(id);
  }

  @Post('payments')
  async createPayment(@Body() dto: CreateEmployeeExpensePaymentDto, @Req() req: any) {
    return this.service.createPayment(dto, req.user?.id ?? 1, this.resolveCompanyKey(req));
  }

  @Get('payments/check/:kind/:recordId')
  async checkPayment(@Param('kind') kind: 'advance' | 'claim',
                    @Param('recordId', ParseIntPipe) recordId: number) {
    return this.service.checkPaymentExists(kind, recordId);
  }

  @Get('payments/:paymentId')
  async getPayment(@Param('paymentId', ParseIntPipe) id: number) { return this.service.getPayment(id); }

  @Get('payments/:paymentId/pdf')
  @Header('Content-Type', 'application/pdf')
  async pdf(@Param('paymentId', ParseIntPipe) id: number) {
    return this.service.generatePaymentVoucherPdf(id);
  }

  @Get('payments/:paymentId/voucher')
  async getPaymentVoucher(@Param('paymentId', ParseIntPipe) id: number) {
    return this.service.getPaymentVoucher(id);
  }
}
