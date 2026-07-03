// src/modules/accounting/bank-slip/controllers/bank-slip.controller.ts

import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Res,
} from '@nestjs/common';

import type { Response } from 'express';

import { BankSlipGeneratorService } from '../../bank-slip/services/bank-slip-generator.service';
import { BankSlipTemplateService } from '../../bank-slip/services/bank-slip-template.service';
import { AssignBankDto } from '../../bank-slip/dto/assign-bank.dto';

@Controller('bank-slip')
export class BankSlipController {
  constructor(
    private readonly generatorService: BankSlipGeneratorService,
    private readonly templateService: BankSlipTemplateService,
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