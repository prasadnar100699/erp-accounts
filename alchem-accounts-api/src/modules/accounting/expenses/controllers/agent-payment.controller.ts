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
  BadRequestException,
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
   * POST /agent-payments/:paymentWaitingId/create-voucher
   */
  @Post(':paymentWaitingId/create-voucher')
  async createPayment(
    @Param('paymentWaitingId', ParseIntPipe)
    paymentWaitingId: number,

    @Body()
    dto: CreateAgentPaymentDto,

    @Req()
    req: AuthRequest,
  ) {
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

  @Post('create-voucher')
    async createPaymentCompatibility(
    @Body() body: CreateAgentPaymentDto,   // Note: DTO already has payment_waiting_id
    @Req() req: AuthRequest,
    ) {
    const paymentWaitingId = body.payment_waiting_id;
    if (!paymentWaitingId) {
        throw new BadRequestException('payment_waiting_id is required');
    }

    // Remove it from DTO before passing (optional, since service ignores extra fields)
    const { payment_waiting_id, ...dtoRest } = body;

    return this.agentPaymentService.createPayment(
        Number(paymentWaitingId),
        { ...dtoRest } as CreateAgentPaymentDto,
        req.user?.id ?? 1,
    );
  }
}