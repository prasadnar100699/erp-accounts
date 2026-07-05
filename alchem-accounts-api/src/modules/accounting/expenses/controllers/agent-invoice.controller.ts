import { Request } from 'express';
import {
  Controller,
  Get,
  Post,
  Param,
  Req,
  Res,
  ParseIntPipe,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { AgentInvoiceService } from '../services/agent-invoice.service';
import { ExpenseAccountingService } from '../services/expense-accounting.service';

type AuthRequest = Request & {
  user?: {
    id: number;
    username?: string;
    company_key?: number;
    branch_id?: number;
  };
};

@Controller('agent-invoices')
export class AgentInvoiceController {
  constructor(
    private readonly agentInvoiceService: AgentInvoiceService,
    private readonly expenseAccountingService: ExpenseAccountingService,
  ) {}

  @Get()
  async getInvoices() {
    return this.agentInvoiceService.getInvoices();
  }

  @Get(':paymentWaitingId')
  async getInvoice(
    @Param('paymentWaitingId', ParseIntPipe) paymentWaitingId: number,
  ) {
    return this.agentInvoiceService.getInvoiceDetail(paymentWaitingId);
  }

  @Get(':paymentWaitingId/accounting-preview')
  async accountingPreview(
    @Param('paymentWaitingId', ParseIntPipe) paymentWaitingId: number,
  ) {
    return this.expenseAccountingService.getAgentAccountingPreview(paymentWaitingId);
  }

  @Post(':paymentWaitingId/create-voucher')
    async createVoucher(
    @Param('paymentWaitingId', ParseIntPipe)
    paymentWaitingId: number,

    @Req() req: AuthRequest,
    ) {
    return this.expenseAccountingService.createAgentVoucher(
        paymentWaitingId,
        req.user?.id,
    );
  }
}