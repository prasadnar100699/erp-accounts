// src/modules/accounting/payables/controllers/dmc.controller.ts
import { Controller, Get, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { DmcService } from '../services/dmc.service';

@Controller('dmcs')
export class DmcController {
  constructor(private readonly service: DmcService) {}

  @Get()
  async getList(@Req() req: any, @Query('company_key') companyKey?: string) {
    const key = companyKey
      ? Number(companyKey)
      : req.user?.company_key
        ? Number(req.user.company_key)
        : undefined;
    return this.service.getList(key);
  }

  @Get(':dmcId')
  async getDetail(@Param('dmcId', ParseIntPipe) dmcId: number) {
    return this.service.getDetail(dmcId);
  }
}