// src/modules/accounting/cashier/services/cash-voucher-print.service.ts
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';

import { CashTransactionRepository } from '../repositories/cash-transaction.repository';
import { fetchUserNames } from '../../../../common/utils/user-key.util';

// ── Company letterhead (override via env if needed) ──────────────────────
const COMPANY = {
  address:
    process.env.COMPANY_ADDRESS ||
    '13, Rue de la Victoire - B.P. 2491 Bujumbura, Burundi - Tel: 22 22 26 32 / 22 24 98 84 - Mob: 75 991 785 - Fax: 22 22 29 55 - RC: ____ - NIF: 4000008291',
  activities: [
    'Produits pharmaceutiques à usage humain',
    'Produits pharmaceutiques à usage vétérinaire',
    'Équipements médicaux et diagnostiques',
    'Produits pour l\u2019agriculture',
    'Produits chimiques et produits de piscine',
  ],
  contacts: ['info@alchemburundi.com', 'www.alchemburundi.com'],
  logoPath:
    process.env.COMPANY_LOGO_PATH ||
    path.resolve(process.cwd(), 'storage', 'app-logo', 'alchem_logo_final.png'),
};


function amountToInternationalWords(amount: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const underThousand = (n: number): string => {
    const parts: string[] = [];
    if (n >= 100) { parts.push(`${ones[Math.floor(n / 100)]} Hundred`); n %= 100; }
    if (n >= 20) { parts.push(`${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`); n %= 10; }
    if (n > 0) parts.push(ones[n]);
    return parts.join(' ');
  };
  const whole = Math.floor(Math.abs(Math.round(amount * 100) / 100));
  if (whole === 0) return 'Zero Only';
  const scales = [
    { value: 1_000_000_000, label: 'Billion' },
    { value: 1_000_000, label: 'Million' },
    { value: 1_000, label: 'Thousand' },
    { value: 1, label: '' },
  ];
  let remaining = whole;
  const words: string[] = [];
  for (const scale of scales) {
    const count = Math.floor(remaining / scale.value);
    if (count) {
      words.push(`${underThousand(count)}${scale.label ? ` ${scale.label}` : ''}`);
      remaining %= scale.value;
    }
  }
  return `${words.join(' ')} Only`;
}

interface VoucherData {
  voucherNo: string;
  dateText: string;
  ledgerName: string;
  currency: string;
  amountText: string;
  amountWords: string;
  receiver: string;
  narration: string;
  preparedBy: string;
  createdBy: string;
  approvedBy: string;
}

interface VoucherContext {
  ledgerName: string;
  description: string;
  beneficiary: string;
  createdByKey: number | null;
  approvedByKey: number | null;
  approvedByName: string | null;
}

@Injectable()
export class CashVoucherPrintService {
  private readonly logger = new Logger(CashVoucherPrintService.name);
  private readonly inventoryDb =
    process.env.INVENTORY_DB_NAME?.trim() || 'alchem_inventory';

  constructor(
    private readonly cashTxRepo: CashTransactionRepository,
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
    @InjectDataSource('inventory') private readonly inventoryDs: DataSource,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  // ─────────────────────────────────────────────────────────────
  async generate(
    cashTransactionId: number,
    receiverOverride?: string,
  ): Promise<StreamableFile> {
    const row = await this.cashTxRepo.findById(cashTransactionId);
    if (!row) throw new NotFoundException('Cash transaction not found.');
    if (row.direction !== 'OUT') {
      throw new BadRequestException(
        'Cash Payment Voucher is only available for cash payments.',
      );
    }

    const ctx = await this.loadContext(row.source_type, Number(row.source_id));
    if (row.source_type === 'SI_EXPENSE') {
      const groups = await this.accountsDs.query(
        `SELECT group_no, client_name, expense_count FROM sti_payment_groups
         WHERE cash_transaction_id = ? LIMIT 1`,
        [row.id],
      );
      const group = groups?.[0];
      if (group) {
        ctx.ledgerName = `Client Commission – ${group.expense_count} STI merged`;
        ctx.beneficiary = group.client_name || ctx.beneficiary;
      }
    }

    // Resolve all user names in one lookup
    const keys = [row.paid_by, ctx.createdByKey, ctx.approvedByKey].filter(
      (k): k is number => k != null,
    );
    const names = await fetchUserNames(this.usersDs, keys);
    const nameOf = (k: number | null | undefined) =>
      k != null ? (names.get(Number(k)) ?? `User #${k}`) : '';

    const amount = Number(row.local_amount ?? row.amount ?? 0);
    const currency = String(
      row.local_currency || row.currency_code || 'BIF',
    ).toUpperCase();

    const data: VoucherData = {
      voucherNo: row.voucher_number || `CT-${row.id}`,
      dateText: this.fmtDateTime(row.payment_date),
      ledgerName: ctx.ledgerName,
      currency,
      amountText: amount.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      amountWords: amountToInternationalWords(amount),
      receiver: receiverOverride?.trim() || row.receiver_name?.trim() || ctx.beneficiary,
      narration: [row.narration?.trim(), ctx.description?.trim()]
        .filter((value, index, all) => !!value && all.indexOf(value) === index)
        .join(' — ') || `Being cash paid towards ${ctx.ledgerName}`,
      preparedBy: nameOf(row.paid_by),
      createdBy: nameOf(ctx.createdByKey),
      approvedBy:
        ctx.approvedByName ??
        (ctx.approvedByKey != null
          ? names.get(Number(ctx.approvedByKey)) ?? ''
          : ''),
    };

    const pdf = await this.render(data);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `inline; filename="Cash_Payment_Voucher_${data.voucherNo}.pdf"`,
    });
  }

  // ─────────────────────────────────────────────────────────────
  // Source-specific lookups (one DB per query)
  // ─────────────────────────────────────────────────────────────
  private async loadContext(
    sourceType: string,
    sourceId: number,
  ): Promise<VoucherContext> {
    const fallback: VoucherContext = {
      ledgerName: sourceType,
      description: '',
      beneficiary: '',
      createdByKey: null,
      approvedByKey: null,
      approvedByName: null,
    };
    const toKey = (v: any) =>
      v != null && Number.isSafeInteger(Number(v)) && Number(v) > 0
        ? Number(v)
        : null;

    try {
      if (sourceType === 'SI_EXPENSE') {
        const [r, approvalRows] = await Promise.all([
          this.accountsDs.query(
            `SELECT *
             FROM sti_expense_details WHERE expense_id = ? LIMIT 1`,
            [sourceId],
          ),
          this.salesDs.query(
            `SELECT approval_status, pending_by FROM sti_invoice WHERE sti_invoice = ? LIMIT 1`,
            [sourceId],
          ),
        ]);
        const x = r?.[0];
        const approval = approvalRows?.[0];
        const pendingBy = String(approval?.pending_by ?? '').trim();
        const isApproved =
          String(approval?.approval_status ?? '').trim().toUpperCase() === 'APPROVED';
        const pendingByKey = isApproved ? toKey(pendingBy) : null;
        return {
          ledgerName: `Client Commission${x?.expense_type ? ` – ${x.expense_type}` : ''}`,
          description: this.pickDescription(x, ['description', 'expense_description', 'expense_desc', 'expense_details', 'details', 'description_text', 'expense_narration', 'narration', 'remarks']),
          beneficiary: x?.contact_person_name || x?.client_name || '',
          // The approved invoice's pending_by value identifies its approver.
          createdByKey: null,
          approvedByKey: pendingByKey,
          approvedByName:
            isApproved && pendingBy && pendingByKey == null ? pendingBy : null,
        };
      }

      if (sourceType === 'PURCHASE_EXPENSE') {
        const inv = this.inventoryDb;
        const r = await this.inventoryDs.query(
          `
          SELECT
            pe.*,
            sa.name AS supplier,
            (
              SELECT GROUP_CONCAT(lp.parameter_details SEPARATOR ', ')
              FROM ${inv}.landing_price_param lp
              WHERE FIND_IN_SET(lp.landing_price_key, REPLACE(pe.parameter_keys, ' ', ''))
            ) AS parameter_names
          FROM ${inv}.purchase_expense pe
          LEFT JOIN ${inv}.supporting_accounts sa
            ON sa.supporting_accounts_key = pe.supporting_accounts_key
          WHERE pe.expense_id = ? LIMIT 1
          `,
          [sourceId],
        );
        const x = r?.[0];
        return {
          ledgerName: x?.parameter_names || x?.account_type || 'Purchase Expense',
          description: this.pickDescription(x, ['description', 'expense_description', 'expense_desc', 'expense_details', 'details', 'description_text', 'expense_narration', 'narration', 'remarks', 'purpose']),
          beneficiary: x?.supplier || '',
          createdByKey: toKey(x?.user_id),
          approvedByKey: null, // purchase_expense has no approver column
          approvedByName: null,
        };
      }

      if (sourceType === 'DMC') {
        const r = await this.inventoryDs.query(
          `SELECT * FROM ${this.inventoryDb}.dmc WHERE dmcid = ? LIMIT 1`,
          [sourceId],
        );
        const p = r?.[0]?.payment_purpose || '';
        return {
          ledgerName: p || 'DMC',
          description: this.pickDescription(r?.[0], ['description', 'expense_description', 'expense_desc', 'expense_details', 'details', 'description_text', 'expense_narration', 'narration', 'remarks', 'purpose', 'payment_purpose']),
          beneficiary: p,
          createdByKey: toKey(r?.[0]?.user_id),
          approvedByKey: null, // dmc has no approver column
          approvedByName: null, // dmc has no approver column
        };
      }

      if (sourceType === 'EMPLOYEE_ADVANCE' || sourceType === 'EMPLOYEE_CLAIM') {
        const hrms = process.env.HRMS_DB_NAME?.trim() || 'alchem_hrms';
        const userDb = process.env.USER_DB_NAME?.trim() || 'alchem_user_service';
        const isAdv = sourceType === 'EMPLOYEE_ADVANCE';
        const r = await this.inventoryDs.query(
          isAdv
            ? `SELECT r.advance_id AS ref_no, r.purpose,
                      CONCAT_WS(' ', u.first_name, NULLIF(u.middle_name, ''), u.last_name) AS employee_name
               FROM \`${hrms}\`.expense_advance_request r
               LEFT JOIN \`${userDb}\`.users u ON u.user_key = r.employee_id
               WHERE r.id = ? LIMIT 1`
            : `SELECT c.claim_no AS ref_no, c.purpose,
                      CONCAT_WS(' ', u.first_name, NULLIF(u.middle_name, ''), u.last_name) AS employee_name
               FROM \`${hrms}\`.expense_claim c
               LEFT JOIN \`${userDb}\`.users u ON u.user_key = c.employee_id
               WHERE c.id = ? LIMIT 1`,
          [sourceId],
        );
        const x = r?.[0];
        return {
          ledgerName: `${isAdv ? 'Employee Advance' : 'Expense Claim'}${x?.ref_no ? ` – ${x.ref_no}` : ''}`,
          description: this.pickDescription(x, ['description', 'expense_description', 'expense_desc', 'expense_details', 'details', 'description_text', 'expense_narration', 'purpose', 'remarks']),
          beneficiary: x?.employee_name || '',
          createdByKey: null,
          approvedByKey: null,
          approvedByName: null,
        };
      }

      // NEW: cash refund of a Direct Payment sales credit note.
      // source_id = sales_credit_note_refunds.id (Accounts DB).
      if (sourceType === 'SALES_CREDIT_NOTE') {
        const r = await this.accountsDs.query(
          `SELECT credit_note_no, client_name, sales_invoice_no
           FROM sales_credit_note_refunds WHERE id = ? LIMIT 1`,
          [sourceId],
        );
        const x = r?.[0];
        return {
          ledgerName: `Sales Credit Note Refund${x?.credit_note_no ? ` – ${x.credit_note_no}` : ''}`,
          description: this.pickDescription(x, ['description', 'reason', 'remarks', 'narration']),
          beneficiary: x?.client_name || '',
          createdByKey: null,
          approvedByKey: null,
          approvedByName: null,
        };
      }
    } catch (e) {
      this.logger.error(
        `Voucher context lookup failed (${sourceType}-${sourceId}): ${(e as Error).message}`,
      );
    }
    return fallback;
  }

  /**
   * Expense schemas differ between modules. Resolve a description from known
   * optional field names without referencing a column that may not exist.
   */
  private pickDescription(
    row: Record<string, any> | null | undefined,
    candidates: string[],
  ): string {
    if (!row) return '';
    for (const key of candidates) {
      const value = row[key];
      if (value != null && String(value).trim()) return String(value).trim();
    }
    return '';
  }

  private fmtDateTime(v: Date | string): string {
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) return String(v ?? '');
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Bujumbura',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(d).replace(',', '');
  }
  // ─────────────────────────────────────────────────────────────
  // PDF (A5 landscape - default page size)
  // ─────────────────────────────────────────────────────────────
  private render(d: VoucherData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',            // full sheet, portrait
        layout: 'portrait',
        margin: 0,
        info: { Title: `Cash_Receipt_Voucher_${d.voucherNo}` },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const L = 20;
      const R = 575;
      const W = R - L;
      const TOP = 32;
      const BOTTOM = 404;

      doc.lineWidth(0.8).strokeColor('#000').fillColor('#000');

      // Title + frame
      doc.font('Helvetica-Bold').fontSize(12).text('CASH PAYMENT VOUCHER', L, 14, {
        width: W,
        align: 'center',
      });
      doc.rect(L, TOP, W, BOTTOM - TOP).stroke();

      // ── Header: left-aligned logo ──
      if (fs.existsSync(COMPANY.logoPath)) {
        const boxW = 220;
        const boxH = 56;
        doc.image(COMPANY.logoPath, L + 8, TOP + 4, {
          fit: [boxW, boxH],
          valign: 'center',
        });
      } else {
        this.logger.warn(`Logo not found at ${COMPANY.logoPath}`);
      }

      // ── Header: activities (right, small) ──
      doc.font('Helvetica').fontSize(5.8);
      doc.text(COMPANY.activities.map((a) => `\u2022 ${a}`).join('\n'), 410, TOP + 6, {
        width: R - 410 - 4,
        lineGap: 1.5,
      });

      // ── Address strip ──
      doc.moveTo(L, 96).lineTo(R, 96).stroke();
      doc.font('Helvetica').fontSize(5.2).text(COMPANY.address, L + 4, 99, {
        width: W - 8,
        align: 'center',
        lineBreak: false,
      });
      doc.moveTo(L, 108).lineTo(R, 108).stroke();

      // ── Rows ──
      const VX = 176; // value column x
      let y = 108;

      const label = (fr: string, en: string, ry: number, rh: number) => {
        const top = ry + Math.max(3, (rh - 17) / 2);
        doc.font('Helvetica-Bold').fontSize(7).text(fr, L + 6, top, { width: 140, lineBreak: false });
        doc.font('Helvetica').fontSize(6.5).text(en, L + 6, top + 9, { width: 140, lineBreak: false });
      };
      const rowLine = (ry: number) => doc.moveTo(L, ry).lineTo(R, ry).stroke();

      // Row 1: Voucher No + Date
      let h = 24;
      label('BON DE DEPENSE No.', 'Voucher No.', y, h);
      doc.font('Helvetica-Bold').fontSize(10).text(d.voucherNo, VX, y + 7, {
        width: 195,
        height: 12,
        ellipsis: true,
      });
      doc.moveTo(375, y).lineTo(375, y + h).stroke();
      doc.font('Helvetica-Bold').fontSize(7).text('DATE', 381, y + 4, { lineBreak: false });
      doc.font('Helvetica').fontSize(6.5).text('Date', 381, y + 13, { lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(9).text(d.dateText, 415, y + 8, {
        width: R - 415 - 4,
        lineBreak: false,
      });
      y += h;
      rowLine(y);

      // Row 2: Ledger name
      h = 24;
      label('NATURE DE LA DEPENSE', 'Ledger Name', y, h);
      doc.font('Helvetica-Bold').fontSize(9.5).text(d.ledgerName, VX, y + 7, {
        width: R - VX - 6,
        height: 12,
        ellipsis: true,
      });
      y += h;
      rowLine(y);

      // Row 3: Amount
      h = 24;
      label('MONTANT', 'Amount', y, h);
      doc.font('Helvetica-Bold').fontSize(11).text(`${d.currency}  ${d.amountText}`, VX, y + 6, {
        width: R - VX - 6,
        lineBreak: false,
      });
      y += h;
      rowLine(y);

      // Row 4: In words (wraps)
      h = 30;
      label('NOUS DISONS', 'In Words', y, h);
      doc.font('Helvetica-Bold').fontSize(9).text(d.amountWords, VX, y + 5, {
        width: R - VX - 6,
        height: h - 6,
        ellipsis: true,
      });
      y += h;
      rowLine(y);

      // Row 5: To pay (receiver)
      h = 24;
      label('BENEFICIAIRE', "To Pay (Receiver's Name)", y, h);
      doc.font('Helvetica-Bold').fontSize(9.5).text(d.receiver, VX, y + 7, {
        width: R - VX - 6,
        height: 12,
        ellipsis: true,
      });
      y += h;
      rowLine(y);

      // Row 6: Narration (wraps)
      h = 48;
      label('MOTIF', 'Narration', y, h);
      doc.font('Helvetica').fontSize(9).text(d.narration, VX, y + 6, {
        width: R - VX - 6,
        height: h - 8,
        ellipsis: true,
        lineGap: 2,
      });
      y += h;
      rowLine(y);

      // ── Signature block ──
      const sigTop = y;
      const sigBottom = 372;
      doc.font('Helvetica-Bold').fontSize(7).text('POUR ACCORD:', L + 6, sigTop + 4, { lineBreak: false });

      const cols: Array<[string, string, string]> = [
        ['Prepared By', 'Préparé par', d.createdBy],
        ['Approved By', 'Approuvé par', d.approvedBy],
        ["Receiver's Signature", 'Signature du bénéficiaire', d.receiver],
        ['Cashier Signature', 'Signature du caissier', d.preparedBy],
      ];
      const colW = W / cols.length;
      cols.forEach(([en, fr, name], i) => {
        const x = L + i * colW;
        if (i > 0) doc.moveTo(x, sigTop).lineTo(x, sigBottom).stroke();
        doc.font('Helvetica-Bold').fontSize(7.5).text(en, x + 6, sigTop + 16, {
          width: colW - 12,
          lineBreak: false,
        });
        doc.font('Helvetica').fontSize(6).text(fr, x + 6, sigTop + 26, {
          width: colW - 12,
          lineBreak: false,
        });
        if (name) {
          doc.font('Helvetica-Oblique').fontSize(8).text(name, x + 6, sigBottom - 14, {
            width: colW - 12,
            lineBreak: false,
            ellipsis: true,
          });
        }
      });
      rowLine(sigBottom);

      // ── Footer ──
      doc.font('Helvetica').fontSize(6.5).text(
        COMPANY.contacts.join('   |   '),
        L + 8,
        sigBottom + 11,
        {
          width: W - 16,
          align: 'center',
        },
      );

      doc.end();
    });
  }
}