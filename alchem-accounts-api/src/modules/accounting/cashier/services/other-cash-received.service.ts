import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OtherCashReceived } from '../../entities/other-cash-received.entity';
import { CashierService } from './cashier.service';
import { CreateOtherCashReceivedDto, ReviewOtherCashReceivedDto } from '../dto/other-cash-received.dto';

@Injectable()
export class OtherCashReceivedService {
  constructor(@InjectRepository(OtherCashReceived) private readonly repo: Repository<OtherCashReceived>, private readonly cashier: CashierService) {}
  async list(companyKey: number, status?: string, search?: string, submittedOnly = false) {
    const qb = this.repo.createQueryBuilder('r').where('r.companyKey = :companyKey', { companyKey });
    if (submittedOnly) qb.andWhere('r.isSubmittedToAccounts = :submitted', { submitted: true });
    if (status) qb.andWhere('r.status = :status', { status });
    if (search) qb.andWhere('(r.receiptNo LIKE :s OR r.receivedFrom LIKE :s OR r.purpose LIKE :s)', { s: `%${search}%` });
    return qb.orderBy('r.createdAt','DESC').getMany();
  }
  async get(id: string, companyKey: number) {
    const row = await this.repo.findOne({ where: { id, companyKey } });
    if (!row) throw new NotFoundException('Other cash received record not found');
    return row;
  }
  async create(dto: CreateOtherCashReceivedDto, user: any) {
    const actor = await this.cashier.resolveActor(user);
    const count = await this.repo.count({ where: { companyKey: dto.companyKey } });
    const receiptNo = `OCR-${new Date().getFullYear()}-${Date.now()}-${String(Math.floor(Math.random() * 900) + 100)}`;
    const row = this.repo.create({
      ...dto,
      receiptNo,
      amount: Number(dto.amount).toFixed(2),
      currencyCode: (dto.currencyCode || 'BIF').toUpperCase(),
      paymentMode: 'CASH',
      accountReference: null,
      referenceDocumentNo: null,
      bankName: null,
      instrumentNo: null,
      instrumentDate: null,
      cashierKey: actor.id,
      cashierName: actor.name,
      status: 'DRAFT',
      isSubmittedToAccounts: false,
    });
    return this.repo.save(row);
  }
  async sendToAccounts(id: string, companyKey: number, user: any) {
    const row = await this.get(id, companyKey);
    if (row.status !== 'DRAFT' && row.status !== 'RETURNED') throw new BadRequestException('Only draft or returned receipts can be sent to Accounts');
    row.status = 'PENDING_ACCOUNTS';
    row.isSubmittedToAccounts = true;
    row.submittedToAccountsAt = new Date();
    return this.repo.save(row);
  }
  async review(id: string, companyKey: number, dto: ReviewOtherCashReceivedDto, user: any) {
    const actor = await this.cashier.resolveActor(user);
    const row = await this.get(id, companyKey);
    if (!['PENDING_ACCOUNTS','UNDER_REVIEW','RETURNED'].includes(row.status)) throw new BadRequestException('This receipt is no longer available for review');
    if (dto.status === 'APPROVED' && !dto.voucherType) throw new BadRequestException('Select the accounting voucher type');
    row.status = dto.status === 'RETURNED' ? 'RETURNED' : (dto.voucherId ? 'VOUCHER_CREATED' : 'APPROVED');
    row.accountsRemarks = dto.accountsRemarks || null;
    row.voucherType = dto.voucherType || null;
    row.voucherId = dto.voucherId ? String(dto.voucherId) : null;
    row.voucherCreated = !!dto.voucherId;
    if (dto.voucherId) { row.voucherCreatedBy = actor.id; row.voucherCreatedAt = new Date(); row.voucherNo = String(dto.voucherId); }
    row.reviewedBy = actor.id; row.reviewedAt = new Date();
    return this.repo.save(row);
  }
}
