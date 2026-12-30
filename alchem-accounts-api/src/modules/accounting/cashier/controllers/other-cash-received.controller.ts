import { Body, Controller, Get, Param, Post, Query, Req, UseGuards, UsePipes, ValidationPipe } from '@nestjs/common';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { CreateOtherCashReceivedDto, ReviewOtherCashReceivedDto } from '../dto/other-cash-received.dto';
import { OtherCashReceivedService } from '../services/other-cash-received.service';
@Controller('cashier/other-cash-received')
@UseGuards(JwtAuthGuard)
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class OtherCashReceivedController {
  constructor(private readonly service: OtherCashReceivedService) {}
  @Get() list(@Query('companyKey') companyKey: string, @Query('status') status?: string, @Query('search') search?: string) { return this.service.list(Number(companyKey), status, search); }
  @Get(':id') get(@Param('id') id: string, @Query('companyKey') companyKey: string) { return this.service.get(id, Number(companyKey)); }
  @Post() create(@Body() dto: CreateOtherCashReceivedDto, @Req() req: any) { return this.service.create(dto, req.user); }
  @Post(':id/send-to-accounts') sendToAccounts(@Param('id') id: string, @Query('companyKey') companyKey: string, @Req() req: any) { return this.service.sendToAccounts(id, Number(companyKey), req.user); }
  @Post(':id/review') review(@Param('id') id: string, @Query('companyKey') companyKey: string, @Body() dto: ReviewOtherCashReceivedDto, @Req() req: any) { return this.service.review(id, Number(companyKey), dto, req.user); }
}
