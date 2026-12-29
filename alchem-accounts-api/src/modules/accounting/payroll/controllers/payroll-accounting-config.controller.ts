import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards, NotFoundException } from '@nestjs/common';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import type { AuthenticatedUser } from '../../../auth/interfaces/current-user.interface';
import { CompanyService } from '../../company/company.service';
import { PayrollAccountingConfigService } from '../services/payroll-accounting-config.service';

@Controller('payroll/accounting-config')
@UseGuards(JwtAuthGuard)
export class PayrollAccountingConfigController {
  constructor(private readonly config: PayrollAccountingConfigService, private readonly companies: CompanyService) {}

  private async context(user: AuthenticatedUser) {
    const userKey = user?.user_key ?? user?.id;
    const identity = user?.username?.trim() || user?.email?.trim();
    const companyKey = (userKey ? await this.companies.getCompanyKeyForUser(userKey) : null) || (identity ? await this.companies.getCompanyKeyForUserIdentity(identity) : null);
    if (!companyKey) throw new NotFoundException('Company not found for authenticated user');
    return { companyKey: Number(companyKey), actorId: userKey ? Number(userKey) : null };
  }

  @Get('discovery') async discovery(@CurrentUser() user: AuthenticatedUser) { const {companyKey}=await this.context(user); return this.config.discover(companyKey); }
  @Get('components') async components(@CurrentUser() user: AuthenticatedUser) { const {companyKey}=await this.context(user); return this.config.listComponents(companyKey); }
  @Post('components') async register(@CurrentUser() user: AuthenticatedUser, @Body() dto: any) { const c=await this.context(user); return this.config.registerComponent(c.companyKey,c.actorId,dto); }
  @Get('mappings') async mappings(@CurrentUser() user: AuthenticatedUser) { const {companyKey}=await this.context(user); return this.config.listMappings(companyKey); }
  @Get('mappings/:id') async mapping(@CurrentUser() user: AuthenticatedUser,@Param('id',ParseIntPipe) id:number) { const {companyKey}=await this.context(user); return this.config.getMapping(companyKey,id); }
  @Post('mappings') async create(@CurrentUser() user: AuthenticatedUser,@Body() dto:any) { const c=await this.context(user); return this.config.createMapping(c.companyKey,c.actorId,dto); }
  @Post('mappings/:id/submit') async submit(@CurrentUser() user: AuthenticatedUser,@Param('id',ParseIntPipe) id:number) { const c=await this.context(user); return this.config.submitMapping(c.companyKey,id,c.actorId); }
  @Post('mappings/:id/approve') async approve(@CurrentUser() user: AuthenticatedUser,@Param('id',ParseIntPipe) id:number,@Body() body:any) { const c=await this.context(user); return this.config.approveMapping(c.companyKey,id,c.actorId,body?.comments); }
  @Post('mappings/:id/reject') async reject(@CurrentUser() user: AuthenticatedUser,@Param('id',ParseIntPipe) id:number,@Body() body:any) { const c=await this.context(user); return this.config.rejectMapping(c.companyKey,id,c.actorId,body?.comments); }
  @Get('ledgers') async ledgers() { return this.config.getLedgers(); }
  @Get('mappings/:id/history') async history(@CurrentUser() user: AuthenticatedUser,@Param('id',ParseIntPipe) id:number) { const {companyKey}=await this.context(user); return this.config.getApprovalHistory(companyKey,id); }
}
