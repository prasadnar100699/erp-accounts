import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { AgentInvoiceService } from '../services/agent-invoice.service';

@Controller('agent-invoices')
export class AgentInvoiceController {
  constructor(private readonly agentInvoiceService: AgentInvoiceService) {}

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
}