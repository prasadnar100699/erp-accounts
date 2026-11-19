// src/modules/accounting/coa-import/controllers/coa-party-import.controller.ts
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CoaPartyTemplateService } from '../services/coa-party-template.service';
import { CoaPartyImportService } from '../services/coa-party-import.service';
import { CoaPartyImportSessionService } from '../services/coa-party-import-session.service';
import { ImportCoaOptionsDto } from '../dto/import-coa-options.dto';
import {
  CreatePartyImportSessionDto,
  PatchPartyImportSessionRowsDto,
} from '../dto/party-import-session.dto';
import { PARTY_CONFIG, PartyType } from '../config/party-ledger.config';
import { Actor } from '../../coa/decorators/actor.decorator';
import type { AuditActor } from '../../coa/audit/coa-audit.types';

/**
 * Supplier / Client ledger import.
 *
 * Template + validate (preview only):
 *   GET  /accounting/coa/import/suppliers/template?onlyMissing=true
 *   POST /accounting/coa/import/suppliers/validate
 *
 * Session flow (parent selected in UI):
 *   GET  /accounting/coa/import/suppliers/parents
 *   POST /accounting/coa/import/suppliers/sessions   (multipart: file + parentAccountId + …)
 *   GET  /accounting/coa/import/suppliers/sessions/:sessionId
 *   PATCH /accounting/coa/import/suppliers/sessions/:sessionId/rows
 *   POST /accounting/coa/import/suppliers/sessions/:sessionId/confirm
 *   GET  /accounting/coa/import/suppliers/sessions/:sessionId/export
 *
 * Same under /clients/.
 */
@Controller('accounting/coa/import')
export class CoaPartyImportController {
  constructor(
    private readonly templateService: CoaPartyTemplateService,
    private readonly importService: CoaPartyImportService,
    private readonly sessionService: CoaPartyImportSessionService,
  ) {}

  // ── Suppliers: template / validate ──

  @Get('suppliers/template')
  supplierTemplate(
    @Query('onlyMissing') onlyMissing: string,
    @Res() res: Response,
  ) {
    return this.sendTemplate('SUPPLIER', onlyMissing, res);
  }

  @Post('suppliers/validate')
  @UseInterceptors(FileInterceptor('file'))
  validateSuppliers(
    @UploadedFile() file: Express.Multer.File,
    @Body() o: ImportCoaOptionsDto,
  ) {
    return this.importService
      .validate('SUPPLIER', this.need(file), o)
      .then((r) => r.preview);
  }

  // ── Suppliers: session ──

  @Get('suppliers/parents')
  supplierParents() {
    return this.sessionService.listParentOptions('SUPPLIER');
  }

  @Post('suppliers/sessions')
  @UseInterceptors(FileInterceptor('file'))
  createSupplierSession(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: Record<string, string>,
  ) {
    return this.createSession('SUPPLIER', file, body);
  }

  @Get('suppliers/sessions/:sessionId')
  getSupplierSession(@Param('sessionId') sessionId: string) {
    return this.sessionService.getSession('SUPPLIER', sessionId);
  }

  @Patch('suppliers/sessions/:sessionId/rows')
  patchSupplierRows(
    @Param('sessionId') sessionId: string,
    @Body() dto: PatchPartyImportSessionRowsDto,
  ) {
    return this.sessionService.patchRows('SUPPLIER', sessionId, dto.rows);
  }

  @Post('suppliers/sessions/:sessionId/confirm')
  confirmSupplierSession(
    @Param('sessionId') sessionId: string,
    @Actor() actor: AuditActor,
  ) {
    return this.sessionService.confirm('SUPPLIER', sessionId, actor);
  }

  @Get('suppliers/sessions/:sessionId/export')
  async exportSupplierSession(
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
  ) {
    const buffer = await this.sessionService.exportSession('SUPPLIER', sessionId);
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition':
        'attachment; filename="supplier-session-export.xlsx"',
    });
    res.send(buffer);
  }

  // ── Clients: template / validate ──

  @Get('clients/template')
  clientTemplate(
    @Query('onlyMissing') onlyMissing: string,
    @Res() res: Response,
  ) {
    return this.sendTemplate('CLIENT', onlyMissing, res);
  }

  @Post('clients/validate')
  @UseInterceptors(FileInterceptor('file'))
  validateClients(
    @UploadedFile() file: Express.Multer.File,
    @Body() o: ImportCoaOptionsDto,
  ) {
    return this.importService
      .validate('CLIENT', this.need(file), o)
      .then((r) => r.preview);
  }

  // ── Clients: session ──

  @Get('clients/parents')
  clientParents() {
    return this.sessionService.listParentOptions('CLIENT');
  }

  @Post('clients/sessions')
  @UseInterceptors(FileInterceptor('file'))
  createClientSession(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: Record<string, string>,
  ) {
    return this.createSession('CLIENT', file, body);
  }

  @Get('clients/sessions/:sessionId')
  getClientSession(@Param('sessionId') sessionId: string) {
    return this.sessionService.getSession('CLIENT', sessionId);
  }

  @Patch('clients/sessions/:sessionId/rows')
  patchClientRows(
    @Param('sessionId') sessionId: string,
    @Body() dto: PatchPartyImportSessionRowsDto,
  ) {
    return this.sessionService.patchRows('CLIENT', sessionId, dto.rows);
  }

  @Post('clients/sessions/:sessionId/confirm')
  confirmClientSession(
    @Param('sessionId') sessionId: string,
    @Actor() actor: AuditActor,
  ) {
    return this.sessionService.confirm('CLIENT', sessionId, actor);
  }

  @Get('clients/sessions/:sessionId/export')
  async exportClientSession(
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
  ) {
    const buffer = await this.sessionService.exportSession('CLIENT', sessionId);
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition':
        'attachment; filename="client-session-export.xlsx"',
    });
    res.send(buffer);
  }

  // ── helpers ──

  private need(file?: Express.Multer.File): Buffer {
    if (!file) throw new BadRequestException('No file uploaded.');
    return file.buffer;
  }

  private async sendTemplate(
    type: PartyType,
    onlyMissing: string | undefined,
    res: Response,
  ) {
    const buffer = await this.templateService.generate(type, {
      onlyMissing: onlyMissing === 'true',
    });
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${PARTY_CONFIG[type].fileName}"`,
    });
    res.send(buffer);
  }

  /**
   * Multipart body fields arrive as strings — map into CreatePartyImportSessionDto.
   */
  private createSession(
    type: PartyType,
    file: Express.Multer.File | undefined,
    body: Record<string, string>,
  ) {
    const buffer = this.need(file);

    const parentAccountId = Number(body.parentAccountId);
    if (!parentAccountId || Number.isNaN(parentAccountId)) {
      throw new BadRequestException('parentAccountId is required.');
    }

    const fiscalPeriodId = Number(body.fiscalPeriodId);
    if (!fiscalPeriodId || Number.isNaN(fiscalPeriodId)) {
      throw new BadRequestException('fiscalPeriodId is required.');
    }

    if (!body.voucherDate) {
      throw new BadRequestException('voucherDate is required (YYYY-MM-DD).');
    }

    const dto: CreatePartyImportSessionDto = {
      parentAccountId,
      voucherDate: body.voucherDate,
      fiscalPeriodId,
      offsetAccountId: body.offsetAccountId
        ? Number(body.offsetAccountId)
        : undefined,
      updateExisting:
        body.updateExisting === 'true' ||
        body.updateExisting === '1' ||
        body.updateExisting === 'yes',
      defaultCurrency: body.defaultCurrency || undefined,
      companyKey: body.companyKey || undefined,
    };

    return this.sessionService.createSession(type, buffer, dto);
  }
}
