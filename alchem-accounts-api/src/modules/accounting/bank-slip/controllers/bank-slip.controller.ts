// controllers/bank-slip.controller.ts
import {
  Controller,
  Get,
  Patch,
  Post,
  Param,
  Body,
  Res,
  Req,
  ParseIntPipe,
  UsePipes,
  ValidationPipe,
  HttpCode,
} from '@nestjs/common';
import type { Response, Request } from 'express';
import { BankSlipTemplateService } from '../services/bank-slip-template.service';
import { BankSlipGeneratorService } from '../services/bank-slip-generator.service';
import { AssignBankDto } from '../dto/assign-bank.dto';

type UserRequest = Request & { user?: any };

@Controller()
export class BankSlipController {
  constructor(
    private readonly templateService: BankSlipTemplateService,
    private readonly generatorService: BankSlipGeneratorService,
  ) {}

  // 1. GET /bank-slip-templates
  @Get('bank-slip-templates')
  async list() {
    return this.templateService.findAll();
  }

  // 2. GET /bank-slip-templates/:id
  @Get('bank-slip-templates/:id')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.templateService.findOne(id);
  }

  // 3. PATCH /bank-slip-templates/:id/assign-bank
  @Patch('bank-slip-templates/:id/assign-bank')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async assignBank(@Param('id', ParseIntPipe) id: number, @Body() dto: AssignBankDto) {
    return this.templateService.assignBank(id, dto);
  }

  // 4. POST /payments/:paymentId/generate-slip
  @Post('payments/:paymentId/generate-slip')
  @HttpCode(201)
  async generateSlip(@Param('paymentId', ParseIntPipe) paymentId: number, @Req() req: UserRequest) {
    return this.generatorService.generateSlip(paymentId, req.user);
  }

  // 5. GET /payments/:paymentId/slip
  @Get('payments/:paymentId/slip')
  async getSlip(@Param('paymentId', ParseIntPipe) paymentId: number, @Res() res: Response) {
    const buffer = await this.generatorService.getSlipBuffer(paymentId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="slip_${paymentId}.pdf"`);
    res.send(buffer);
  }
}