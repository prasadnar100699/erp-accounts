import { Body } from '@nestjs/common';
import { Controller, Get, Post, Param, ParseIntPipe, Query, HttpCode, HttpStatus } from '@nestjs/common';
import { SalesCreditNoteService } from '../services/sales-credit-note.service';
import { CreditNoteSyncService } from '../services/credit-note-sync.service';
import { CreditNoteListQueryDto } from '../dto/credit-note-list-query.dto';

@Controller('sales-credit-notes')
export class SalesCreditNoteController {
  constructor(
    private readonly salesCreditNoteService: SalesCreditNoteService,
    private readonly creditNoteSyncService: CreditNoteSyncService,
  ) {}

  @Get()
  list(@Query() query: CreditNoteListQueryDto) {
    return this.salesCreditNoteService.list(query);
  }

  @Get(':id')
  getById(@Param('id', ParseIntPipe) id: number) {
    return this.salesCreditNoteService.getDetail(id);
  }

  @Get(':id/accounting-preview')
  getAccountingPreview(@Param('id', ParseIntPipe) id: number) {
    return this.creditNoteSyncService.getAccountingPreview(id);
  }

  @Post(':id/post')
  @HttpCode(HttpStatus.OK)
  postToAccounting(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: {
      date?: string;
      reference?: string;
      narration?: string;
      lines?: Array<{
        account_id: number;
        debit: number;
        credit: number;
        line_narration?: string;
      }>;
    },
  ) {
    return this.creditNoteSyncService.syncCreditNote(id, body);
  }
}