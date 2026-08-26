// src/modules/accounting/bank/controllers/bank-slip.controller.ts

import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';

import type { Response } from 'express';

import { BankSlipGeneratorService } from '../../bank-slip/services/bank-slip-generator.service';
import { BankSlipTemplateService } from '../../bank-slip/services/bank-slip-template.service';
import { AssignBankDto } from '../../bank-slip/dto/assign-bank.dto';
import { BankSlipService } from '../services/bank-slip.service';

@Controller('bank-slip')
export class BankSlipController {
  constructor(
    private readonly generatorService: BankSlipGeneratorService,
    private readonly templateService: BankSlipTemplateService,
    private readonly slipService: BankSlipService,
  ) {}

  // ============================================================
  // BANK SLIP TEMPLATES
  // ============================================================

  @Get('templates')
  async getTemplates() {
    return this.templateService.findAll();
  }

  @Get('templates/:id')
  async getTemplate(
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.templateService.findOne(id);
  }

  @Patch('templates/:id/assign-bank')
  async assignBank(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AssignBankDto,
  ) {
    return this.templateService.assignBank(id, dto);
  }

  // ============================================================
  // TEMPLATE PREVIEW (empty/sample data, no payment involved)
  // Must be declared BEFORE the ':paymentId' routes below, otherwise
  // NestJS/ParseIntPipe will try to parse "pdf" as a paymentId and 400.
  //
  // Used by the frontend's "Manage Slip Templates" preview eye icon:
  //   GET /bank-slip/slip/pdf?bank=BCB&empty_template=true
  // ============================================================

  @Get('slip/pdf')
  async previewSlip(
    @Query('bank') bank: string,
    @Query('template_uid') templateUid: string,
    @Query('empty_template') emptyTemplate: string,
    @Res() res: Response,
  ) {
    const pdf = await this.slipService.generateBankSlipGeneric({
      bank,
      templateUid,
      emptyTemplate: String(emptyTemplate).toLowerCase() === 'true',
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="preview_${(bank || templateUid || 'template').toUpperCase()}.pdf"`,
    );
    res.send(pdf);
  }

  // ============================================================
  // GENERATE BANK SLIP
  // ============================================================

  @Post('generate/:paymentId')
  async generateSlip(
    @Param('paymentId', ParseIntPipe)
    paymentId: number,
  ) {
    return this.generatorService.generateSlip(
      paymentId,
      {
        id: 0,
      },
    );
  }

  // ============================================================
  // VIEW PDF
  // ============================================================

  @Get(':paymentId')
  async viewSlip(
    @Param('paymentId', ParseIntPipe)
    paymentId: number,
    @Res() res: Response,
  ) {
    const pdf =
      await this.generatorService.getSlipBuffer(
        paymentId,
      );

    res.setHeader(
      'Content-Type',
      'application/pdf',
    );

    res.setHeader(
      'Content-Disposition',
      `inline; filename="BankSlip_${paymentId}.pdf"`,
    );

    res.send(pdf);
  }

  // ============================================================
  // DOWNLOAD PDF
  // ============================================================

  @Get('download/:paymentId')
  async downloadSlip(
    @Param('paymentId', ParseIntPipe)
    paymentId: number,
    @Res() res: Response,
  ) {
    const pdf =
      await this.generatorService.getSlipBuffer(
        paymentId,
      );

    res.setHeader(
      'Content-Type',
      'application/pdf',
    );

    res.setHeader(
      'Content-Disposition',
      `attachment; filename="BankSlip_${paymentId}.pdf"`,
    );

    res.send(pdf);
  }
}