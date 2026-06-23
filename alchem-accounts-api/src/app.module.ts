import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import {
  getAccountsDbConfig,
  getUserDbConfig,
  getInventoryDbConfig,
  getSalesDbConfig,
} from './config/database.config';
import { AccountingModule } from './modules/accounting/accounting.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/system/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    TypeOrmModule.forRoot(getAccountsDbConfig()),
    TypeOrmModule.forRoot(getUserDbConfig()),
    TypeOrmModule.forRoot(getInventoryDbConfig()),
    TypeOrmModule.forRoot(getSalesDbConfig()),

    AuthModule,
    AccountingModule,
    HealthModule,
  ],
})
export class AppModule {}