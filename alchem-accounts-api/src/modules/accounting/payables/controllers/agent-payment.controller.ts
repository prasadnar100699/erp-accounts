// src/modules/accounting/expenses/controllers/agent-payment.controller.ts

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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';

import { AgentPaymentService } from '../services/agent-payment.service';
import { CreateAgentPaymentDto } from '../dto/agent/create-agent-payment.dto';
import { CreateInternationalAgentPaymentDto } from '../dto/agent/create-international-agent-payment.dto';
import { ConfirmAgentPaymentDto } from '../dto/agent/confirm-agent-payment.dto';

type AuthRequest = Request & {
  user?: {
    id: number;
    username?: string;
    company_key?: number;
    branch_id?: number;
  };
};

@Controller('agent-payments')
export class AgentPaymentController {
  constructor(private readonly agentPaymentService: AgentPaymentService) {}

  /**
   * GET /agent-payments/accounting-preview
   */
  @Get('accounting-preview')
  async getAccountingPreview() {
    return this.agentPaymentService.getAccountingPreview();
  }

  /**
   * POST /agent-payments
   *
   * Creates a domestic agent payment. Renamed from the old
   * ":paymentWaitingId/create-voucher" path — this endpoint creates a
   * payment, not an accounting voucher (accounting is already completed
   * during synchronization).
   */
  @Post()
  async createPayment(
    @Body()
    dto: CreateAgentPaymentDto,

    @Req()
    req: AuthRequest,
  ) {
    const paymentWaitingId = dto.payment_waiting_id;
    return this.agentPaymentService.createPayment(paymentWaitingId, dto, req.user?.id ?? 1);
  }

  /**
   * POST /agent-payments/:paymentWaitingId/create-international-payment
   */
  @Post(':paymentWaitingId/create-international-payment')
  async createInternationalPayment(
    @Param('paymentWaitingId', ParseIntPipe)
    paymentWaitingId: number,

    @Body()
    dto: CreateInternationalAgentPaymentDto,

    @Req()
    req: AuthRequest,
  ) {
    return this.agentPaymentService.createInternationalPayment(
      paymentWaitingId,
      dto,
      req.user?.id ?? 1,
    );
  }

  /**
   * GET /agent-payments
   */
  @Get()
  async getPayments(@Query('payment_waiting_id') paymentWaitingId?: string) {
    return this.agentPaymentService.getPayments(
      paymentWaitingId ? Number(paymentWaitingId) : undefined,
    );
  }

  /**
   * GET /agent-payments/check/:paymentWaitingId
   */
  @Get('check/:paymentWaitingId')
  async checkPaymentExists(@Param('paymentWaitingId', ParseIntPipe) paymentWaitingId: number) {
    return this.agentPaymentService.checkPaymentExists(paymentWaitingId);
  }

  /**
   * GET /agent-payments/:paymentId
   */
  @Get(':paymentId')
  async getPayment(@Param('paymentId', ParseIntPipe) paymentId: number) {
    return this.agentPaymentService.getPayment(paymentId);
  }

  /**
   * GET /agent-payments/:paymentId/pdf
   */
  @Get(':paymentId/pdf')
  @Header('Content-Type', 'application/pdf')
  async downloadVoucherPdf(@Param('paymentId', ParseIntPipe) paymentId: number) {
    return this.agentPaymentService.generatePaymentVoucherPdf(paymentId);
  }

  /**
   * POST /agent-payments/:paymentId/generate-bank-slip
   */
  @Post(':paymentId/generate-bank-slip')
  async generateBankSlip(@Param('paymentId', ParseIntPipe) paymentId: number) {
    return this.agentPaymentService.generateBankSlip(paymentId);
  }

  /**
   * GET /agent-payments/:paymentId/bank-slip
   */
  @Get(':paymentId/bank-slip')
  @Header('Content-Type', 'application/pdf')
  async downloadBankSlip(@Param('paymentId', ParseIntPipe) paymentId: number) {
    return this.agentPaymentService.downloadBankSlip(paymentId);
  }

  /**
   * POST /agent-payments/:paymentId/confirm-payment
   */
  @Post(':paymentId/confirm-payment')
  @UseInterceptors(FileInterceptor('payment_proof'))
  async confirmPayment(
    @Param('paymentId', ParseIntPipe)
    paymentId: number,

    @Body()
    dto: ConfirmAgentPaymentDto,

    @UploadedFile()
    paymentProof: Express.Multer.File,

    @Req()
    req: AuthRequest,
  ) {
    return this.agentPaymentService.confirmPayment(paymentId, dto, paymentProof, req.user?.id ?? 1);
  }

  /**
   * POST /agent-payments/:paymentId/regenerate-bank-slip
   */
  @Post(':paymentId/regenerate-bank-slip')
  async regenerateBankSlip(@Param('paymentId', ParseIntPipe) paymentId: number) {
    return this.agentPaymentService.regenerateBankSlip(paymentId);
  }
}