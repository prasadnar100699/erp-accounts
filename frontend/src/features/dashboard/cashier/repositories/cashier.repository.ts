// src/modules/accounting/cashier/repositories/cashier.repository.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository, SelectQueryBuilder } from 'typeorm';

import { StiInvoice } from '../../integration/entities/sti-invoice.entity';
import { SalesHead } from '../../integration/entities/sales-head.entity';
import { ClientMaster } from '../../integration/entities/client-master.entity';
import { ClientContactDetails } from '../../integration/entities/client-contact-details.entity';
import { CashierQueryDto } from '../dto/cashier-query.dto';
import { PaginatedRaw, SiExpenseRaw } from '../interfaces/si-expense.interface';

@Injectable()
export class CashierRepository {
  private readonly logger = new Logger(CashierRepository.name);

  constructor(
    @InjectRepository(StiInvoice, 'sales')
    private readonly stiInvoiceRepository: Repository<StiInvoice>,
  ) {}

  /**
   * Fetches paginated SI Expenses for the Cashier module.
   *
   * Business rule (non-negotiable, always applied regardless of query
   * params): only approved invoices (sales_head.approval_status =
   * 'APPROVED') that are still unpaid (sti_invoice.invoice_status =
   * 'UNPAID' or NULL) are returned -- a cashier can only pay pending
   * expenses.
   */
  async findSiExpenses(query: CashierQueryDto): Promise<PaginatedRaw<SiExpenseRaw>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const baseQb = this.stiInvoiceRepository
      .createQueryBuilder('sti')
      .innerJoin(SalesHead, 'sh', 'sh.salesInvId = sti.salesInvId')
      .leftJoin(ClientMaster, 'cm', 'cm.clientId = sti.clientId')
      .leftJoin(ClientContactDetails, 'ccd', 'ccd.contactPersonId = sti.contactPersonId')
      .where('sh.approvalStatus = :approvalStatus', { approvalStatus: 'APPROVED' })
      .andWhere(
        new Brackets((qbx) => {
          qbx
            .where('sti.invoiceStatus = :unpaidStatus', { unpaidStatus: 'UNPAID' })
            .orWhere('sti.invoiceStatus IS NULL');
        }),
      );

    this.applyFilters(baseQb, query);

    try {
      const total = await baseQb.clone().getCount();

      const dataQb = baseQb
        .clone()
        .select([
          'sti.id AS id',
          'sti.stiInvNo AS expenseNo',
          'sh.salesInvNo AS salesInvoiceNo',
          'sti.clientId AS clientId',
          'cm.clientName AS clientName',
          'ccd.contactPerson AS contactPerson',
          'sti.commissionAmt AS expenseAmount',
          'sti.invoiceType AS expenseType',
          'sti.invoiceStatus AS status',
          'sti.createdDate AS createdDate',
          'sh.invoiceDate AS invoiceDate',
        ])
        .orderBy('sti.createdDate', 'DESC')
        .offset((page - 1) * limit)
        .limit(limit);

      const rows = await dataQb.getRawMany<SiExpenseRaw>();

      return { rows, total };
    } catch (error) {
      this.logger.error(
        `Failed to fetch SI expenses: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }

  private applyFilters(qb: SelectQueryBuilder<StiInvoice>, query: CashierQueryDto): void {
    if (query.search) {
      qb.andWhere(
        new Brackets((qbx) => {
          qbx
            .where('sti.stiInvNo LIKE :search', { search: `%${query.search}%` })
            .orWhere('sh.salesInvNo LIKE :search', { search: `%${query.search}%` })
            .orWhere('cm.clientName LIKE :search', { search: `%${query.search}%` })
            .orWhere('ccd.contactPerson LIKE :search', { search: `%${query.search}%` });
        }),
      );
    }

    if (query.clientId) {
      qb.andWhere('sti.clientId = :clientId', { clientId: query.clientId });
    }

    if (query.fromDate) {
      qb.andWhere('sti.createdDate >= :fromDate', { fromDate: query.fromDate });
    }

    if (query.toDate) {
      qb.andWhere('sti.createdDate <= :toDate', { toDate: query.toDate });
    }
  }
}
