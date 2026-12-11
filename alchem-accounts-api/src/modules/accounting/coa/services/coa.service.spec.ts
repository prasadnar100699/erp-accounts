// src/modules/accounting/coa/services/coa.service.spec.ts
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { CoaService } from './coa.service';
import { CoaRepository } from '../repositories/coa.repository';
import { CoaAuditService } from '../audit/coa-audit.service';

describe('CoaService', () => {
  let service: CoaService;
  let repo: jest.Mocked<CoaRepository>;
  let audit: jest.Mocked<CoaAuditService>;
  const manager = {} as any;
  const dataSource: any = {
    transaction: jest.fn((cb: any) => cb(manager)),
  };

  beforeEach(() => {
    repo = {
      findByCode: jest.fn(),
      findChildren: jest.fn().mockResolvedValue([]),
      findActiveChildren: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      findAllForHierarchy: jest.fn().mockResolvedValue([]),
      getAncestorIds: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      hasPostings: jest.fn().mockResolvedValue(false),
      findByNameAndParent: jest.fn().mockResolvedValue(null),
    } as unknown as jest.Mocked<CoaRepository>;
    audit = { record: jest.fn() } as unknown as jest.Mocked<CoaAuditService>;
    service = new CoaService(repo, dataSource, audit);
  });

  const acc = (o: Partial<any> = {}) => ({
    id: 10,
    code: '1100',
    name: 'Cash & Bank',
    account_type: 'ASSET',
    normal_balance: 'DEBIT',
    allow_posting: false,
    is_group: true,
    is_locked: false,
    system_account: false,
    is_active: true,
    currency: 'BIF',
    parent_id: 1,
    is_default_control: false,
    ...o,
  });
  const primary = (o: Partial<any> = {}) =>
    acc({ id: 1, code: '1000', name: 'CURRENT ASSETS', parent_id: null, system_account: true, is_locked: true, ...o });

  describe('create', () => {
    it('rejects creating a top-level account (primary groups are fixed)', async () => {
      await expect(
        service.create({ code: '9000', name: 'Rogue Root' } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a ledger as parent', async () => {
      repo.findOne.mockResolvedValue(acc({ is_group: false }) as any);
      await expect(
        service.create({ code: '1111', name: 'X', parent_id: 10 } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('inherits account_type from parent, forces BIF, audits CREATE', async () => {
      repo.findOne.mockResolvedValue(primary() as any);
      repo.findByCode.mockResolvedValue(null);
      repo.create.mockImplementation(async (d: any) => ({ id: 50, ...d }) as any);

      const r: any = await service.create(
        { code: '1110', name: 'Cash-in-Hand', parent_id: 1, is_group: false } as any,
        { id: 'u1', name: 'Prasad' },
      );

      expect(r.account_type).toBe('ASSET');
      expect(r.currency).toBe('BIF');
      expect(r.allow_posting).toBe(true);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'CREATE', actor: { id: 'u1', name: 'Prasad' } }),
        manager,
      );
    });

    it('groups never allow posting', async () => {
      repo.findOne.mockResolvedValue(primary() as any);
      repo.findByCode.mockResolvedValue(null);
      repo.create.mockImplementation(async (d: any) => ({ id: 51, ...d }) as any);
      const r: any = await service.create(
        { code: '1120', name: 'Banks', parent_id: 1, is_group: true, allow_posting: true } as any,
      );
      expect(r.allow_posting).toBe(false);
    });

    it.each(['USD', 'INR'])('rejects non-BIF currency (%s)', async (currency) => {
      repo.findOne.mockResolvedValue(primary() as any);
      await expect(
        service.create({ code: '1130', name: 'USD Bank', parent_id: 1, currency } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects an account_type that conflicts with the parent', async () => {
      repo.findOne.mockResolvedValue(primary() as any);
      await expect(
        service.create({ code: '1130', name: 'X', parent_id: 1, account_type: 'EXPENSE' } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a duplicate code', async () => {
      repo.findOne.mockResolvedValue(primary() as any);
      repo.findByCode.mockResolvedValue(acc() as any);
      await expect(
        service.create({ code: '1100', name: 'X', parent_id: 1 } as any),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects a duplicate name under the same parent', async () => {
      repo.findOne.mockResolvedValue(primary() as any);
      repo.findByCode.mockResolvedValue(null);
      repo.findByNameAndParent.mockResolvedValue(acc() as any);
      await expect(
        service.create({ code: '9999', name: 'Cash & Bank', parent_id: 1 } as any),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('update', () => {
    it('rejects editing a primary group', async () => {
      repo.findOne.mockResolvedValue(primary() as any);
      await expect(service.update(1, { name: 'X' } as any)).rejects.toThrow(BadRequestException);
    });

    it('rejects moving an account to the top level', async () => {
      repo.findOne.mockResolvedValue(acc() as any);
      await expect(service.update(10, { parent_id: null } as any)).rejects.toThrow(BadRequestException);
    });

    it('transfers a group across primary groups and reclassifies its descendants', async () => {
      const source = acc({ id: 10, parent_id: 1 });
      const sourcePrimary = primary({ id: 1, account_type: 'ASSET' });
      const destination = primary({ id: 2, name: 'CURRENT LIABILITIES', account_type: 'LIABILITY' });
      repo.findOne
        .mockResolvedValueOnce(source as any)
        .mockResolvedValueOnce(destination as any);
      repo.getAncestorIds.mockResolvedValue([2]);
      const childLedger = acc({
        id: 11,
        code: '1110',
        name: 'Cash Ledger',
        parent_id: 10,
        is_group: false,
        allow_posting: true,
      });
      repo.findAllForHierarchy.mockResolvedValue([sourcePrimary, source, childLedger, destination] as any);
      repo.update.mockImplementation(async (id: number, patch: any) => ({
        ...(id === 10 ? source : childLedger), ...patch,
      }) as any);

      await service.transferToPrimaryGroup(10, 2);

      expect(repo.update).toHaveBeenCalledWith(10, expect.objectContaining({
        parent_id: 2,
        account_type: 'LIABILITY',
      }), manager);
      expect(repo.update).toHaveBeenCalledWith(11, expect.objectContaining({
        account_type: 'LIABILITY',
        normal_balance: 'CREDIT',
      }), manager);
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
        action: 'TRANSFER',
        summary: expect.stringContaining('CURRENT LIABILITIES'),
      }), manager);
    });

    it('transfers a standalone ledger across account types', async () => {
      const ledger = acc({ id: 20, is_group: false, allow_posting: true });
      const destination = primary({ id: 3, name: 'CAPITAL & EQUITY', account_type: 'EQUITY' });
      repo.findOne
        .mockResolvedValueOnce(ledger as any)
        .mockResolvedValueOnce(destination as any);
      repo.getAncestorIds.mockResolvedValue([3]);
      repo.findAllForHierarchy.mockResolvedValue([primary(), ledger, destination] as any);
      repo.update.mockImplementation(async (_id: number, patch: any) => ({ ...ledger, ...patch }) as any);

      await service.transferToPrimaryGroup(20, 3);

      expect(repo.update).toHaveBeenCalledWith(20, expect.objectContaining({
        parent_id: 3,
        account_type: 'EQUITY',
        normal_balance: 'CREDIT',
      }), manager);
    });

    it('rejects a circular hierarchy', async () => {
      repo.findOne
        .mockResolvedValueOnce(acc({ id: 1, parent_id: 7 }) as any)
        .mockResolvedValueOnce(acc({ id: 10, parent_id: 4 }) as any);
      repo.getAncestorIds.mockResolvedValue([10, 4, 1]);
      await expect(service.update(1, { parent_id: 10 } as any)).rejects.toThrow(BadRequestException);
    });

    it('rejects editing a locked / system account', async () => {
      repo.findOne.mockResolvedValue(acc({ is_locked: true }) as any);
      await expect(service.update(10, { name: 'N' } as any)).rejects.toThrow(BadRequestException);
      repo.findOne.mockResolvedValue(acc({ system_account: true }) as any);
      await expect(service.update(10, { name: 'N' } as any)).rejects.toThrow(BadRequestException);
    });

    it('rejects a duplicate name under the same parent on rename', async () => {
      repo.findOne.mockResolvedValue(acc() as any);
      repo.findByNameAndParent.mockResolvedValue(acc({ id: 99 }) as any);
      await expect(service.update(10, { name: 'Taken' } as any)).rejects.toThrow(ConflictException);
    });

    it('rejects non-BIF currency; clearing it falls back to BIF', async () => {
      repo.findOne.mockResolvedValue(acc({ is_group: false, allow_posting: true }) as any);
      await expect(service.update(10, { currency: 'USD' } as any)).rejects.toThrow(BadRequestException);

      repo.update.mockResolvedValue(acc() as any);
      await service.update(10, { currency: '' } as any); // already BIF => no-op
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('writes an UPDATE audit row with only the changed fields', async () => {
      repo.findOne.mockResolvedValue(acc() as any);
      repo.update.mockResolvedValue(acc({ name: 'Cash and Bank' }) as any);

      await service.update(10, { name: 'Cash and Bank' } as any, { id: 'u1', name: 'Prasad' });

      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'UPDATE' }),
        manager,
      );
      expect(repo.update).toHaveBeenCalledWith(
        10,
        expect.objectContaining({ name: 'Cash and Bank' }),
        manager,
      );
    });

    it('does nothing (no audit) when nothing changed', async () => {
      repo.findOne.mockResolvedValue(acc() as any);
      await service.update(10, { name: 'Cash & Bank' } as any);
      expect(repo.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('rejects converting a group with children into a ledger', async () => {
      repo.findOne.mockResolvedValue(acc() as any);
      repo.findChildren.mockResolvedValue([acc({ id: 11 })] as any);
      await expect(service.update(10, { is_group: false } as any)).rejects.toThrow(BadRequestException);
    });

    it('rejects deactivating an account with active children', async () => {
      repo.findOne.mockResolvedValue(acc() as any);
      repo.findActiveChildren.mockResolvedValue([acc({ id: 11 })] as any);
      await expect(service.update(10, { is_active: false } as any)).rejects.toThrow(BadRequestException);
    });
  });

  describe('toggleActive / toggleLock / deleteAccount', () => {
    it('blocks every state change on a primary group', async () => {
      repo.findOne.mockResolvedValue(primary() as any);
      await expect(service.toggleActive(1)).rejects.toThrow(BadRequestException);
      await expect(service.toggleLock(1)).rejects.toThrow(BadRequestException);
      await expect(service.deleteAccount(1)).rejects.toThrow(BadRequestException);
    });

    it('blocks deactivation when active children exist', async () => {
      repo.findOne.mockResolvedValue(acc() as any);
      repo.findActiveChildren.mockResolvedValue([acc({ id: 11 })] as any);
      await expect(service.toggleActive(10)).rejects.toThrow(BadRequestException);
    });

    it('re-activates without the deactivation guard and audits ACTIVATE', async () => {
      repo.findOne.mockResolvedValue(acc({ is_active: false }) as any);
      repo.update.mockResolvedValue(acc() as any);
      await service.toggleActive(10);
      expect(repo.findActiveChildren).not.toHaveBeenCalled();
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ACTIVATE' }),
        manager,
      );
    });

    it('soft-deletes (deactivates), never a hard delete, and audits DEACTIVATE', async () => {
      repo.findOne.mockResolvedValue(acc() as any);
      repo.update.mockResolvedValue(acc({ is_active: false }) as any);
      const r = await service.deleteAccount(10);
      expect(repo.delete).not.toHaveBeenCalled();
      expect(repo.update).toHaveBeenCalledWith(10, { is_active: false }, manager);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'DEACTIVATE' }),
        manager,
      );
      expect(r.success).toBe(true);
    });

    it('audits LOCK / UNLOCK', async () => {
      repo.findOne.mockResolvedValue(acc() as any);
      const r = await service.toggleLock(10);
      expect(r.is_locked).toBe(true);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'LOCK' }),
        manager,
      );
    });

    it('throws NotFoundException for a non-existent account', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.deleteAccount(999)).rejects.toThrow(NotFoundException);
    });
  });
});
