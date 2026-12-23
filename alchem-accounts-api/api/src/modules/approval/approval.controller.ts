import { Body, Controller, ForbiddenException, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/interfaces/current-user.interface';
import { ApprovalService } from './approval.service';
import { JwtAuthGuard } from '../../common/guards/jwt.guard';

@UseGuards(JwtAuthGuard)
@Controller('accounting/approvals')
export class ApprovalController {
  constructor(private readonly approvals: ApprovalService) {}

  private userKey(user?: AuthenticatedUser): number {
    const key = Number(user?.user_key ?? user?.id);
    if (!Number.isInteger(key) || key <= 0) throw new ForbiddenException('Unable to identify the logged-in user.');
    return key;
  }

  private assertAdmin(user?: AuthenticatedUser) {
    const roles = (user?.roles || []).map((r) => String(r).toUpperCase().replace(/^ROLE_/, ''));
    if (!roles.some((r) => ['ADMIN', 'SUPER_ADMIN'].includes(r))) throw new ForbiddenException('Only an administrator can configure approval settings.');
  }

  /** Active users belonging only to the authenticated user's company. */
  @Get('company-users')
  getCompanyUsers(@CurrentUser() user: AuthenticatedUser) {
    return this.approvals.listCompanyUsers(this.userKey(user));
  }

  @Get('modules/:moduleCode/settings')
  getSettings(@Param('moduleCode') moduleCode: string, @CurrentUser() user: AuthenticatedUser) {
    return this.approvals.getModuleSettings(this.userKey(user), moduleCode);
  }

  @Patch('modules/:moduleCode/settings')
  saveSettings(
    @Param('moduleCode') moduleCode: string,
    @Body() body: { operations?: { CREATE?: boolean; EDIT?: boolean; DELETE?: boolean }; approver_ids?: number[] },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    this.assertAdmin(user);
    return this.approvals.saveModuleSettings(this.userKey(user), moduleCode, body);
  }

  @Get('requests')
  getRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.approvals.listRequests(this.userKey(user));
  }

  /** Notifications are visible only to their recipient user in their company. */
  @Get('notifications')
  getNotifications(@CurrentUser() user: AuthenticatedUser, @Query('limit') limit?: string) {
    return this.approvals.listNotifications(this.userKey(user), Number(limit || 30));
  }

  @Post('notifications/:id/read')
  markNotificationRead(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.approvals.markNotificationRead(this.userKey(user), id);
  }

  @Post('notifications/read-all')
  markAllNotificationsRead(@CurrentUser() user: AuthenticatedUser) {
    return this.approvals.markAllNotificationsRead(this.userKey(user));
  }

  @Get('inbox')
  getAssignedPending(@CurrentUser() user: AuthenticatedUser, @Query('module') module?: string) {
    return this.approvals.listAssignedPendingRequests(this.userKey(user), module);
  }

  @Get('my-requests')
  getMyRequests(@CurrentUser() user: AuthenticatedUser, @Query('module') module?: string) {
    return this.approvals.listMyRequests(this.userKey(user), module);
  }

}
