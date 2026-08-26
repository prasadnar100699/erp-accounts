import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CreditNoteEntity } from '../integration/entities/credit-note.entity';
import { CreditNoteDetailEntity } from '../integration/entities/credit-note-detail.entity';
import { CreditNoteRepository } from './repositories/credit-note.repository';
import { SalesCreditNoteService } from './services/sales-credit-note.service';
import { SalesCreditNoteController } from './controllers/sales-credit-note.controller';

@Module({
  imports: [
    // Registered against the 'sales' connection (see database.config.ts /
    // getSalesDbConfig) — this module only ever reads, never writes.
    TypeOrmModule.forFeature([CreditNoteEntity, CreditNoteDetailEntity], 'sales'),
  ],
  controllers: [SalesCreditNoteController],
  providers: [CreditNoteRepository, SalesCreditNoteService],
})
export class SalesCreditNoteModule {}