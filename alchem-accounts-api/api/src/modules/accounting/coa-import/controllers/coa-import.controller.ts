// src/modules/accounting/coa-import/controllers/coa-import.controller.ts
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
import { CoaImportTemplateService } from '../services/coa-import-template.service';
import { CoaImportService } from '../services/coa-import.service';
import { CoaImportRepository } from '../repository/coa-import.repository';
import { ImportCoaOptionsDto } from '../dto/import-coa-options.dto';
import { CoaImportPreviewDto } from '../dto/coa-import-preview.dto';
import { CoaImportRowResultDto } from '../dto/coa-import-row.dto';
import { Actor } from '../../coa/decorators/actor.decorator';
import type { AuditActor } from '../../coa/audit/coa-audit.types';

@Controller('accounting/coa/import')
export class CoaImportController {
  constructor(
    private readonly templateService: CoaImportTemplateService,
    private readonly importService: CoaImportService,
    private readonly coaImportRepo: CoaImportRepository,
  ) {}

  @Get('template')
  async downloadTemplate(@Res() res: Response) {
    const buffer = await this.templateService.generate();
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition':
        'attachment; filename="coa-import-template.xlsx"',
    });
    res.send(buffer);
  }

  /** Step 1: parse + validate only. Nothing is written to the database. */
  @Post('validate')
  @UseInterceptors(FileInterceptor('file'))
  async validateImport(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: ImportCoaOptionsDto,
  ): Promise<CoaImportPreviewDto> {
    if (!file) {
      throw new BadRequestException('No file uploaded.');
    }
    const rows = await this.importService.parseFile(file.buffer);
    if (rows.length === 0) {
      throw new BadRequestException(
        'The sheet has no data rows. Add at least one account.',
      );
    }
    return this.importService.validate(rows, options);
  }

  /**
   * Step 2: re-validates, then creates/updates accounts in parent-first order
   * inside one transaction.
   */
  @Post('confirm')
  @UseInterceptors(FileInterceptor('file'))
  async confirmImport(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: ImportCoaOptionsDto,
    @Actor() actor: AuditActor,
  ) {
    if (!file) {
      throw new BadRequestException('No file uploaded.');
    }

    const rows = await this.importService.parseFile(file.buffer);
    const preview = await this.importService.validate(rows, options);

    if (!preview.canProceed) {
      throw new BadRequestException({
        message:
          'Cannot import: the sheet has errors. Fix them and validate again.',
        preview,
      });
    }

    // Map preview rows → CoaImportRowResultDto for the repository
    const validRows: CoaImportRowResultDto[] = preview.rows
      .filter((r) => r.status === 'VALID')
      .map((r) => ({
        rowNumber: r.rowNumber,
        accountCode: r.accountCode,
        accountName: r.accountName,
        accountType: r.accountType || 'ASSET',
        isGroup: r.isGroup,
        parentCode: r.parentCode,
        normalBalance: r.normalBalance,
        currency: r.currency,
        allowPosting: r.allowPosting ?? !r.isGroup,
        description: r.description,
        isActive: r.isActive !== false,
        status: 'VALID' as const,
        errors: r.errors || [],
        alreadyExists: r.alreadyExists,
        existingAccountId: r.existingAccountId,
      }));

    const result = await this.coaImportRepo.postBatch(
      validRows,
      options,
      undefined,
      { ...actor, source: 'IMPORT', batchId: `coa-import-${Date.now()}` },
    );

    return {
      success: true,
      created: result.created,
      updated: result.updated,
      total: validRows.length,
      groupCount: preview.groupCount,
      ledgerCount: preview.ledgerCount,
      accountIds: result.accountIds,
    };
  }
}
