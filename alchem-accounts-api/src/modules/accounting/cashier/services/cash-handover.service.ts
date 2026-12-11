// src/modules/accounting/cashier/services/cash-handover.service.ts
// Balance rules (BIF, per company):
//   Opening = previous handover's closing balance
//             + entries recorded for that date after the handover was saved
//             + movement on any days between it and this date
//             (no previous handover: ledger net before the date)
//   Today   = cash received - cash paid on the handover date
//   Total   = Opening + Today
//   Closing = Total - handed over (always calculated by the backend)
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';

import { CashHandover } from '../../entities/cash-handover.entity';
import {
  CancelCashHandoverDto,
  CashHandoverListQueryDto,
  CreateCashHandoverDto,
} from '../dto/cash-handover.dto';
import { CashierService } from './cashier.service';
import { Between, DataSource, EntityManager, LessThan, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';

export const DENOMINATIONS = [100, 500, 1000, 2000, 5000, 10000] as const;

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

@Injectable()
export class CashHandoverService {
  constructor(
    @InjectRepository(CashHandover)
    private readonly repo: Repository<CashHandover>,
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('users') private readonly usersDs: DataSource,
    private readonly cashierService: CashierService,
  ) {}

  /** Business date in Burundi, independent of the server's timezone. */
  today(): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: process.env.CASHIER_TIMEZONE || 'Africa/Bujumbura',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }

  async context(companyKey: number, date: string | undefined, user: any) {
    const actor = await this.cashierService.resolveActor(user);
    const day = date || this.today();
    const balances = await this.balances(companyKey, day);
    return {
      date: day,
      cashierName: actor.name,
      denominations: DENOMINATIONS,
      ...balances,
    };
  }

  async create(dto: CreateCashHandoverDto, user: any): Promise<CashHandover> {
    const actor = await this.cashierService.resolveActor(user);
    if (dto.handoverDate > this.today()) {
      throw new BadRequestException('Handover date cannot be in the future.');
    }
    const receiver = dto.handedOverToName.trim();
    if (!receiver) throw new BadRequestException('"Cash Handover To" is required.');

    const b = await this.balances(dto.companyKey, dto.handoverDate);
    if (b.blockedReason) throw new ConflictException(b.blockedReason);

    // Never trust a total sent by the browser.
    const amount =
      dto.qty100 * 100 +
      dto.qty500 * 500 +
      dto.qty1000 * 1000 +
      dto.qty2000 * 2000 +
      dto.qty5000 * 5000 +
      dto.qty10000 * 10000;
    if (amount <= 0) {
      throw new BadRequestException('Enter at least one denomination quantity.');
    }

    // Opening cash can only be initialized manually before the company's
    // first submitted handover. Once a handover exists, opening is derived
    // from the previous closing balance plus valid carried-forward movements.
    const openingCash =
      b.openingEditable && dto.openingCash != null
        ? round2(Number(dto.openingCash))
        : round2(Number(b.openingCash));

    if (!Number.isFinite(openingCash) || openingCash < 0) {
      throw new BadRequestException('Opening cash must be a valid non-negative amount.');
    }

    const todayCash = round2(Number(b.todayCash));
    const totalBefore = round2(openingCash + todayCash);

    // Cash difference is intentionally allowed to be negative. Sometimes the
    // physical cash counted at handover is greater than the calculated cash
    // position; save the count and preserve the signed difference for review.
    // Never accept closingBalance from the client.
    const cashDifference = round2(totalBefore - amount);
    const closingBalance = cashDifference;

    try {
      return await this.repo.manager.transaction(async (m) => {
        const row = await m.save(
          m.create(CashHandover, {
            handoverNo: `TMP-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
            companyKey: dto.companyKey,
            handoverDate: dto.handoverDate,
            cashierKey: actor.id,
            cashierName: actor.name,
            handedOverToKey: dto.handedOverToKey ?? null,
            handedOverToName: receiver,
            qty100: dto.qty100,
            qty500: dto.qty500,
            qty1000: dto.qty1000,
            qty2000: dto.qty2000,
            qty5000: dto.qty5000,
            qty10000: dto.qty10000,
            currencyCode: 'BIF',
            handoverAmount: amount,
            openingCash,
            todayCash,
            totalBefore,
            closingBalance,
            remarks: dto.remarks?.trim() || null,
            status: 'SUBMITTED',
            activeFlag: 1,
          }),
        );
        row.handoverNo = `CH-${dto.handoverDate.replace(/-/g, '')}-${String(row.id).padStart(5, '0')}`;
        await m.update(CashHandover, row.id, { handoverNo: row.handoverNo });

        // Create the immutable Daily Cash Report snapshot in the SAME database
        // transaction as the handover. If report creation fails, the handover
        // is rolled back too. This writes reporting tables only; no ledger,
        // voucher, journal, or cash balance tables are modified.
        await this.createDailyCashReportSnapshot(m, row, actor.id, b.cashReceived, b.cashPaid);
        return row;
      });
    } catch (e: any) {
      if (e?.code === 'ER_DUP_ENTRY' || e?.driverError?.code === 'ER_DUP_ENTRY') {
        throw new ConflictException('A handover already exists for this date.');
      }
      throw e;
    }
  }

  async list(q: CashHandoverListQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: any = { companyKey: q.companyKey };
    if (q.fromDate && q.toDate) where.handoverDate = Between(q.fromDate, q.toDate);
    else if (q.fromDate) where.handoverDate = MoreThanOrEqual(q.fromDate);
    else if (q.toDate) where.handoverDate = LessThanOrEqual(q.toDate);

    const [data, total] = await this.repo.findAndCount({
      where,
      order: { handoverDate: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data, total, page, limit };
  }

  async findOne(id: number): Promise<CashHandover> {
    const row = await this.repo.findOne({ where: { id: String(id) } });
    if (!row) throw new NotFoundException('Cash handover not found.');
    return row;
  }

  /** Only the latest handover can be cancelled, so later balances stay valid. */
  async cancel(id: number, dto: CancelCashHandoverDto, user: any) {
    const actor = await this.cashierService.resolveActor(user);
    const row = await this.findOne(id);
    if (row.status === 'CANCELLED') {
      throw new ConflictException('Handover is already cancelled.');
    }
    const latest = await this.latest(row.companyKey);
    if (latest && String(latest.id) !== String(row.id)) {
      throw new ConflictException('Only the latest handover can be cancelled.');
    }
    const reason = dto.reason.trim();
    if (!reason) throw new BadRequestException('Cancellation reason is required.');

    await this.repo.manager.transaction(async (manager) => {
      await manager.update(CashHandover, row.id, {
        status: 'CANCELLED',
        activeFlag: null,
        cancelledBy: actor.id,
        cancelledAt: new Date(),
        cancelReason: reason,
      });
      await manager.query(
        `UPDATE daily_cash_reports
         SET status = 'CANCELLED', cancelled_at = CURRENT_TIMESTAMP
         WHERE handover_id = ?`,
        [row.id],
      );
    });
    return this.findOne(id);
  }

  async recipients(search?: string) {
    const term = `%${(search ?? '').trim()}%`;
    const rows = await this.usersDs.query(
      `SELECT user_key,
              TRIM(CONCAT_WS(' ', first_name, NULLIF(middle_name, ''), last_name)) AS full_name,
              username
       FROM users
       WHERE CONCAT_WS(' ', first_name, NULLIF(middle_name, ''), last_name) LIKE ?
          OR username LIKE ?
       ORDER BY first_name, last_name
       LIMIT 20`,
      [term, term],
    );
    return rows.map((r: any) => ({
      userKey: Number(r.user_key),
      name: r.full_name || r.username,
    }));
  }


  private async createDailyCashReportSnapshot(
    manager: EntityManager,
    handover: CashHandover,
    generatedBy: number,
    cashReceived: number,
    cashPaid: number,
  ): Promise<void> {
    const result: any = await manager.query(
      `INSERT INTO daily_cash_reports
       (report_no, handover_id, company_key, report_date, cashier_key, cashier_name,
        handed_over_to_key, handed_over_to_name, opening_cash, cash_received, cash_paid,
        today_cash, total_before, actual_cash, handover_amount, cash_difference,
        currency_code, status, remarks, generated_by, generated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BIF', 'GENERATED', ?, ?, CURRENT_TIMESTAMP)`,
      [
        `TMP-DCR-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        handover.id,
        handover.companyKey,
        handover.handoverDate,
        handover.cashierKey,
        handover.cashierName,
        handover.handedOverToKey,
        handover.handedOverToName,
        handover.openingCash,
        cashReceived,
        cashPaid,
        handover.todayCash,
        handover.totalBefore,
        handover.totalBefore,
        handover.handoverAmount,
        round2(Number(handover.totalBefore) - Number(handover.handoverAmount)),
        handover.remarks,
        generatedBy,
      ],
    );
    const reportId = Number(result.insertId);
    const reportNo = `DCR-${handover.handoverDate.replace(/-/g, '')}-${String(reportId).padStart(6, '0')}`;
    await manager.query(`UPDATE daily_cash_reports SET report_no = ? WHERE id = ?`, [reportNo, reportId]);

    // Snapshot only BIF cash movements that are included in the handover
    // balance calculation. Non-cash modes and cancelled transactions are out.
    await manager.query(
      `INSERT INTO daily_cash_report_lines
       (report_id, cash_transaction_id, transaction_direction, source_type, source_id,
        source_ref, transaction_date, amount, currency_code, narration, receiver_name,
        voucher_number, payment_mode_name)
       SELECT ?, ct.id, ct.direction, ct.source_type, ct.source_id, ct.source_ref,
              ct.payment_date, COALESCE(ct.local_amount, ct.amount),
              COALESCE(ct.local_currency, ct.currency_code, 'BIF'), ct.narration,
              ct.receiver_name, ct.voucher_number, pm.name
       FROM cash_transactions ct
       LEFT JOIN payment_mode pm ON pm.id = ct.payment_mode_id
       WHERE (ct.company_key = ? OR ct.company_key IS NULL)
         AND ct.status <> 'CANCELLED'
         AND COALESCE(ct.local_currency, 'BIF') = 'BIF'
         AND (ct.payment_mode_id IS NULL OR ct.payment_mode_id IN (
           SELECT id FROM payment_mode
           WHERE UPPER(category) = 'CASH' OR UPPER(code) = 'CASH'
              OR LOWER(TRIM(name)) = 'cash'))
         AND ct.payment_date >= ?
         AND ct.payment_date < DATE_ADD(?, INTERVAL 1 DAY)
       ORDER BY ct.payment_date, ct.id`,
      [reportId, handover.companyKey, handover.handoverDate, handover.handoverDate],
    );
  }

  // ─────────────────────────────────────────────────────────────
  private latest(companyKey: number) {
    return this.repo.findOne({
      where: { companyKey, status: 'SUBMITTED' },
      order: { handoverDate: 'DESC', id: 'DESC' },
    });
  }

  private async balances(companyKey: number, date: string) {
    const [previous, latest] = await Promise.all([
      this.repo.findOne({
        where: { companyKey, status: 'SUBMITTED', handoverDate: LessThan(date) },
        order: { handoverDate: 'DESC', id: 'DESC' },
      }),
      this.latest(companyKey),
    ]);

    const dayBefore = this.addDays(date, -1);
    const today = await this.movement(companyKey, date, date);

    let openingCash: number;
    let carriedCash = 0;

    if (!previous) {
      openingCash = (
        await this.movement(companyKey, null, dayBefore)
      ).net;
    } else {
      const [sameDay, between] = await Promise.all([
        this.movement(companyKey, previous.handoverDate, previous.handoverDate),
        this.movement(companyKey, this.addDays(previous.handoverDate, 1), dayBefore),
      ]);
      carriedCash = round2(sameDay.net - Number(previous.todayCash) + between.net);
      openingCash = round2(Number(previous.closingBalance) + carriedCash);
    }

    let blockedReason: string | null = null;
    if (latest && latest.handoverDate >= date) {
      blockedReason =
        latest.handoverDate === date
          ? `A handover (${latest.handoverNo}) already exists for this date.`
          : `A later handover (${latest.handoverNo}) exists; back-dated entries are not allowed.`;
    }

    return {
      openingCash,
      openingEditable: !latest,
      previousHandoverNo: previous?.handoverNo ?? null,
      carriedCash,
      cashReceived: today.received,
      cashPaid: today.paid,
      todayCash: today.net,
      totalBefore: round2(openingCash + today.net),
      blockedReason,
    };
  }

  /** Cash in/out between two dates (inclusive). from = null means all history. */
  private async movement(companyKey: number, from: string | null, to: string) {
    const params: any[] = [companyKey];
    let fromSql = '';
    if (from) {
      fromSql = 'AND payment_date >= ?';
      params.push(from);
    }
    params.push(to);

    const [r] = await this.accountsDs.query(
      `SELECT
         COALESCE(SUM(CASE WHEN direction = 'IN'  THEN COALESCE(local_amount, amount) ELSE 0 END), 0) AS received,
         COALESCE(SUM(CASE WHEN direction = 'OUT' THEN COALESCE(local_amount, amount) ELSE 0 END), 0) AS paid
       FROM cash_transactions
       WHERE (company_key = ? OR company_key IS NULL)
         AND status <> 'CANCELLED'
         AND COALESCE(local_currency, 'BIF') = 'BIF'
         AND (payment_mode_id IS NULL OR payment_mode_id IN (
           SELECT id FROM payment_mode
           WHERE UPPER(category) = 'CASH' OR UPPER(code) = 'CASH' OR LOWER(TRIM(name)) = 'cash'))
         ${fromSql}
         AND payment_date < DATE_ADD(?, INTERVAL 1 DAY)`,
      params,
    );
    const received = Number(r?.received ?? 0);
    const paid = Number(r?.paid ?? 0);
    return { received, paid, net: round2(received - paid) };
  }

  private addDays(date: string, days: number): string {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }
}
