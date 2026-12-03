// src/modules/accounting/dashboard/dashboard.module.ts
import { Module } from '@nestjs/common';
import { DashboardController } from './controller/dashboard.controller';
import { DashboardRepository } from './repository/dashboard.repository';
import { DashboardService } from './service/dashboard.service';
import { CompanyModule } from '../company/company.module';

// DataSources are provided globally by TypeOrmModule.forRoot, so no extra imports are needed.
@Module({
  imports: [CompanyModule],
  controllers: [DashboardController],
  providers: [DashboardRepository, DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}