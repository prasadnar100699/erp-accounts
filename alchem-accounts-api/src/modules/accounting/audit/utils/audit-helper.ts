import { AuditEntity } from '../enums/audit-entity.enum';
import { AuditModule } from '../enums/audit-module.enum';
import { AuditStatus } from '../enums/audit-status.enum';

export class AuditHelper {
  private static readonly ENTITY_MODULE_MAP: Record<string, AuditModule> = {
    [AuditEntity.CHART_OF_ACCOUNT]: AuditModule.COA,

    [AuditEntity.JOURNAL_ENTRY]: AuditModule.GL,
    [AuditEntity.GENERAL_LEDGER]: AuditModule.GL,

    [AuditEntity.AR_RECEIPT]: AuditModule.AR,
    [AuditEntity.AR_INVOICE]: AuditModule.AR,
    [AuditEntity.AR_CUSTOMER]: AuditModule.AR,
    [AuditEntity.AR_ADJUSTMENT]: AuditModule.AR,

    [AuditEntity.AP_PAYMENT]: AuditModule.AP,
    [AuditEntity.AP_SUPPLIER]: AuditModule.AP,
    [AuditEntity.AP_INVOICE]: AuditModule.AP,

    [AuditEntity.AGENT_INVOICE]: AuditModule.EXPENSES,
    [AuditEntity.AGENT_PAYMENT]: AuditModule.EXPENSES,
    [AuditEntity.EXPENSE_CLAIM]: AuditModule.EXPENSES,
    [AuditEntity.EXPENSE_VOUCHER]: AuditModule.EXPENSES,

    [AuditEntity.FX_RATE]: AuditModule.FX,
    [AuditEntity.FX_REVALUATION]: AuditModule.FX,

    [AuditEntity.PAYMENT_VOUCHER]: AuditModule.GL,
    [AuditEntity.RECEIPT_VOUCHER]: AuditModule.GL,
    [AuditEntity.CONTRA_VOUCHER]: AuditModule.GL,
    [AuditEntity.JOURNAL_VOUCHER]: AuditModule.GL,

    [AuditEntity.FISCAL_PERIOD]: AuditModule.SETTINGS,
    [AuditEntity.PAYMENT_MODE]: AuditModule.SETTINGS,
    [AuditEntity.BANK_ACCOUNT]: AuditModule.BANK,
    [AuditEntity.CURRENCY]: AuditModule.SETTINGS,

    [AuditEntity.SYNC_LOG]: AuditModule.SYNC,

    [AuditEntity.USER]: AuditModule.AUTH,
    [AuditEntity.ROLE]: AuditModule.AUTH,
  };

  static getModule(entityType: string): AuditModule {
    return this.ENTITY_MODULE_MAP[entityType] ?? AuditModule.SYSTEM;
  }

  static getStatus(): AuditStatus {
    return AuditStatus.SUCCESS;
  }

  static extractReferenceNumber(
    oldValue?: Record<string, any> | null,
    newValue?: Record<string, any> | null,
  ): string | null {
    const source = newValue || oldValue;
    if (!source) return null;

    return (
      source.voucherNumber ??
      source.voucher_number ??
      source.invoiceNumber ??
      source.invoice_number ??
      source.receiptNumber ??
      source.receipt_number ??
      source.referenceNumber ??
      source.reference_number ??
      source.journalNumber ??
      source.journal_number ??
      null
    );
  }

  static buildTimeline(action: string) {
    return [{ action, status: AuditStatus.SUCCESS, timestamp: new Date() }];
  }
}
