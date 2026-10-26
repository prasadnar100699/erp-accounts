// src/modules/accounting/coa/services/coa.service.spec.ts
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { CoaService } from '../services/coa.service';
import { CoaRepository } from '../repositories/coa.repository';

describe('CoaService', () => {
  let service: CoaService;
  let repo: jest.Mocked<CoaRepository>;

  beforeEach(() => {
    repo = {
      findAll: jest.fn(),
      findByCode: jest.fn(),
      findChildren: jest.fn(),
      findActiveChildren: jest.fn(),
      findTree: jest.fn(),
      findOne: jest.fn(),
      getAncestorIds: jest.fn(),
      existsById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      hasPostings: jest.fn(),
      findLedgerSummary: jest.fn(),
      findByNameAndParent: jest.fn(),
    } as unknown as jest.Mocked<CoaRepository>;

    service = new CoaService(repo);
  });

  const baseAccount = (overrides: Partial<any> = {}) => ({
    id: 1,
    code: '1000',
    name: 'Current Assets',
    account_type: 'ASSET',
    normal_balance: 'DEBIT',
    allow_posting: false,
    is_group: true,
    is_locked: false,
    system_account: false,
    is_active: true,
    currency: null,
    parent_id: null,
    is_default_control: false,
    ...overrides,
  });

  describe('create', () => {
    it('defaults a group account to BIF and still forces allow_posting=false', async () => {
      repo.findByCode.mockResolvedValue(null);
      repo.findByNameAndParent.mockResolvedValue(null);
      repo.create.mockImplementation(async (data) => ({ id: 1, ...data } as any));

      const dto: any = {
        code: '3000',
        name: 'Capital Account',
        account_type: 'EQUITY',
        is_group: true,
      };

      const result = await service.create(dto);

      expect(result.allow_posting).toBe(false);
      expect(result.currency).toBe('BIF');
    });

    it('keeps an explicit currency on a non-group ledger account', async () => {
      repo.findByCode.mockResolvedValue(null);
      repo.findByNameAndParent.mockResolvedValue(null);
      repo.create.mockImplementation(async (data) => ({ id: 2, ...data } as any));

      const dto: any = {
        code: '1120-USD',
        name: 'USD Bank Account',
        account_type: 'ASSET',
        is_group: false,
        currency: 'USD',
      };

      const result = await service.create(dto);
      expect(result.currency).toBe('USD');
    });

    it('defaults currency to BIF for a ledger created without one', async () => {
      repo.findByCode.mockResolvedValue(null);
      repo.findByNameAndParent.mockResolvedValue(null);
      repo.create.mockImplementation(async (data) => ({ id: 3, ...data } as any));

      const dto: any = {
        code: '1210',
        name: 'Input TVA',
        account_type: 'ASSET',
        is_group: false,
      };

      const result = await service.create(dto);
      expect(result.currency).toBe('BIF');
    });

    it('rejects a duplicate code', async () => {
      repo.findByCode.mockResolvedValue(baseAccount());

      await expect(
        service.create({ code: '1000', name: 'X', account_type: 'ASSET' } as any),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects a duplicate name under the same parent', async () => {
      repo.findByCode.mockResolvedValue(null);
      repo.findByNameAndParent.mockResolvedValue(baseAccount());

      await expect(
        service.create({
          code: '9999',
          name: 'Current Assets',
          account_type: 'ASSET',
          parent_id: null,
        } as any),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects a non-existent parent_id', async () => {
      repo.findByCode.mockResolvedValue(null);
      repo.existsById.mockResolvedValue(false);

      await expect(
        service.create({
          code: '9999',
          name: 'Orphan',
          account_type: 'ASSET',
          parent_id: 999,
        } as any),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('update', () => {
    it('converting a ledger to a group clears allow_posting and preserves currency', async () => {
      repo.findOne.mockResolvedValue(
        baseAccount({ is_group: false, allow_posting: true, currency: 'USD' }),
      );
      repo.update.mockImplementation(async (id, data) =>
        ({ ...baseAccount({ is_group: false, currency: 'USD' }), ...data } as any),
      );

      const result = await service.update(1, { is_group: true } as any);

      expect(result!.allow_posting).toBe(false);
      expect(repo.update).toHaveBeenCalledWith(1, {
        is_group: true,
        allow_posting: false,
      });
    });

    it.each([null, ''])('defaults a cleared currency (%s) to BIF', async (currency) => {
      repo.findOne.mockResolvedValue(
        baseAccount({ is_group: false, currency: 'USD' }),
      );
      repo.update.mockResolvedValue(
        baseAccount({ is_group: false, currency: 'BIF' }),
      );

      await service.update(1, { currency } as any);

      expect(repo.update).toHaveBeenCalledWith(1, { currency: 'BIF' });
    });

    it('rejects self-parenting', async () => {
      repo.findOne.mockResolvedValue(baseAccount({ id: 5 }));

      await expect(service.update(5, { parent_id: 5 } as any)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects an invalid (non-existent) parent', async () => {
      repo.findOne.mockResolvedValue(baseAccount({ id: 5 }));
      repo.existsById.mockResolvedValue(false);

      await expect(service.update(5, { parent_id: 999 } as any)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects a circular hierarchy (parent is actually a descendant)', async () => {
      // Account 1 is being asked to become a child of account 10, but 10's
      // ancestor chain already contains 1 (i.e. 10 is currently a descendant
      // of 1) — this would create a cycle.
      repo.findOne.mockResolvedValue(baseAccount({ id: 1 }));
      repo.existsById.mockResolvedValue(true);
      repo.getAncestorIds.mockResolvedValue([10, 4, 1]);

      await expect(service.update(1, { parent_id: 10 } as any)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects editing a locked account', async () => {
      repo.findOne.mockResolvedValue(baseAccount({ is_locked: true }));

      await expect(service.update(1, { name: 'New name' } as any)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects editing a system account', async () => {
      repo.findOne.mockResolvedValue(baseAccount({ system_account: true }));

      await expect(service.update(1, { name: 'New name' } as any)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects a duplicate name under the same parent on rename', async () => {
      repo.findOne.mockResolvedValue(baseAccount({ id: 1, name: 'Old Name', parent_id: null }));
      repo.findByNameAndParent.mockResolvedValue(baseAccount({ id: 2, name: 'New Name' }));

      await expect(service.update(1, { name: 'New Name' } as any)).rejects.toThrow(
        ConflictException,
      );
    });

    it('allows the same name under a different parent', async () => {
      repo.findOne.mockResolvedValue(baseAccount({ id: 1, name: 'Old Name', parent_id: 7 }));
      repo.findByNameAndParent.mockResolvedValue(null);
      repo.update.mockResolvedValue(baseAccount({ id: 1, name: 'Sales Account' }) as any);

      await expect(
        service.update(1, { name: 'Sales Account' } as any),
      ).resolves.toBeDefined();
    });

    it('rejects deactivating an account with active children', async () => {
      repo.findOne.mockResolvedValue(baseAccount({ id: 1, is_active: true }));
      repo.findActiveChildren.mockResolvedValue([baseAccount({ id: 2 })] as any);

      await expect(service.update(1, { is_active: false } as any)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('toggleActive / deleteAccount (soft delete)', () => {
    it('blocks deactivation via toggleActive when active children exist', async () => {
      repo.findOne.mockResolvedValue(baseAccount({ id: 1, is_active: true }));
      repo.findActiveChildren.mockResolvedValue([baseAccount({ id: 2 })] as any);

      await expect(service.toggleActive(1)).rejects.toThrow(BadRequestException);
    });

    it('blocks deactivation via toggleActive when the account has postings', async () => {
      repo.findOne.mockResolvedValue(baseAccount({ id: 1, is_active: true }));
      repo.findActiveChildren.mockResolvedValue([]);
      repo.hasPostings.mockResolvedValue(true);

      await expect(service.toggleActive(1)).rejects.toThrow(BadRequestException);
    });

    it('allows re-activating an inactive account without the guard', async () => {
      repo.findOne.mockResolvedValue(baseAccount({ id: 1, is_active: false }));
      repo.update.mockResolvedValue(baseAccount({ id: 1, is_active: true }) as any);

      await expect(service.toggleActive(1)).resolves.toBeDefined();
      expect(repo.findActiveChildren).not.toHaveBeenCalled();
    });

    it('soft-deletes (deactivates) via deleteAccount, never a hard delete', async () => {
      repo.findOne.mockResolvedValue(baseAccount({ id: 1, is_active: true }));
      repo.findActiveChildren.mockResolvedValue([]);
      repo.hasPostings.mockResolvedValue(false);
      repo.update.mockResolvedValue(baseAccount({ id: 1, is_active: false }) as any);

      const result = await service.deleteAccount(1);

      expect(repo.delete).not.toHaveBeenCalled();
      expect(repo.update).toHaveBeenCalledWith(1, { is_active: false });
      expect(result.success).toBe(true);
    });

    it('throws NotFoundException for a non-existent account', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.deleteAccount(999)).rejects.toThrow(NotFoundException);
    });
  });
});