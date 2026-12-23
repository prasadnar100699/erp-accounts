import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt.guard';
import { CompanyModule } from '../company/company.module';
import { FixedAssetsHrmsController } from './controllers/fixed-assets-hrms.controller';
import { FixedAssetsHrmsService } from './services/fixed-assets-hrms.service';

@Module({
  imports: [CompanyModule],
  controllers: [FixedAssetsHrmsController],
  providers: [FixedAssetsHrmsService, JwtAuthGuard],
  exports: [FixedAssetsHrmsService],
})
export class FixedAssetsHrmsModule {}
