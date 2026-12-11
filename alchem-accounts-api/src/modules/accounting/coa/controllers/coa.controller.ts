// src/modules/accounting/coa/controllers/coa.controller.ts
import {
  Controller,
  Get,
  Post,
  Delete,
  Patch,
  Param,
  Body,
  Query,
  ParseIntPipe,
} from '@nestjs/common';
import { CoaService } from '../services/coa.service';
import { CoaAuditService } from '../audit/coa-audit.service';
import { CreateCoaDto } from '../dto/create-coa.dto';
import { UpdateCoaDto } from '../dto/update-coa.dto';
import { Actor } from '../decorators/actor.decorator';
import type { AuditActor } from '../audit/coa-audit.types';

@Controller('accounting/coa')
export class CoaController {
  constructor(
    private readonly coaService: CoaService,
    private readonly auditService: CoaAuditService,
  ) {}

  @Get('tree')
  getTree() {
    return this.coaService.getTree();
  }

  /** Global audit search: ?accountId=&action=&userId=&from=&to=&page=&pageSize= */
  @Get('audit')
  searchAudit(@Query() q: Record<string, string>) {
    return this.auditService.search({
      accountId: q.accountId ? Number(q.accountId) : undefined,
      action: q.action,
      userId: q.userId,
      from: q.from,
      to: q.to,
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
    });
  }

  /** History of one account: created/last-modified info + every change. */
  @Get(':id/history')
  history(@Param('id', ParseIntPipe) id: number) {
    return this.auditService.getHistory(id);
  }

  @Post()
  create(@Body() dto: CreateCoaDto, @Actor() actor: AuditActor) {
    return this.coaService.create(dto, actor);
  }

  /** Move a group, sub-group, or ledger hierarchy to another fixed primary group. */
  @Post(':id/transfer')
  transferToPrimaryGroup(
    @Param('id', ParseIntPipe) id: number,
    @Body('parent_id') destinationPrimaryGroupId: number,
    @Actor() actor: AuditActor,
  ) {
    return this.coaService.transferToPrimaryGroup(
      id,
      Number(destinationPrimaryGroupId),
      actor,
    );
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCoaDto,
    @Actor() actor: AuditActor,
  ) {
    return this.coaService.update(Number(id), dto, actor);
  }

  @Delete(':id')
  deleteAccount(@Param('id') id: string, @Actor() actor: AuditActor) {
    return this.coaService.deleteAccount(Number(id), actor);
  }

  @Post(':id/toggle-active')
  toggleActive(@Param('id') id: string, @Actor() actor: AuditActor) {
    return this.coaService.toggleActive(Number(id), actor);
  }

  @Post(':id/toggle-lock')
  toggleLock(@Param('id') id: string, @Actor() actor: AuditActor) {
    return this.coaService.toggleLock(Number(id), actor);
  }
}
