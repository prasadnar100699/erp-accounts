// bank-slip.module.ts
import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BankSlipTemplate } from './entities/bank-slip-template.entity';
import { BankSlipTemplateAssignment } from '../entities/bank-slip-template-assignment.entity';

import { BankSlipTemplateRepository } from './repositories/bank-slip-template.repository';
import { BankSlipTemplateService } from './services/bank-slip-template.service';
import { BankSlipGeneratorService } from './services/bank-slip-generator.service';
import { PdfService } from './services/pdf.service';
import { BankSlipFactory } from './factory/bank-slip.factory';
import { BankSlipController } from './controllers/bank-slip.controller';

import { BankModule } from '../bank/bank.module';
import { ApModule } from '../ap/ap.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([BankSlipTemplate, BankSlipTemplateAssignment]),
    forwardRef(() => BankModule),
    forwardRef(() => ApModule),
  ],
  controllers: [BankSlipController],
  providers: [
    BankSlipTemplateRepository,
    BankSlipTemplateService,
    BankSlipGeneratorService,
    PdfService,
    BankSlipFactory,
  ],
  exports: [
    BankSlipGeneratorService,
    BankSlipTemplateService,
    BankSlipFactory,
    PdfService,
    BankSlipTemplateRepository,
  ],
})
export class BankSlipModule {}