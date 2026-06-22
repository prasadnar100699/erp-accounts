// src/app.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { getDatabaseConfig } from './config/database.config';
import { AuthModule } from './modules/auth/auth.module';
import { CoaModule } from './modules/accounting/coa/coa.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    
    TypeOrmModule.forRoot(getDatabaseConfig()),   // Main Accounts DB

    AuthModule,
    CoaModule,   // ← Add this
  ],
})
export class AppModule {}