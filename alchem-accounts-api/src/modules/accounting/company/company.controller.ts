import { Controller, Get, Req, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CompanyService } from './company.service';

@ApiTags('Company')
@Controller('company')
export class CompanyController {
  constructor(private readonly companyService: CompanyService) {}

  @Get('profile')
  async getCompanyProfile(@Req() req: any) {
    const companyKey = req.user?.company_key;
    if (companyKey === null || companyKey === undefined || companyKey === '') {
      throw new UnauthorizedException('Authenticated company is required');
    }
    return this.companyService.getCompanyProfile(companyKey);
  }
}