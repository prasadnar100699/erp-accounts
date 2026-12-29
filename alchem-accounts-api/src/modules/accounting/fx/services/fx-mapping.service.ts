import { Injectable, BadRequestException } from '@nestjs/common';
import { FxAccountMappingRepository } from '../repositories/fx-account-mapping.repository';
import { SaveFxMappingDto } from '../dto/fx-mapping.dto';
import { FxAccountMapping } from '../entities/fx-account-mapping.entity';

@Injectable()
export class FxMappingService {
  constructor(
    private readonly fxAccountMappingRepository: FxAccountMappingRepository,
  ) {}

  async getMapping(companyKey: number, module: string): Promise<FxAccountMapping | null> {
    const mapping = await this.fxAccountMappingRepository.getByModule(companyKey, module);

    if (!mapping) {
      return null; // Python returns None when not found
    }

    return mapping;
  }

  async getLedgers() {
    return this.fxAccountMappingRepository.findPostingLedgers();
  }

  async saveMapping(dto: SaveFxMappingDto, companyKey: number): Promise<FxAccountMapping> {
    if (dto.gain_account_id === dto.loss_account_id) {
      throw new BadRequestException('Gain and Loss accounts must be different');
    }

    const data = {
      company_key: companyKey,
      module: dto.module,
      gain_account_id: dto.gain_account_id,
      loss_account_id: dto.loss_account_id,
    };

    return this.fxAccountMappingRepository.upsert(data);
  }
}
