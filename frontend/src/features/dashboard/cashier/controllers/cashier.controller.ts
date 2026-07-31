// src/modules/accounting/cashier/controllers/cashier.controller.ts
//
// Route assumption: this file declares @Controller('cashier'), which
// resolves to GET /cashier/si-expenses. To match the spec's exact path
// (GET /api/v1/cashier/si-expenses) this assumes a global prefix of
// 'api/v1' is already applied in main.ts (app.setGlobalPrefix('api/v1')),
// consistent with how the other accounting controllers (ap, ar, voucher,
// etc.) are declared. If no global prefix is set, change the decorator
// below to @Controller('api/v1/cashier').

import { Controller, Get, Query, UsePipes, ValidationPipe } from '@nestjs/common';

import { CashierService } from '../services/cashier.service';
import { CashierQueryDto } from '../dto/cashier-query.dto';
import { SiExpenseListResponseDto } from '../dto/si-expense-response.dto';

// If other accounting controllers (ap/ar/voucher) apply an auth guard
// per-controller rather than globally via APP_GUARD, add the same
// @UseGuards(...) decorator here for consistency. Left out since the
// guard's exact export name/class wasn't available to verify.
@Controller('cashier')
export class CashierController {
  constructor(private readonly cashierService: CashierService) {}

  @Get('si-expenses')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getSiExpenses(@Query() query: CashierQueryDto): Promise<SiExpenseListResponseDto> {
    return this.cashierService.getSiExpenses(query);
  }
}
