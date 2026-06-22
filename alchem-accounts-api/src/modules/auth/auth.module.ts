// src/modules/auth/auth.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthController } from './controllers/auth.controller';
import { AuthService } from './services/auth.service';
import { UserServiceClient } from './clients/user-service.client';

@Module({
  imports: [ConfigModule],
  controllers: [AuthController],
  providers: [AuthService, UserServiceClient],
  exports: [AuthService],
})
export class AuthModule {}