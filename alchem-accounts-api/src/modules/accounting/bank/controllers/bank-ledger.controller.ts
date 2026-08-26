import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  UsePipes,
  ValidationPipe,
  HttpCode,
} from '@nestjs/common';
import { BankLedgerService } from '../services/bank-ledger.service';
import { CreateBankMappingDto } from '../dto/create-bank-mapping.dto';

@Controller('banks')
export class BankLedgerController {
  constructor(private readonly service: BankLedgerService) {}

  @Get('bank-ledger-mapping')
  async list() {
    return this.service.listMappings();
  }

  @Post('bank-ledger-mapping')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @HttpCode(201)
  async create(@Body() body: CreateBankMappingDto) {
    return this.service.createOrUpdate(
      body.bankId,
      body.ledgerAccountId,
      body.isDefault !== undefined ? body.isDefault : true,
    );
  }

  @Get('bank-accounts')
  async accounts() {
    return this.service.getUnmappedBankAccounts();
  }

  @Get('with-ledger')
  async withLedger() {
    return this.service.getBanksWithLedger();
  }

  @Patch('slip-templates/assign')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async assignSlipTemplates(@Body() body: { template_ids: number[]; bank_id: number }) {
    return this.service.assignSlipTemplates(body.bank_id, body.template_ids);
  }
}
