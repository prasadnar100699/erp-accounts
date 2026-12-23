// src/modules/accounting/dashboard/controller/dashboard.controller.ts
import { Controller, Get, Query, Req } from '@nestjs/common';
import { DashboardService } from '../service/dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  /** GET /dashboard/summary?refresh=true */
  @Get('summary')
  getSummary(@Req() req: any, @Query('refresh') refresh?: string) {
    const u = req.user ?? {};
    const name = u.full_name ?? u.fullName ?? u.name ?? u.username ?? undefined;
    return this.service.getSummary(name, refresh === 'true');
  }
}