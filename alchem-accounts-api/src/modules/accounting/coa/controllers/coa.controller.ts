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
  ForbiddenException,
  UseGuards,
} from '@nestjs/common';
import { CoaService } from '../services/coa.service';
import { CoaAuditService } from '../audit/coa-audit.service';
import { CreateCoaDto } from '../dto/create-coa.dto';
import { UpdateCoaDto } from '../dto/update-coa.dto';
import { Actor } from '../decorators/actor.decorator';
import type { AuditActor } from '../audit/coa-audit.types';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import type { AuthenticatedUser } from '../../../auth/interfaces/current-user.interface';

@UseGuards(JwtAuthGuard)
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

  @Get('approval/settings')
  getApprovalSettings(@CurrentUser() user: AuthenticatedUser) { return this.coaService.getApprovalSettings(Number(user?.user_key ?? user?.id)); }

  @Patch('approval/settings')
  saveApprovalSettings(@Body() body: { create_enabled?: boolean; edit_enabled?: boolean; delete_enabled?: boolean; approver_ids?: string[] }, @CurrentUser() user: AuthenticatedUser) {
    this.assertAdmin(user);
    return this.coaService.saveApprovalSettings(body, Number(user?.user_key ?? user?.id));
  }

  @Get('approval/requests')
  getApprovalRequests(@Actor() actor: AuditActor) { return this.coaService.getApprovalRequests(actor); }

  @Get('approval/inbox')
  getPendingApprovalInbox(@Actor() actor: AuditActor) { return this.coaService.getPendingApprovalInbox(actor); }

  @Get('approval/my-requests')
  getMyApprovalRequests(@Actor() actor: AuditActor) { return this.coaService.getMyApprovalRequests(actor); }

  @Post('approval/requests/:id/review')
  reviewApprovalRequest(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { decision: 'APPROVE' | 'REJECT'; remarks?: string },
    @Actor() actor: AuditActor,
  ) { return this.coaService.reviewApprovalRequest(id, body.decision, body.remarks, actor); }

  private assertAdmin(user?: AuthenticatedUser) {
    const roles = (user?.roles || []).map((role) => String(role).toUpperCase().replace(/^ROLE_/, ''));
    if (!roles.some((role) => role === 'ADMIN' || role === 'SUPER_ADMIN')) {
      throw new ForbiddenException('Only an administrator can change COA approval settings.');
    }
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

  /** Move a group, sub-group, or ledger hierarchy beneath another group. */
  @Post(':id/transfer')
  transferHierarchy(
    @Param('id', ParseIntPipe) id: number,
    @Body('parent_id') destinationParentId: number,
    @Actor() actor: AuditActor,
  ) {
    return this.coaService.transferHierarchy(
      id,
      Number(destinationParentId),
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
