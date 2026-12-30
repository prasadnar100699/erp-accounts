import { Body, Controller, Get, Param, Post, Query, Req, UseGuards, UsePipes, ValidationPipe } from '@nestjs/common';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { ReviewOtherCashReceivedDto } from '../dto/other-cash-received.dto';
import { OtherCashReceivedService } from '../services/other-cash-received.service';

@Controller('accounting/other-cash-received')
@UseGuards(JwtAuthGuard)
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class OtherCashReceivedAccountsController {
  constructor(private readonly service: OtherCashReceivedService) {}

  // Show every receipt submitted by Cashier, including completed/posted receipts.
  // Drafts remain hidden until the cashier explicitly sends them to Accounts.
  @Get()
  list(
    @Query('companyKey') companyKey: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return this.service.list(Number(companyKey), status, search, true);
  }

  @Get(':id')
  get(@Param('id') id: string, @Query('companyKey') companyKey: string) {
    return this.service.get(id, Number(companyKey));
  }

  @Post(':id/review')
  review(
    @Param('id') id: string,
    @Query('companyKey') companyKey: string,
    @Body() dto: ReviewOtherCashReceivedDto,
    @Req() req: any,
  ) {
    return this.service.review(id, Number(companyKey), dto, req.user);
  }
}
