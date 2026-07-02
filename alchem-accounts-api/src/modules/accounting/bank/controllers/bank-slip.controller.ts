import { Controller, Get, Query, Param, Res, HttpCode, BadRequestException } from '@nestjs/common';
import { BankSlipService } from '../services/bank-slip.service';
import type { Response } from 'express';

@Controller('banks')
export class BankSlipController {
  constructor(private readonly service: BankSlipService) {}

  @Get('bcb-slip/pdf')
  @HttpCode(200)
  async getBcbSlip(@Res() res: Response) {
    const pdf = await this.service.generateBankSlip('bcb');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="BCB_Bank_Slip.pdf"');
    res.send(pdf);
  }

  @Get('slip/:bank_code/pdf')
  @HttpCode(200)
  async getBankSlip(@Param('bank_code') bankCode: string, @Res() res: Response) {
    const pdf = await this.service.generateBankSlip(bankCode);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${bankCode.toUpperCase()}_Bank_Slip.pdf"`);
    res.send(pdf);
  }

  @Get('slip/pdf')
  @HttpCode(200)
  async getBankSlipGeneric(
    @Query('bank') bank: string | undefined,
    @Query('template_uid') templateUid: string | undefined,
    @Query('payment_id') paymentId: string | undefined,
    @Query('empty_template') emptyTemplate: string | undefined,
    @Res() res: Response,
  ) {
    const empty = emptyTemplate === 'true' || emptyTemplate === '1';
    const pdf = await this.service.generateBankSlipGeneric({ bank, templateUid, paymentId: paymentId ? Number(paymentId) : undefined, emptyTemplate: empty });
    const filename = `inline; filename="${(bank || templateUid || 'bank').toString().toUpperCase()}_Bank_Slip.pdf"`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', filename);
    res.send(pdf);
  }

  @Get('slip/demo')
  @HttpCode(200)
  async demo(@Res() res: Response) {
    const pdf = await this.service.generateDemoSlip();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="demo-bank-slip.pdf"');
    res.send(pdf);
  }
}
