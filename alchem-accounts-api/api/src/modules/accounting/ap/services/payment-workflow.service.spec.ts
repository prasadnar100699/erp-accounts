import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PaymentWorkflowService } from './payment-workflow.service';
import { PaymentRejectionType } from '../enums/payment-rejection-type.enum';
import { BankStatus } from '../enums/bank-status.enum';

const makeService = (
  paymentOverrides: Record<string, unknown> = {},
  workflowOverrides: Record<string, unknown> = {},
  auditError?: Error,
) => {
  const payment = {
    id: 8,
    is_deleted: 0,
    source_payment_waiting_id: 17,
    payment_status: 'PAYMENT_CREATED',
    ...paymentOverrides,
  };
  const workflow = {
    payment_id: 8,
    source_payment_waiting_id: 17,
    bank_status: BankStatus.PENDING,
    ovp_sent: 0,
    ...workflowOverrides,
  };
  const paymentQuery = {
    setLock: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(payment),
  };
  const paymentRepository = {
    createQueryBuilder: jest.fn().mockReturnValue(paymentQuery),
    save: jest.fn().mockResolvedValue(payment),
  };
  const manager = {
    getRepository: jest.fn().mockReturnValue(paymentRepository),
  };
  const queryRunner = {
    manager,
    connect: jest.fn(),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    release: jest.fn(),
  };
  const inventoryDs = { query: jest.fn().mockResolvedValue([]) };
  const workflowRepo = {
    findByPaymentIdForUpdate: jest.fn().mockResolvedValue(workflow),
    ensure: jest.fn(),
    save: jest.fn().mockResolvedValue(workflow),
  };
  const auditRepo = {
    logEvent: auditError
      ? jest.fn().mockRejectedValue(auditError)
      : jest.fn().mockResolvedValue({}),
  };
  const service = new PaymentWorkflowService(
    { createQueryRunner: jest.fn().mockReturnValue(queryRunner) } as any,
    inventoryDs as any,
    { query: jest.fn().mockResolvedValue([{ user_key: 13 }]) } as any,
    workflowRepo as any,
    {} as any,
    auditRepo as any,
  );

  return {
    service,
    payment,
    paymentRepository,
    paymentQuery,
    workflow,
    queryRunner,
    inventoryDs,
    workflowRepo,
    auditRepo,
  };
};

describe('PaymentWorkflowService.markOvpSent', () => {
  it('updates the Accounts payment status and projects OVP_SENT', async () => {
    const ctx = makeService({ payment_status: 'BANK_SLIP_CREATED' });

    const result = await ctx.service.markOvpSent(
      8,
      { sent_date: '2026-01-05', reference_number: 'OVP-123' },
      { user_key: 13 },
    );

    expect(ctx.payment.payment_status).toBe('OVP_SENT');
    expect(ctx.paymentRepository.save).toHaveBeenCalledWith(ctx.payment);
    expect(ctx.workflow.bank_status).toBe(BankStatus.OVP_SENT);
    expect(result.bank.status).toBe(BankStatus.OVP_SENT);
    expect(ctx.inventoryDs.query).toHaveBeenCalledWith(
      expect.stringContaining('sent_to_bank'),
      expect.arrayContaining(['YES', 'OVP_SENT']),
    );
    expect(ctx.queryRunner.commitTransaction).toHaveBeenCalledTimes(1);
  });
});

describe('PaymentWorkflowService.rejectPayment', () => {
  it('records a bank rejection after OVP submission and projects both statuses', async () => {
    const ctx = makeService(
      { payment_status: 'BANK_SLIP_CREATED' },
      { bank_status: BankStatus.OVP_SENT, ovp_sent: 1 },
    );

    const result = await ctx.service.rejectPayment(
      8,
      {
        rejectionReason: 'Incorrect beneficiary bank details',
      },
      { user_key: 13 },
    );

    expect(ctx.payment.payment_status).toBe('REJECTED_FROM_BANK');
    expect(ctx.workflow.bank_status).toBe(BankStatus.REJECTED_FROM_BANK);
    expect(ctx.workflow.rejection_type).toBe(PaymentRejectionType.REJECTED_FROM_BANK);
    expect(ctx.workflow.bank_rejection_reason).toBe('Incorrect beneficiary bank details');
    expect(result.rejectedBy).toBe(13);
    expect(ctx.auditRepo.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'BANK_REJECTED',
        oldStatus: 'BANK_SLIP_CREATED',
        newStatus: 'REJECTED_FROM_BANK',
        reason: 'Incorrect beneficiary bank details',
        performedBy: 13,
      }),
      ctx.queryRunner.manager,
    );
    expect(ctx.inventoryDs.query).toHaveBeenCalledWith(
      expect.stringContaining('bank_status = ?'),
      expect.arrayContaining(['REJECTED_FROM_BANK', 'REJECTED_FROM_BANK']),
    );
    expect(ctx.queryRunner.commitTransaction).toHaveBeenCalledTimes(1);
  });

  it('rejects whitespace-only reasons', async () => {
    const ctx = makeService();

    await expect(
      ctx.service.rejectPayment(
        8,
        { rejectionReason: '  \n ' },
        { user_key: 13 },
      ),
    ).rejects.toThrow(BadRequestException);
    expect(ctx.queryRunner.startTransaction).not.toHaveBeenCalled();
  });

  it('prevents bank rejection before OVP submission and rejection after settlement', async () => {
    const notSubmitted = makeService();
    await expect(
      notSubmitted.service.rejectPayment(
        8,
        {
          rejectionReason: 'Bank rejected the payment',
        },
        { user_key: 13 },
      ),
    ).rejects.toThrow(ConflictException);
    expect(notSubmitted.queryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);

    const settled = makeService(
      { payment_status: 'PAID' },
      { bank_status: BankStatus.ACCEPTED, ovp_sent: 1 },
    );
    await expect(
      settled.service.rejectPayment(
        8,
        {
          rejectionReason: 'Bank rejected the payment',
        },
        { user_key: 13 },
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents repeated rejection and rejects missing payments or unauthenticated users', async () => {
    const alreadyRejected = makeService(
      { payment_status: 'REJECTED_FROM_BANK' },
      {
        bank_status: BankStatus.REJECTED_FROM_BANK,
        ovp_sent: 1,
        rejection_type: PaymentRejectionType.REJECTED_FROM_BANK,
      },
    );
    await expect(
      alreadyRejected.service.rejectPayment(
        8,
        {
          rejectionReason: 'Another reason',
        },
        { user_key: 13 },
      ),
    ).rejects.toThrow(ConflictException);

    const missingPayment = makeService();
    missingPayment.paymentQuery.getOne.mockResolvedValue(null);
    await expect(
      missingPayment.service.rejectPayment(
        404,
        {
          rejectionReason: 'Bank rejection reason',
        },
        { user_key: 13 },
      ),
    ).rejects.toThrow(NotFoundException);

    const unauthenticated = makeService();
    await expect(
      unauthenticated.service.rejectPayment(
        8,
        {
          rejectionReason: 'Bank rejection reason',
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(unauthenticated.queryRunner.startTransaction).not.toHaveBeenCalled();
  });

  it('rolls back payment and workflow changes when audit insertion fails', async () => {
    const ctx = makeService(
      { payment_status: 'BANK_SLIP_CREATED' },
      { bank_status: BankStatus.OVP_SENT, ovp_sent: 1 },
      new Error('audit insert failed'),
    );

    await expect(
      ctx.service.rejectPayment(
        8,
        {
          rejectionReason: 'Bank rejected the payment',
        },
        { user_key: 13 },
      ),
    ).rejects.toThrow('audit insert failed');

    expect(ctx.queryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(ctx.queryRunner.commitTransaction).not.toHaveBeenCalled();
    expect(ctx.inventoryDs.query).not.toHaveBeenCalled();
  });
});
