// src/modules/accounting/ap/controllers/ap.controller.ts
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage, memoryStorage } from 'multer';
import { extname, relative, resolve } from 'path';
import type { Request, Response } from 'express';
import {
  ApService,
  SupplierAgingResponse,
  SupplierPaymentResponse,
  SupplierWithInvoicesResponse,
} from '../services/ap.service';
import * as fs from 'fs';
import { SupplierResponse } from '../dto/supplier-response.dto';
import { Patch } from '@nestjs/common';
import { UpdateOvpDto } from '../dto/update-ovp.dto';
import { PaymentWorkflowService } from '../services/payment-workflow.service';
import { PurchaseInvoiceService } from '../services/purchase-invoice.service';
import type { PurchaseInvoiceQuery } from '../services/purchase-invoice.service';
import { CreateSupplierVoucherDto } from '../dto/create-supplier-voucher.dto';
import { CompletePaymentDto } from '../dto/complete-payment.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { RejectPaymentDto } from '../dto/reject-payment.dto';
import { SupplierPaymentsQueryDto } from '../dto/supplier-payments-query.dto';

type UserRequest = Request & { user?: any };

@Controller('ap')
@UseGuards(JwtAuthGuard)
export class ApController {
  constructor(
    private readonly apService: ApService,
    private readonly paymentWorkflowService: PaymentWorkflowService,
    private readonly purchaseInvoiceService: PurchaseInvoiceService,
  ) {}

  @Get('suppliers')
  async getSuppliers(): Promise<SupplierResponse[]> {
    return this.apService.getSuppliers();
  }

  @Get('purchase-invoices')
  getPurchaseInvoices(@Query() query: PurchaseInvoiceQuery) {
    return this.purchaseInvoiceService.list(query);
  }

  @Get('purchase-invoices/filters')
  getPurchaseInvoiceFilters(
    @Query('companyKey') companyKey?: string,
    @Query('includeAllStatuses') includeAllStatuses?: string,
  ) {
    return this.purchaseInvoiceService.filters(companyKey, includeAllStatuses);
  }

  @Get('suppliers/:supplier_id')
  async getSupplierDetail(
    @Param('supplier_id', ParseIntPipe) supplierId: number,
  ): Promise<SupplierWithInvoicesResponse> {
    try {
      return await this.apService.getSupplierDetail(supplierId);
    } catch (error: unknown) {
      if (error instanceof Error && error.message === 'Supplier not found') {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get('supplier-payments')
  async getSupplierPayments(
    @Query() query: SupplierPaymentsQueryDto,
  ): Promise<SupplierPaymentResponse[]> {
    const parsedFiscalPeriodId = query.fiscal_period_id
      ? Number(query.fiscal_period_id)
      : undefined;
    const payments = await this.apService.getSupplierPayments(
      parsedFiscalPeriodId,
      query.fromDate,
      query.toDate,
    );
    const ids = [...new Set(payments.map((x) => Number(x.source_payment_waiting_id)).filter(Boolean))];
    if (!ids.length) return payments;

    // Same query as the Purchase Invoices page, so both screens show the same values.
    const { data } = await this.purchaseInvoiceService.list({
      waitingIds: ids.join(','),
      includeAllStatuses: 'true',
      limit: '5000',
    });
    const byId = new Map(data.map((row) => [row.id, row]));
    return payments.map((x) => ({ ...x, purchase: byId.get(Number(x.source_payment_waiting_id)) }));
  }

  @Post('supplier-payments/create-voucher')
  @UseGuards(JwtAuthGuard)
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

  @Post('payments/:paymentId/regenerate-slip')
  async regenerateBankSlip(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Req() request: UserRequest,
  ) {
    return this.apService.regenerateBankSlip(paymentId, request.user);
  }

  @Get('payments/:paymentId/slip-info')
  async getBankSlipInfo(@Param('paymentId', ParseIntPipe) paymentId: number) {
    return this.apService.getBankSlipInfo(paymentId);
  }

  @Get('payments/:paymentId/slip')
  async downloadBankSlip(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Res() res: Response,
  ) {
    // getBankSlipBuffer already throws NotFoundException on missing file/record —
    // let Nest's exception filter turn that into a proper 404 JSON response
    // instead of swallowing it here.
    const buffer = await this.apService.getBankSlipBuffer(paymentId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="BankSlip_${paymentId}.pdf"`);
    res.send(buffer);
  }
  
  @Post('payments/:paymentId/upload-proof')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (req, file, callback) => {
          const uploadDir = resolve(process.cwd(), 'storage', 'payment-proofs');
          fs.mkdirSync(uploadDir, { recursive: true });
          callback(null, uploadDir);
        },
        filename: (req, file, callback) => {
          const ext = extname(file.originalname || 'file');
          const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
          callback(null, uniqueName);
        },
      }),
      limits: {
        fileSize: 10 * 1024 * 1024,
      },
      fileFilter(req, file, callback) {
        const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
        if (!allowed.includes(file.mimetype)) {
          return callback(new Error('Only PDF, JPG and PNG files are allowed'), false);
        }
        callback(null, true);
      },
    }),
  )
  async uploadProof(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @UploadedFile('file') file: any,
  ) {
    if (!file) {
      throw new BadRequestException('No proof file uploaded');
    }

    const relativePath = relative(process.cwd(), file.path).split('\\').join('/');

    return {
      success: true,
      paymentId,
      path: relativePath,
      filename: file.filename,
      mimetype: file.mimetype,
    };
  }

  @Post('payments/:paymentId/upload-swift')
  @UseInterceptors(
    FileInterceptor('file', {
      // Keep the upload in memory because NestJS forwards it to the Java
      // document service. No SWIFT file is persisted on the Accounts EC2 disk.
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter(_req, file, callback) {
        const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
        const allowedExtensions = ['.pdf', '.jpg', '.jpeg', '.png'];
        const ext = extname(file.originalname || '').toLowerCase();
        if (!allowed.includes(file.mimetype) || !allowedExtensions.includes(ext)) {
          return callback(
            new BadRequestException('Only PDF, JPG and PNG files are allowed'),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  async uploadSwiftCopy(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @UploadedFile() file: any,
    @Req() request: UserRequest,
  ) {
    if (!file?.buffer) throw new BadRequestException('SWIFT document is required.');
    return this.paymentWorkflowService.uploadSwiftCopy(
      paymentId,
      {
        buffer: file.buffer,
        originalname: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
      },
      request.user,
      request.headers.authorization,
    );
  }

  @Post('payments/:paymentId/complete')
  @UseInterceptors(
    FileInterceptor('proof_file', {
      storage: memoryStorage(),
      limits: {
        fileSize: 10 * 1024 * 1024,
      },
      fileFilter(req, file, callback) {
        const allowed = [
          'application/pdf',
          'image/jpeg',
          'image/png',
        ];

        if (!allowed.includes(file.mimetype)) {
          return callback(
            new Error('Only PDF, JPG and PNG files are allowed'),
            false,
          );
        }

        callback(null, true);
      },
    }),
  )
  async completePayment(
    @Param('paymentId', ParseIntPipe)
    paymentId: number,

    @Body()
    dto: CompletePaymentDto,

    @UploadedFile('proof_file')
    proofFile: any,

    @Req()
    request: UserRequest,
  ) {
    const proofPath = proofFile?.path
      ? relative(process.cwd(), proofFile.path).split('\\').join('/')
      : dto.proof_file_path ?? null;

    return this.apService.completePayment(
      paymentId,
      dto,
      proofPath,
      request.user,
    );
  }

  @Get('aging')
  async getAging(@Query('date') date?: string): Promise<SupplierAgingResponse[]> {
    return this.apService.getAging(date);
  }

  @Get('banks/mapped')
  async getMappedBanks() {
    return this.apService.getMappedBanks();
  }

  @Patch('payments/:paymentId/ovp')
  @UseInterceptors(
    FileInterceptor('document', {
      storage: diskStorage({
        destination: (req, file, callback) => {
          const uploadDir = resolve(process.cwd(), 'storage', 'ovp-documents');
          fs.mkdirSync(uploadDir, { recursive: true });
          callback(null, uploadDir);
        },
        filename: (req, file, callback) => {
          const ext = extname(file.originalname || 'file');
          callback(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
        },
      }),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async markOvpSent(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Body() dto: UpdateOvpDto,
    @UploadedFile('document') file: any,
    @Req() request: UserRequest,
  ) {
    const doc = file?.path
      ? {
          path: relative(process.cwd(), file.path).split('\\').join('/'),
          name: file.originalname || file.filename,
        }
      : undefined;

    return this.paymentWorkflowService.markOvpSent(
      paymentId,
      dto,
      request.user,
      doc,
    );
  }

  @Patch('payments/:paymentId/reject')
  async rejectPayment(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Body() dto: RejectPaymentDto,
    @Req() request: UserRequest,
  ) {
    return this.paymentWorkflowService.rejectPayment(
      paymentId,
      dto,
      request.user,
    );
  }
}