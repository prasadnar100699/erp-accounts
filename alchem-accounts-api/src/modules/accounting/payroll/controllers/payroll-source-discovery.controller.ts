import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import type { AuthenticatedUser } from '../../../auth/interfaces/current-user.interface';
import { CompanyService } from '../../company/company.service';
import { PayrollSourceDiscoveryService } from '../services/payroll-source-discovery.service';

@UseGuards(JwtAuthGuard)
@Controller('payroll/source-discovery')
export class PayrollSourceDiscoveryController {
  constructor(
    private readonly discovery: PayrollSourceDiscoveryService,
    private readonly companyService: CompanyService,
  ) {}

  @Get()
  async discover(
    @CurrentUser() user: AuthenticatedUser,
    @Query('companyKey') companyKey?: string,
  ) {
    if (!companyKey || !/^\d+$/.test(companyKey)) {
      throw new BadRequestException('companyKey query parameter is required.');
    }
    const requestedCompanyKey = Number(companyKey);
    if (!Number.isSafeInteger(requestedCompanyKey) || requestedCompanyKey <= 0) {
      throw new BadRequestException('companyKey must be a positive integer.');
    }

    const userKey = user?.user_key ?? user?.id;
    const identity = user?.username?.trim() || user?.email?.trim();
    if (!userKey && !identity) {
      throw new UnauthorizedException('Unable to identify logged-in user.');
    }

    let companyKeyForUser = userKey
      ? await this.companyService.getCompanyKeyForUser(userKey)
      : null;
    if (!companyKeyForUser && identity) {
      companyKeyForUser =
        await this.companyService.getCompanyKeyForUserIdentity(identity);
    }
    if (!companyKeyForUser) {
      throw new NotFoundException('Company not found for logged-in user.');
    }
    if (Number(companyKeyForUser) !== requestedCompanyKey) {
      throw new ForbiddenException(
        'Requested company does not match the logged-in user company.',
      );
    }

    return this.discovery.discover(Number(companyKeyForUser));
  }
}
