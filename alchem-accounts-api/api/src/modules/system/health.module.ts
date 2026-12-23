// src/modules/system/health.module.ts

import { Module } from '@nestjs/common';
import { HealthController } from './controllers/health.controller';

@Module({
  controllers: [HealthController],
})
export class HealthModule {}