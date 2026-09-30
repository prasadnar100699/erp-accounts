// src/modules/accounting/coa-import/controllers/coa-party-import.controller.ts
import {
  BadRequestException, Body, Controller, Get, Post, Query, Res,
  UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CoaPartyTemplateService } from '../services/coa-party-template.service';
import { CoaPartyImportService } from '../services/coa-party-import.service';
import { ImportCoaOptionsDto } from '../dto/import-coa-options.dto';
import { PARTY_CONFIG, PartyType } from '../config/party-ledger.config';

/**
 * Separate import flow for Supplier and Client ledgers.
 *   GET  /accounting/coa/import/suppliers/template?onlyMissing=true
 *   POST /accounting/coa/import/suppliers/validate   (multipart: file, updateExisting, defaultCurrency)
 *   POST /accounting/coa/import/suppliers/confirm
 * and the same three under /clients/.
 */
@Controller('accounting/coa/import')
export class CoaPartyImportController {
  constructor(
    private readonly templateService: CoaPartyTemplateService,
    private readonly importService: CoaPartyImportService,
  ) {}

  // ── Suppliers ──
  @Get('suppliers/template')
  supplierTemplate(@Query('onlyMissing') onlyMissing: string, @Res() res: Response) {
    return this.sendTemplate('SUPPLIER', onlyMissing, res);
  }

  @Post('suppliers/validate')
  @UseInterceptors(FileInterceptor('file'))
  validateSuppliers(@UploadedFile() file: Express.Multer.File, @Body() o: ImportCoaOptionsDto) {
    return this.importService.validate('SUPPLIER', this.need(file), o).then((r) => r.preview);
  }

  @Post('suppliers/confirm')
  @UseInterceptors(FileInterceptor('file'))
  confirmSuppliers(@UploadedFile() file: Express.Multer.File, @Body() o: ImportCoaOptionsDto) {
    return this.importService.confirm('SUPPLIER', this.need(file), o);
  }

  // ── Clients ──
  @Get('clients/template')
  clientTemplate(@Query('onlyMissing') onlyMissing: string, @Res() res: Response) {
    return this.sendTemplate('CLIENT', onlyMissing, res);
  }

  @Post('clients/validate')
  @UseInterceptors(FileInterceptor('file'))
  validateClients(@UploadedFile() file: Express.Multer.File, @Body() o: ImportCoaOptionsDto) {
    return this.importService.validate('CLIENT', this.need(file), o).then((r) => r.preview);
  }

  @Post('clients/confirm')
  @UseInterceptors(FileInterceptor('file'))
  confirmClients(@UploadedFile() file: Express.Multer.File, @Body() o: ImportCoaOptionsDto) {
    return this.importService.confirm('CLIENT', this.need(file), o);
  }

  private need(file?: Express.Multer.File): Buffer {
    if (!file) throw new BadRequestException('No file uploaded.');
    return file.buffer;
  }

  private async sendTemplate(type: PartyType, onlyMissing: string | undefined, res: Response) {
    const buffer = await this.templateService.generate(type, { onlyMissing: onlyMissing === 'true' });
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${PARTY_CONFIG[type].fileName}"`,
    });
    res.send(buffer);
  }
}