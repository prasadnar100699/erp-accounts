// src/modules/accounting/voucher/services/voucher.service.ts
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { JournalRepository } from '../repositories/journal.repository';
import { VoucherQueryDto } from '../dto/voucher-query.dto';
import { UpdateVoucherDto } from '../dto/update-voucher.dto';

import { JournalEntry } from '../../entities/journal-entry.entity';
import { JournalLine } from '../../entities/journal-line.entity';
import { ChartOfAccount } from '../../entities/coa.entity';

@Injectable()
export class VoucherService {
  constructor(
    private readonly journalRepository: JournalRepository,
    private readonly dataSource: DataSource, // Needed for transactions
  ) {}

    async getJournals(query: VoucherQueryDto) {
        if (query.page) {
        query.offset = (query.page - 1) * (query.limit || 10);
        }

        const { journals, total } = await this.journalRepository.getJournals(query);

        const data = journals.map((j) => {
        const debitTotal = (j.lines || []).reduce(
            (sum, line) => sum + Number(line.debit || 0),
            0,
        );

        const creditTotal = (j.lines || []).reduce(
            (sum, line) => sum + Number(line.credit || 0),
            0,
        );

        const amount = Math.max(debitTotal, creditTotal);

        const isReversal = !!j.reference_number?.startsWith('REV-');

        const isPosted = (j as any).is_posted ?? false;
        const status = isReversal
            ? 'reversed'
            : isPosted
            ? 'posted'
            : 'draft';

        let particulars = j.description || '';

        if (!particulars && j.lines?.length) {
            particulars = [
            ...new Set(
                j.lines
                .filter((l) => l.account?.name)
                .map((l) => l.account.name),
            ),
            ].join(', ');
        }

        return {
            id: j.id,
            date: j.date,
            description: j.description,
            particulars,
            reference_type: j.reference_type,
            reference_number: j.reference_number,
            voucher_number: j.voucher_number,
            voucher_type: j.voucher_type || 'JOURNAL',
            amount,
            source: j.reference_type, // Fixed for frontend
            is_posted: isPosted,
            is_system_generated: (j as any).is_system_generated ?? false,
            is_reversal: isReversal,
            status,
            posted_at: (j as any).posted_at,
        };
        });

        return {
        data,
        total,
        limit: query.limit,
        offset: query.offset,
        page: Math.floor((query.offset || 0) / (query.limit || 10)) + 1,
        total_pages: Math.ceil(total / (query.limit || 10)),
        };
    }

    async updateManualJournal(id: number, payload: UpdateVoucherDto) {
        // 1. Fetch existing journal with lines
        const journal = await this.journalRepository.findOne({
            where: { id },
            relations: {
                lines: true, // Changed from ['lines'] to object mapping format
            },
        });

        if (!journal) {
        throw new NotFoundException(`Journal with ID ${id} not found`);
        }

        // Prevent editing posted journals
        if ((journal as any).is_posted) {
        throw new BadRequestException('Cannot edit a posted journal');
        }

        // 2. Business validation
        let totalDebit = 0;
        let totalCredit = 0;

        for (const ln of payload.lines) {
        const debit = Number(ln.debit || 0);
        const credit = Number(ln.credit || 0);

        if (debit > 0 && credit > 0) {
            throw new BadRequestException('A line cannot have both debit and credit amounts');
        }
        if (debit + credit <= 0) {
            throw new BadRequestException('Line amount must be greater than zero');
        }

        totalDebit += debit;
        totalCredit += credit;

        // Validate account
        const acc = await this.dataSource.getRepository(ChartOfAccount).findOne({
            where: { id: ln.account_id },
        });

        if (!acc) {
            throw new BadRequestException(`Account ${ln.account_id} not found`);
        }
        if (!acc.allow_posting || acc.is_group) {
            throw new BadRequestException(
            `Account ${ln.account_id} is not a valid posting ledger`,
            );
        }
        }

        if (Math.abs(totalDebit - totalCredit) > 0.01) {
        throw new BadRequestException('Total debit must equal total credit');
        }

        // 3. Transactional update
        const queryRunner = this.dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();

        try {
        // Update journal header
        journal.date = payload.date;
        journal.description = payload.narration;
        (journal as any).reference_id = payload.reference || null;
        (journal as any).fiscal_period_id = payload.fiscal_period_id;
        (journal as any).company_id = parseInt(payload.company_key as string, 10);

        await queryRunner.manager.save(JournalEntry, journal);

        // Delete old lines
        await queryRunner.manager.delete(JournalLine, { journal_id: journal.id });

        // Create new lines
        const newLines = payload.lines.map((ln) => {
            const line = new JournalLine();
            line.journal_id = journal.id;
            line.account_id = ln.account_id;
            line.debit = ln.debit || 0;
            line.credit = ln.credit || 0;
            line.line_description = ln.line_narration || '';
            line.fiscal_period_id = payload.fiscal_period_id;
            return line;
        });

        await queryRunner.manager.save(JournalLine, newLines);

        await queryRunner.commitTransaction();

        return {
            id: journal.id,
            voucher_number: journal.voucher_number,
            voucher_type: journal.voucher_type,
            status: 'draft',
            message: 'Journal voucher updated successfully',
        };
        } catch (err: any) {
        await queryRunner.rollbackTransaction();
        throw new BadRequestException(`Failed to update manual journal: ${err.message}`);
        } finally {
        await queryRunner.release();
        }
    }

    async getJournalDetail(id: number) {
    const journal = await this.journalRepository.findOne({
        where: { id },
        relations: {
        lines: {
            account: true, // Auto-joins the account table to get codes and names
        },
        },
    });

    if (!journal) {
        throw new NotFoundException(`Journal ${id} not found`);
    }

    return {
        id: journal.id,
        date: journal.date,
        description: journal.description,
        reference_type: journal.reference_type,
        reference_id: journal.reference_id,
        is_posted: journal.is_posted,
        is_system_generated: journal.is_system_generated,
        posted_at: journal.posted_at ? journal.posted_at.toString() : null,
        posted_by: journal.posted_by,
        lines: (journal.lines || []).map((line) => ({
        id: line.id,
        account_id: line.account_id,
        account_code: line.account?.code || null,
        account_name: line.account?.name || null,
        debit: Number(line.debit || 0),
        credit: Number(line.credit || 0),
        description: line.line_description || '',
        })),
    };
    }
}