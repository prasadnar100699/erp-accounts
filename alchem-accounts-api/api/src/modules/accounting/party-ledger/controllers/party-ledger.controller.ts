import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards, Delete } from '@nestjs/common';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../auth/interfaces/current-user.interface';
import { LinkPartyLedgerDto } from '../dto/link-party-ledger.dto';
import { PartyLedgerQueryDto } from '../dto/party-ledger-query.dto';
import { PartyLedgerManagementService } from '../services/party-ledger-management.service';

@UseGuards(JwtAuthGuard)
@Controller('accounting/party-ledger')
export class PartyLedgerController {
  constructor(private readonly service: PartyLedgerManagementService) {}

  @Get()
  list(@Query() query: PartyLedgerQueryDto) {
    return this.service.listMappings(query.company_key, query.party_type);
  }

  @Get('reconciliation')
  reconciliation(@Query('company_key') companyKey: string) {
    return this.service.getReconciliationReport(companyKey);
  }

  @Get(':partyType/:partyId')
  getOne(
    @Param('partyType') partyType: string,
    @Param('partyId', ParseIntPipe) partyId: number,
    @Query('company_key') companyKey: string,
  ) {
    const normalized = String(partyType).toUpperCase();
    if (normalized !== 'CUSTOMER' && normalized !== 'SUPPLIER') {
      throw new BadRequestException('partyType must be CUSTOMER or SUPPLIER.');
    }
    return this.service.getMapping(companyKey, normalized as 'CUSTOMER' | 'SUPPLIER', partyId);
  }

  @Post('link')
  link(@Body() dto: LinkPartyLedgerDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.linkExisting(dto, Number(user?.user_key ?? user?.id) || undefined);
  }

  @Delete(':mappingId')
  deactivate(
    @Param('mappingId', ParseIntPipe) mappingId: number,
    @Query('company_key') companyKey: string,
  ) {
    return this.service.deactivateMapping(mappingId, companyKey);
  }
}
