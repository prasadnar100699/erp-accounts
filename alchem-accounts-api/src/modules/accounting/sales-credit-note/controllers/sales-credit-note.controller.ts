import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { SalesCreditNoteService } from '../services/sales-credit-note.service';
import { CreditNoteListQueryDto } from '../dto/credit-note-list-query.dto';

@Controller('sales-credit-notes')
export class SalesCreditNoteController {
  constructor(private readonly salesCreditNoteService: SalesCreditNoteService) {}

  @Get()
  list(@Query() query: CreditNoteListQueryDto) {
    return this.salesCreditNoteService.list(query);
  }

  @Get(':id')
  getById(@Param('id', ParseIntPipe) id: number) {
    return this.salesCreditNoteService.getDetail(id);
  }
}