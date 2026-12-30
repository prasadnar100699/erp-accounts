import {
  Controller, Get, Post, Body, Query, UseGuards, UnauthorizedException, NotFoundException,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/common/guards/jwt.guard';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthenticatedUser } from 'src/modules/auth/interfaces/current-user.interface';
import { CompanyService } from '../../company/company.service';
import { FxMappingService } from '../services/fx-mapping.service';
import { SaveFxMappingDto } from '../dto/fx-mapping.dto';

@UseGuards(JwtAuthGuard)
@Controller('fx')
export class FxMappingController {
  constructor(
    private readonly fxMappingService: FxMappingService,
    private readonly companyService: CompanyService,
  ) {}

  private async companyKey(user: AuthenticatedUser): Promise<number> {
    const userKey = user?.user_key ?? user?.id;
    let value: any = null;
    if (userKey != null && Number.isSafeInteger(Number(userKey)) && Number(userKey) > 0) {
      value = await this.companyService.getCompanyKeyForUser(Number(userKey));
    }
    if (!value) {
      const identity = (user as any)?.username ?? (user as any)?.email;
      if (identity) value = await this.companyService.getCompanyKeyForUserIdentity(identity);
    }
    const key = Number(value);
    if (!Number.isSafeInteger(key) || key <= 0) {
      if (!user) throw new UnauthorizedException('Authentication required');
      throw new NotFoundException('Company not found for logged-in user');
    }
    return key;
  }

  @Get('mapping')
  async getMapping(
    @CurrentUser() user: AuthenticatedUser,
    @Query('module') module: 'AP' | 'AR',
  ) {
    return this.fxMappingService.getMapping(await this.companyKey(user), module);
  }

  @Get('mapping/ledgers')
  async getLedgers() {
    return this.fxMappingService.getLedgers();
  }

  @Post('mapping')
  async saveMapping(@CurrentUser() user: AuthenticatedUser, @Body() dto: SaveFxMappingDto) {
    return this.fxMappingService.saveMapping(dto, await this.companyKey(user));
  }
}
