import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CompanyService } from './company.service';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../auth/interfaces/current-user.interface';

@ApiTags('Company')
@Controller('company')
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  @Get('profile')
  async getCompanyProfile() {
    return this.companyService.getCompanyProfile();
  }

  @Get('default-currency')
  async getDefaultCurrency(
    @Query('company_key') companyKeyParam: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    let companyKey: string | number | null | undefined = companyKeyParam;

    if (!companyKey) {
      const userKey = user?.user_key ?? user?.id;
      companyKey = userKey
        ? await this.companyService.getCompanyKeyForUser(userKey)
        : null;
    }

    return this.companyService.getDefaultCurrencyInfo(companyKey ?? undefined);
  }
}