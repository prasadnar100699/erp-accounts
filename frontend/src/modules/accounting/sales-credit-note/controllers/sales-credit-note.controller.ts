import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  ParseIntPipe,
  Query,
  HttpCode,
  HttpStatus,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SalesCreditNoteService } from '../services/sales-credit-note.service';
import { CreditNoteSyncService } from '../services/credit-note-sync.service';
import { CreditNoteRefundService } from '../services/credit-note-refund.service';
import { CreditNoteListQueryDto } from '../dto/credit-note-list-query.dto';
import { PostCreditNoteDto } from '../dto/credit-note-post.dto';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { CashierService } from '../../cashier/services/cashier.service';


@Controller('sales-credit-notes')
export class SalesCreditNoteController {
  constructor(
    private readonly salesCreditNoteService: SalesCreditNoteService,
    private readonly creditNoteSyncService: CreditNoteSyncService,
    private readonly cashierService: CashierService,
    private readonly creditNoteRefundService: CreditNoteRefundService,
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

  @Get(':id/refund-payment')
  getRefundPayment(@Param('id', ParseIntPipe) id: number) {
    return this.creditNoteRefundService.getByCreditNoteId(id);
  }

  // Read-only — suggests entries only, never posts anything.
  @Get(':id/accounting-preview')
  getAccountingPreview(@Param('id', ParseIntPipe) id: number) {
    return this.creditNoteSyncService.getAccountingPreview(id);
  }
  
  // Lightweight "reference" endpoint: the source Sales Invoice voucher of a credit note.
  @Get(':id/invoice-voucher')
  getInvoiceVoucher(@Param('id', ParseIntPipe) id: number) {
    return this.creditNoteSyncService.getInvoiceVoucherForCreditNote(id);
  }

  @Post(':id/post')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async postToAccounting(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: PostCreditNoteDto,
    @Req() req: Request & { user?: any },
  ) {
    const actor = await this.cashierService.resolveActor(req.user);
    return this.creditNoteSyncService.syncCreditNote(id, body, actor);
  }
}