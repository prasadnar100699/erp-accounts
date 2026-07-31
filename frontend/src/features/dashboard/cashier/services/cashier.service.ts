// src/modules/accounting/cashier/services/cashier.service.ts
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';

import { CashierRepository } from '../repositories/cashier.repository';
import { CashierQueryDto } from '../dto/cashier-query.dto';
import {
  PaginationMetaDto,
  SiExpenseListResponseDto,
  SiExpenseResponseDto,
} from '../dto/si-expense-response.dto';

@Injectable()
export class CashierService {
  private readonly logger = new Logger(CashierService.name);

  constructor(private readonly cashierRepository: CashierRepository) {}

  async getSiExpenses(query: CashierQueryDto): Promise<SiExpenseListResponseDto> {
    try {
      const { rows, total } = await this.cashierRepository.findSiExpenses(query);

      const data = rows.map((row) => SiExpenseResponseDto.fromRaw(row));
      const pagination = new PaginationMetaDto(query.page ?? 1, query.limit ?? 20, total);

      return new SiExpenseListResponseDto(data, pagination, 'SI Expenses fetched successfully');
    } catch (error) {
      this.logger.error(
        `getSiExpenses failed: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException(
        'Failed to fetch SI expenses',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
