import { Body } from '@nestjs/common';
import { Controller, Get, Post, Param, ParseIntPipe, Query, HttpCode, HttpStatus } from '@nestjs/common';
import { SalesCreditNoteService } from '../services/sales-credit-note.service';
import { CreditNoteSyncService } from '../services/credit-note-sync.service';
import { CreditNoteListQueryDto } from '../dto/credit-note-list-query.dto';
import { PostCreditNoteDto } from '../dto/credit-note-post.dto';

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

  // Must come BEFORE @Get(':id') — otherwise ParseIntPipe rejects
  // "invoices" as a non-numeric id and this route is unreachable.
  @Get('invoices')
  listPostedInvoices(@Query() query: any) {
    return this.salesCreditNoteService.listPostedInvoices(query);
  }

  @Get(':id')
  getById(@Param('id', ParseIntPipe) id: number) {
    return this.salesCreditNoteService.getDetail(id);
  }

  // Read-only — suggests entries only, never posts anything.
  @Get(':id/accounting-preview')
  getAccountingPreview(@Param('id', ParseIntPipe) id: number) {
    return this.creditNoteSyncService.getAccountingPreview(id);
  }

  // Posts EXACTLY the lines the caller supplies (as confirmed by the user
  // in the Accounting Entry modal). No event / event-mapping fallback.
  @Post(':id/post')
  @HttpCode(HttpStatus.OK)
  postToAccounting(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: PostCreditNoteDto,
  ) {
    return this.creditNoteSyncService.syncCreditNote(id, body);
  }
}