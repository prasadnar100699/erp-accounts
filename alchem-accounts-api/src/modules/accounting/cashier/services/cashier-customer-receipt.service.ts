import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';
import { ARService } from '../../ar/services/ar.service';
import { CreateReceiptDto } from '../../ar/dto/create-receipt.dto';
import { ReceiptMode } from '../../entities/ar-receipt.entity';
import { CashTransactionRepository } from '../repositories/cash-transaction.repository';
import { CashierService } from './cashier.service';
import { PaymentModeRulesService } from './payment-mode-rules.service';
import { CustomerReceiptDto } from '../dto/customer-receipt.dto';
import { CashierCashTransactionService } from './cashier-cash-transaction.service';
import { ApprovalService } from '../../../approval/approval.service';

@Injectable()
export class CashierCustomerReceiptService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly modeRules: PaymentModeRulesService,
    private readonly arService: ARService,
    private readonly cashTxRepo: CashTransactionRepository,
    private readonly cashierService: CashierService,
    private readonly cashTransactionService: CashierCashTransactionService,
    private readonly approvalService: ApprovalService,
  ) {}

  async receive(dto: CustomerReceiptDto, user: any, authToken?: string) {
    const actor = await this.cashierService.resolveActor(user);
    const mode = await this.modeRules.getActiveMode(dto.paymentModeId);
    this.modeRules.assertAllowed(mode, 'CREDIT');
    this.modeRules.validateInput(mode, dto);

    const reference = mode.category === 'CHEQUE' ? dto.chequeNo : dto.referenceNo;
    await this.modeRules.assertReferenceUnused(mode, reference);

    const ledgerId = await this.modeRules.resolveLedgerId(mode, dto);

    if (dto.paymentType === 'AGAINST_INVOICE') {
      const applied = (dto.allocations ?? []).reduce((s, a) => s + a.amount, 0);
      if (!dto.allocations?.length) {
        throw new BadRequestException('Select at least one invoice.');
      }
      if (applied > dto.amount + 0.001) {
        throw new BadRequestException('Allocated amount exceeds the amount received.');
      }
    }

    // Cash customer receipts are posted immediately and must never enter the
    // Accounts approval workflow. Keep the configured approval workflow for
    // every non-cash payment mode.
    const approvalConfig = mode.category === 'CASH'
      ? null
      : await this.approvalService.getModuleSettings(actor.id, 'CLIENT_RECEIPT');
    const approvalRequired =
      mode.category !== 'CASH' &&
      !!approvalConfig?.operations.CREATE &&
      (approvalConfig?.approvers.length ?? 0) > 0;

    const receiptDto = Object.assign(new CreateReceiptDto(), {
      approval_required: approvalRequired,
      client_id: dto.clientId,
      company_key: dto.companyKey != null ? String(dto.companyKey) : undefined,
      receipt_date: dto.receiptDate,
      receipt_amount: dto.amount,
      receipt_mode: mode.category === 'CASH' ? ReceiptMode.CASH : mode.code as ReceiptMode,
      payment_type: dto.paymentType,
      bank_id: dto.bankId,
      bank_name: dto.bankName,
      bank_reference: reference,
      cheque_number: dto.chequeNo,
      cheque_date: dto.chequeDate,
      ledger_account_id: ledgerId ?? undefined,
      allocations:
        dto.paymentType === 'AGAINST_INVOICE'
          ? (dto.allocations ?? []).map((a) => ({
              invoice_id: a.invoiceId,
              allocated_amount: a.amount,
            }))
          : undefined,
      remarks: dto.narration?.trim() || `${mode.name} received from ${dto.receivedFrom.trim()}`,
      created_by: actor.name,
      created_by_id: actor.id,
      auth_token: authToken,
    }) as CreateReceiptDto;
    const qr: QueryRunner = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const receipt: any = await this.arService.createReceipt(receiptDto, qr);

      await this.cashTxRepo.insert({
        source_type: 'AR_RECEIPT',
        direction: 'IN',
        source_id: receipt.receipt_id,
        source_ref: receipt.receipt_no,
        company_key: dto.companyKey ?? null,
        payment_date: dto.receiptDate,
        amount: dto.amount,
        currency_code: receipt.currency_code || 'BIF',
        local_currency: receipt.currency_code || 'BIF',
        exchange_rate: 1,
        local_amount: dto.amount,
        narration: receiptDto.remarks ?? null,
        receiver_name: dto.receivedFrom.trim(),
        paid_by: actor.id,
        status: approvalRequired ? 'PENDING_APPROVAL' : (mode.autoPost ? 'CASH_PAID' : 'PENDING_APPROVAL'),
        ledger_account_id: ledgerId ?? null,
        payment_mode_id: mode.id,
        reference_no: reference ?? null,
        instrument_date: dto.chequeDate ?? null,
        clearance_status: mode.category === 'CHEQUE'
          ? 'PENDING'
          : 'NOT_REQUIRED',
      }, qr);
      await qr.commitTransaction();
      if (approvalRequired) {
        const approval = await this.approvalService.submitRequest({
          userKey: Number(actor.id),
          moduleCode: 'CLIENT_RECEIPT',
          operation: 'CREATE',
          entityType: 'ClientReceipt',
          entityId: receipt.receipt_id,
          payload: {
            receipt_id: receipt.receipt_id, receipt_no: receipt.receipt_no,
            client_id: dto.clientId, amount: dto.amount, receipt_date: dto.receiptDate,
            receipt_mode: receiptDto.receipt_mode, payment_type: dto.paymentType,
            ledger_account_id: ledgerId ?? null, narration: receiptDto.remarks,
            allocations: receiptDto.allocations ?? [],
          },
        });
        return { ...receipt, pending_approval: !!approval, message: `Receipt ${receipt.receipt_no} submitted to Accounts for approval.` };
      }
      return receipt;
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }
}