import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ApprovalModuleSetting } from './entities/approval-module-setting.entity';
import { ApprovalModuleApprover } from './entities/approval-module-approver.entity';
import { ApprovalRequest } from './entities/approval-request.entity';
import { ApprovalRequestApprover } from './entities/approval-request-approver.entity';
import { ApprovalRequestHistory } from './entities/approval-request-history.entity';
import { ApprovalNotification } from './entities/approval-notification.entity';

import { ApprovalService } from './approval.service';
import { ApprovalController } from './approval.controller';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ApprovalModuleSetting,
      ApprovalModuleApprover,
      ApprovalRequest,
      ApprovalRequestApprover,
      ApprovalRequestHistory,
      ApprovalNotification,
    ]),
  ],
  controllers: [ApprovalController],
  providers: [ApprovalService],
  exports: [ApprovalService],
})
export class ApprovalModule {}