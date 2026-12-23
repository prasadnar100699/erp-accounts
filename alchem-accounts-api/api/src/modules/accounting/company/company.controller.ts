
import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CompanyService } from './company.service';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt.guard';
import type { AuthenticatedUser } from '../../auth/interfaces/current-user.interface';

@ApiTags('Company')
@UseGuards(JwtAuthGuard)
@Controller('company')
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  private async getCompanyKeyForAuthenticatedUser(
    user: AuthenticatedUser,
  ): Promise<string | null> {
    const userKey = user?.user_key ?? user?.id;

    if (userKey) {
      const companyKey =
        await this.companyService.getCompanyKeyForUser(userKey);
      if (companyKey) return companyKey;
    }

    const identity = user?.username?.trim() || user?.email?.trim();
    return identity
      ? this.companyService.getCompanyKeyForUserIdentity(identity)
      : null;
  }

  @Get('profile')
  async getCompanyProfile(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const userKey = user?.user_key ?? user?.id;
    const identity = user?.username?.trim() || user?.email?.trim();

    if (!userKey && !identity) {
      throw new UnauthorizedException(
        'Unable to identify logged-in user',
      );
    }

    const companyKey =
      await this.getCompanyKeyForAuthenticatedUser(user);

    if (!companyKey) {
      throw new NotFoundException(
        'Company not found for logged-in user',
      );
    }

    return this.companyService.getCompanyProfile(companyKey);
  }

  @Get('default-currency')
  async getDefaultCurrency(
    @CurrentUser() user: AuthenticatedUser,
    @Query('company_key') requestedCompanyKey?: string,
  ) {
    const userKey = user?.user_key ?? user?.id;
    const identity = user?.username?.trim() || user?.email?.trim();

    if (!userKey && !identity) {
      throw new UnauthorizedException(
        'Unable to identify logged-in user',
      );
    }

    const companyKey =
      await this.getCompanyKeyForAuthenticatedUser(user);

    if (!companyKey) {
      throw new NotFoundException(
        'Company not found for logged-in user',
      );
    }

    // Validate requested company against the authenticated user's company.
    if (
      requestedCompanyKey &&
      (
        !/^\d+$/.test(requestedCompanyKey) ||
        Number(requestedCompanyKey) !== Number(companyKey)
      )
    ) {
      throw new BadRequestException(
        'Requested company does not match the logged-in user company',
      );
    }

    return this.companyService.getDefaultCurrencyInfo(companyKey);
  }
}