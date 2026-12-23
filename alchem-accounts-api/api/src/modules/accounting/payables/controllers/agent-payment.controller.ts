// src/modules/accounting/expenses/controllers/agent-payment.controller.ts

import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Post,
  Patch,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as fs from 'fs';
import { extname, relative, resolve } from 'path';
import { Request } from 'express';

import { AgentPaymentService } from '../services/agent-payment.service';
import { CreateAgentPaymentDto } from '../dto/agent/create-agent-payment.dto';
import { CreateInternationalAgentPaymentDto } from '../dto/agent/create-international-agent-payment.dto';
import { ConfirmAgentPaymentDto } from '../dto/agent/confirm-agent-payment.dto';
import { UpdateAgentOvpDto } from '../dto/agent/update-agent-ovp.dto';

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

  /** PATCH /agent-payments/:paymentId/ovp — mark an agent payment as sent to bank. */
  @Patch(':paymentId/ovp')
  @UseInterceptors(
    FileInterceptor('document', {
      storage: diskStorage({
        destination: (_req, _file, callback) => {
          const uploadDir = resolve(process.cwd(), 'storage', 'agent-ovp-documents');
          fs.mkdirSync(uploadDir, { recursive: true });
          callback(null, uploadDir);
        },
        filename: (_req, file, callback) => {
          callback(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${extname(file.originalname || 'file')}`);
        },
      }),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async markOvpSent(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Body() dto: UpdateAgentOvpDto,
    @UploadedFile() file: any,
    @Req() req: AuthRequest,
  ) {
    const document = file?.path
      ? { path: relative(process.cwd(), file.path).split('\\').join('/'), name: file.originalname || file.filename }
      : undefined;
    return this.agentPaymentService.markOvpSent(paymentId, dto, document, req.user?.id ?? 1);
  }

  /**
   * PATCH /agent-payments/:paymentId/reject-bank-sent
   * Body: { reason: string }
   */
  @Patch(':paymentId/reject-bank-sent')
  async rejectBankSentPayment(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Body('reason') reason: string,
    @Req() req: AuthRequest,
  ) {
    return this.agentPaymentService.rejectBankSentPayment(
      paymentId,
      reason,
      req.user?.id ?? 1,
    );
  }

  /** POST /agent-payments/:paymentId/upload-swift */
  @Post(':paymentId/upload-swift')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, callback) => {
          const uploadDir = resolve(process.cwd(), 'storage', 'agent-swift-documents');
          fs.mkdirSync(uploadDir, { recursive: true });
          callback(null, uploadDir);
        },
        filename: (_req, file, callback) => {
          callback(null, `AGENT_SWIFT_${Date.now()}_${Math.round(Math.random() * 1e9)}${extname(file.originalname || 'file')}`);
        },
      }),
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter(_req, file, callback) {
        const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
        if (!allowed.includes(file.mimetype)) {
          return callback(new BadRequestException('Only PDF, JPG and PNG files are allowed'), false);
        }
        callback(null, true);
      },
    }),
  )
  async uploadSwiftCopy(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @UploadedFile() file: any,
    @Req() req: AuthRequest,
  ) {
    if (!file) throw new BadRequestException('SWIFT document is required.');
    return this.agentPaymentService.uploadSwiftCopy(
      paymentId,
      {
        path: relative(process.cwd(), file.path).split('\\').join('/'),
        originalname: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
      },
      req.user?.id ?? 1,
    );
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
