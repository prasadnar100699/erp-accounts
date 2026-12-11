import {
  BadRequestException,
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { FixedAssetsHrmsService } from '../services/fixed-assets-hrms.service';
import { CompanyService } from '../../company/company.service';

/**
 * Read-only bridge to HRMS asset operations.
 * Accounting owns financial asset values; HRMS remains the source of employee
 * assignments, asset catalogue, requisitions, returns and disposition records.
 */
@Controller('accounting/fixed-assets/hrms')
@UseGuards(JwtAuthGuard)
export class FixedAssetsHrmsController {
  constructor(
    private readonly service: FixedAssetsHrmsService,
    private readonly companyService: CompanyService,
  ) {}

  private async resolveCompany(req: any): Promise<number> {
    const user = req.user ?? {};
    const rawUserKey = [
      user.user_key,
      user.id,
      user.userId,
      user.userKey,
      user.sub,
    ].find((candidate) => {
      if (candidate == null) return false;
      const parsed = Number(candidate);
      return Number.isSafeInteger(parsed) && parsed > 0;
    });
    const userKey = rawUserKey == null ? null : Number(rawUserKey);

    let companyKey = userKey
      ? await this.companyService.getCompanyKeyForUser(userKey)
      : null;
    if (companyKey == null) {
      const identity = [user.username, user.email, user.sub].find(
        (candidate) => typeof candidate === 'string' && candidate.trim(),
      );
      if (identity) {
        companyKey = await this.companyService.getCompanyKeyForUserIdentity(identity);
      }
    }

    if (companyKey == null) {
      throw new BadRequestException('Unable to resolve authenticated user company.');
    }
    const parsed = Number(companyKey);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new BadRequestException('Company is not linked to the authenticated user.');
    }
    return parsed;
  }

  @Get('summary')
  async summary(@Req() req: any) {
    return this.service.getSummary(await this.resolveCompany(req));
  }

  @Get('assigned-assets')
  async assignedAssets(@Req() req: any, @Query('search') search?: string, @Query('status') status?: string) {
    return this.service.getAssignedAssets(await this.resolveCompany(req), { search, status });
  }

  @Get('categories')
  async categories(@Req() req: any) {
    return this.service.getCategories(await this.resolveCompany(req));
  }

  @Get('asset-names')
  async assetNames(@Req() req: any) {
    return this.service.getAssetNames(await this.resolveCompany(req));
  }

  @Get('requisitions')
  async requisitions(@Req() req: any, @Query('search') search?: string) {
    return this.service.getRequisitions(await this.resolveCompany(req), search);
  }

  @Get('returns')
  async returns(@Req() req: any) {
    return this.service.getReturns(await this.resolveCompany(req));
  }

  @Get('dispositions')
  async dispositions(@Req() req: any) {
    return this.service.getDispositions(await this.resolveCompany(req));
  }
}
