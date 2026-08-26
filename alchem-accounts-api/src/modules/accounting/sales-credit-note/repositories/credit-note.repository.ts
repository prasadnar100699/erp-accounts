import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreditNoteEntity } from '../../integration/entities/credit-note.entity';
import { CreditNoteDetailEntity } from '../../integration/entities/credit-note-detail.entity';
import { CreditNoteListQueryDto } from '../dto/credit-note-list-query.dto';

@Injectable()
export class CreditNoteRepository {
  constructor(
    @InjectRepository(CreditNoteEntity, 'sales')
    private readonly creditNoteRepo: Repository<CreditNoteEntity>,
    @InjectRepository(CreditNoteDetailEntity, 'sales')
    private readonly creditNoteDetailRepo: Repository<CreditNoteDetailEntity>,
  ) {}

  private baseQuery() {
    return this.creditNoteRepo
      .createQueryBuilder('cn')
      .leftJoin('sales_head', 'sh', 'sh.sales_inv_id = cn.sales_invoice_id')
      // TODO: confirm the actual column name on client_master — assumed
      // client_name here; swap for whatever the sales team actually uses
      // (e.g. `name`, `company_name`).
      .leftJoin('client_master', 'cm', 'cm.client_id = cn.client_id')
      .select([
        'cn.creditNoteId AS credit_note_id',
        'cn.creditNoteNo AS credit_note_no',
        'cn.creditNoteDate AS credit_note_date',
        'cn.invoiceDate AS invoice_date',
        'cn.salesInvoiceId AS sales_invoice_id',
        'cn.clientId AS client_id',
        'cn.totalAmount AS total_amount',
        'cn.taxAmount AS tax_amount',
        'cn.discountAmount AS discount_amount',
        'cn.finalAmount AS final_amount',
        'cn.approvalStatus AS approval_status',
        'cn.reason AS reason',
        'cn.returnReason AS return_reason',
        'cn.note AS note',
        'cn.otherCustInfo AS other_cust_info',
        'cn.warehouseId AS warehouse_id',
        'cn.companyKey AS company_key',
        'cn.obrStatus AS obr_status',
        'cn.obrInvoiceNo AS obr_invoice_no',
        'sh.sales_inv_no AS sales_invoice_no',
        'cm.client_name AS client_name',
      ]);
  }

  async findAll(filters: CreditNoteListQueryDto): Promise<any[]> {
    const qb = this.baseQuery().orderBy('cn.creditNoteDate', 'DESC');

    if (filters.companyKey) {
      qb.andWhere('cn.companyKey = :companyKey', { companyKey: filters.companyKey });
    }
    if (filters.fromDate) {
      qb.andWhere('cn.creditNoteDate >= :fromDate', { fromDate: filters.fromDate });
    }
    if (filters.toDate) {
      qb.andWhere('cn.creditNoteDate <= :toDate', { toDate: filters.toDate });
    }
    if (filters.search) {
      qb.andWhere(
        '(cn.creditNoteNo LIKE :search OR sh.sales_inv_no LIKE :search OR cm.client_name LIKE :search)',
        { search: `%${filters.search}%` },
      );
    }

    return qb.getRawMany();
  }

  async findById(id: number): Promise<any | null> {
    return this.baseQuery().andWhere('cn.creditNoteId = :id', { id }).getRawOne();
  }

  async findLinesByCreditNoteId(creditNoteId: number): Promise<CreditNoteDetailEntity[]> {
    return this.creditNoteDetailRepo.find({
      where: { creditNoteId },
      order: { creditNoteDetailId: 'ASC' },
    });
  }
}