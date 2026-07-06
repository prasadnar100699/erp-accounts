// src/modules/accounting/fx/services/fx-mapping.service.ts
import { Injectable } from '@nestjs/common';
import { FxAccountMappingRepository } from '../repositories/fx-account-mapping.repository';
import { SaveFxMappingDto } from '../dto/fx-mapping.dto';

@Injectable()
export class FxMappingService {
  constructor(private readonly fxAccountMappingRepository: FxAccountMappingRepository) {}

  async getMapping(companyKey: number, module: string) {
    return this.fxAccountMappingRepository.getByModule(companyKey, module.toUpperCase());
  }

  async saveMapping(dto: SaveFxMappingDto) {
    return this.fxAccountMappingRepository.upsert({
      company_key: dto.company_key,
      module: dto.module.toUpperCase(),
      gain_account_id: dto.gain_account_id,
      loss_account_id: dto.loss_account_id,
    });
  }
}