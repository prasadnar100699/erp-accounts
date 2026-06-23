import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GeneralLedgerEntry } from '../entities/general-ledger-entry.entity';
import { JournalEntry } from '../entities/journal-entry.entity'; // 1. Import it here
import { GeneralLedgerController } from './controllers/general-ledger.controller';
import { GeneralLedgerService } from './services/general-ledger.service';
import { GeneralLedgerRepository } from './repositories/general-ledger.repository';
import { JournalLine } from '../entities/journal-line.entity';
import { CoaModule } from '../coa/coa.module';

@Module({
  imports: [
    // 2. Add JournalEntry to the forFeature array so TypeORM loads its metadata
    TypeOrmModule.forFeature([GeneralLedgerEntry, JournalEntry, JournalLine, ]), 
    CoaModule, 
  ],
  controllers: [GeneralLedgerController],
  providers: [GeneralLedgerService, GeneralLedgerRepository],
  exports: [GeneralLedgerService],
})
export class GeneralLedgerModule {}