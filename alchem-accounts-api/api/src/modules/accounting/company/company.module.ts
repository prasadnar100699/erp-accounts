import { Module } from '@nestjs/common';
import { CompanyController } from './company.controller';
import { CompanyService } from './company.service';
import { JwtAuthGuard } from '../../../common/guards/jwt.guard';

@Module({
  controllers: [CompanyController],
  providers: [CompanyService, JwtAuthGuard],
  exports: [CompanyService],
})
export class CompanyModule {}