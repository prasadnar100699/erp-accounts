// src/modules/accounting/coa/controllers/coa.controller.ts
import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
} from '@nestjs/common';
import { CoaService } from '../services/coa.service';
import { CreateCoaDto } from '../dto/create-coa.dto';
import { UpdateCoaDto } from '../dto/update-coa.dto';

@Controller('accounting/coa')   // ← This must match frontend calls
export class CoaController {
  constructor(private readonly coaService: CoaService) {}

  @Get('tree')
  getTree() {
    return this.coaService.getTree();
  }

  @Get('next-code')
  getNextCode(@Query('parent_id') parentId?: string) {
    return this.coaService.getNextCode(parentId ? Number(parentId) : undefined);
  }

  @Post()
  create(@Body() dto: CreateCoaDto) {
    return this.coaService.create(dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCoaDto) {
    return this.coaService.update(Number(id), dto);
  }

  @Post(':id/toggle-active')
  toggleActive(@Param('id') id: string) {
    return this.coaService.toggleActive(Number(id));
  }

  @Post(':id/lock')
  lockAccount(@Param('id') id: string) {
    return this.coaService.lockAccount(Number(id));
  }
}