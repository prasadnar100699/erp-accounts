import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthController } from './controllers/auth.controller';
import { AuthService } from './services/auth.service';
import { UserServiceClient } from './clients/user-service.client';
import { FiscalPeriodModule } from '../accounting/fiscal-period/fiscal-period.module';

@Module({
  imports: [ConfigModule, FiscalPeriodModule],
  controllers: [AuthController],
  providers: [AuthService, UserServiceClient],
  exports: [AuthService],
})
export class AuthModule {}