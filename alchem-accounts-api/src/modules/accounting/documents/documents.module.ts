import { Module } from '@nestjs/common';
import { DocumentsController } from './controllers/documents.controller';
import { DocumentsService } from './services/documents.service';
import { DocumentsRepository } from './repositories/documents.repository';
import { JwtAuthGuard } from '../../../common/guards/jwt.guard';

@Module({
  controllers: [DocumentsController],
  providers: [DocumentsService, DocumentsRepository, JwtAuthGuard],
  exports: [DocumentsService],
})
export class DocumentsModule {}