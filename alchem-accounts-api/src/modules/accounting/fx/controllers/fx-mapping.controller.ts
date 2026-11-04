import { Controller, Get, Post, Body, Query } from '@nestjs/common';
import { FxMappingService } from '../services/fx-mapping.service';
import { SaveFxMappingDto, GetFxMappingQueryDto } from '../dto/fx-mapping.dto';

@Controller('fx')
export class FxMappingController {
  constructor(private readonly fxMappingService: FxMappingService) {}

  @Get('mapping')
  async getMapping(@Query() query: GetFxMappingQueryDto) {
    return this.fxMappingService.getMapping(query.company_key, query.module);
  }

  // Postable ledgers for the Gain / Loss dropdowns
  @Get('mapping/ledgers')
  async getLedgers() {
    return this.fxMappingService.getLedgers();
  }

  @Post('mapping')
  async saveMapping(@Body() dto: SaveFxMappingDto) {
    return this.fxMappingService.saveMapping(dto);
  }
}