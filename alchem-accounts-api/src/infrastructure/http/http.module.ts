import { Global, Module } from '@nestjs/common';
import { RequireAuthHeaderGuard } from './require-auth-header.guard';

@Global()
@Module({
  providers: [RequireAuthHeaderGuard],
  exports: [RequireAuthHeaderGuard],
})
export class HttpModule {}
