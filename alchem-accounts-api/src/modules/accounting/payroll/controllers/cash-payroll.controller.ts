import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  ParseIntPipe,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CashPayrollService } from '../services/cash-payroll.service';

// Same shape/assumption as CashierController.extractCurrentUser — adjust
// if the app's actual current-user decorator/JWT payload differs.
interface CashPayrollCurrentUser {
  id: number;
  name: string;
}

@Controller('payroll/cash')
export class CashPayrollController {
  constructor(private readonly cashPayrollService: CashPayrollService) {}

  @Get()
  getCashEntries(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('companyKey') companyKey?: string,
  ) {
    return this.cashPayrollService.getCashEntries(
      search,
      status,
      companyKey ? Number(companyKey) : undefined,
    );
  }

  @Get(':salaryId/preview')
  getPreview(
    @Param('salaryId', ParseIntPipe) salaryId: number,
    @Query('companyKey') companyKey?: string,
  ) {
    return this.cashPayrollService.getPreview(
      salaryId,
      companyKey ? Number(companyKey) : undefined,
    );
  }

  @Post(':salaryId/pay')
    pay(
    @Param('salaryId', ParseIntPipe) salaryId: number,
    @Req() req: Request,
    @Query('companyKey') companyKey?: string,
    ) {
    const currentUser = this.extractCurrentUser(req);
    return this.cashPayrollService.createCashPayrollPayment(
        salaryId,
        companyKey ? Number(companyKey) : undefined,
        currentUser.name,
    );
    }

  private extractCurrentUser(req: Request): CashPayrollCurrentUser {
    const user = (req as Request & { user?: { id?: number; userId?: number; name?: string; fullName?: string } }).user;
    return {
      id: user?.id ?? user?.userId ?? 0,
      name: user?.name ?? user?.fullName ?? 'Unknown',
    };
  }
}