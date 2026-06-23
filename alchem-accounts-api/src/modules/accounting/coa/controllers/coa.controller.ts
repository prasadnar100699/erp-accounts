// src/modules/accounting/coa/controllers/coa.controller.ts
import {
  Controller,
  Get,
  Post,
  Delete,
  Patch,
  Param,
  Body,
} from '@nestjs/common';
import { CoaService } from '../services/coa.service';
import { CreateCoaDto } from '../dto/create-coa.dto';
import { UpdateCoaDto } from '../dto/update-coa.dto';

@Controller('accounting/coa')
export class CoaController {
  constructor(private readonly coaService: CoaService) {}

  @Get('tree')
  getTree() {
    return this.coaService.getTree();
  }

  @Post()
  create(@Body() dto: CreateCoaDto) {
    return this.coaService.create(dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCoaDto) {
    return this.coaService.update(Number(id), dto);
  }

  @Delete(':id')
  deleteAccount(@Param('id') id: string) {
    return this.coaService.deleteAccount(Number(id));
  }

  @Post(':id/toggle-active')
  toggleActive(@Param('id') id: string) {
    return this.coaService.toggleActive(Number(id));
  }

  // ── UPDATED ───────────────────────────────────────────────────────────────
  // Changed route from ':id/lock' to match frontend request structure
  // ──────────────────────────────────────────────────────────────────────────
  @Post(':id/toggle-lock')
  toggleLock(@Param('id') id: string) {
    return this.coaService.toggleLock(Number(id));
  }
}