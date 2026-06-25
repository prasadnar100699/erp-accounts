// src/modules/accounting/posting/interfaces/sync-result.interface.ts
export interface SyncResult {
    success: boolean;

    referenceType: string;

    referenceId: number;

    journalId?: number;

    voucherNumber?: string;

    status:
        | 'POSTED'
        | 'SKIPPED'
        | 'FAILED';

    message?: string;

    error?: string;
}