// src/modules/accounting/opening-balance/controllers/opening-balance.controller.ts
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

import { OpeningBalanceTemplateService } from '../services/opening-balance-template.service';
import { OpeningBalanceImportService } from '../services/opening-balance-import.service';
import { OpeningBalanceRepository } from '../repositories/opening-balance.repository';
import { ImportOpeningBalanceOptionsDto } from '../dto/import-opening-balance.dto';
import { OpeningBalancePreviewDto } from '../dto/opening-balance-preview.dto';

@Controller('accounting/opening-balance')
export class OpeningBalanceController {
  constructor(
    private readonly templateService: OpeningBalanceTemplateService,
    private readonly importService: OpeningBalanceImportService,
    private readonly openingBalanceRepo: OpeningBalanceRepository,
  ) {}

  @Get('template')
  async downloadTemplate(@Res() res: Response) {
    const buffer = await this.templateService.generate();

    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="opening-balance-template.xlsx"',
    });
    res.send(buffer);
  }

  // Step 1: parse + validate only. Nothing is written to the database here.
  @Post('validate')
  @UseInterceptors(FileInterceptor('file'))
  async validateImport(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: ImportOpeningBalanceOptionsDto,
  ): Promise<OpeningBalancePreviewDto> {
    if (!file) {
      throw new BadRequestException('No file uploaded.');
    }

    const rows = await this.importService.parseFile(file.buffer);
    if (rows.length === 0) {
      throw new BadRequestException('The sheet has no data rows.');
    }

    return this.importService.validate(rows, options);
  }

  // Step 2: re-validates (never trust the client's cached preview), then
  // posts the single opening-balance voucher if — and only if — it's clean.
  @Post('confirm')
  @UseInterceptors(FileInterceptor('file'))
  async confirmImport(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: ImportOpeningBalanceOptionsDto,
  ) {
    if (!file) {
      throw new BadRequestException('No file uploaded.');
    }

    const rows = await this.importService.parseFile(file.buffer);
    const preview = await this.importService.validate(rows, options);

    if (!preview.canProceed) {
      throw new BadRequestException({
        message: 'Cannot post: the sheet has errors, or debits and credits do not balance.',
        preview,
      });
    }

    const validRows = preview.rows.filter((r) => r.status === 'VALID');
    const result = await this.openingBalanceRepo.postBatch(validRows, options);

    return {
      success: true,
      journalId: result.journalId,
      voucherNumber: result.voucherNumber,
      accountsPosted: validRows.length,
      totalDebit: preview.totalDebit,
      totalCredit: preview.totalCredit,
    };
  }
}