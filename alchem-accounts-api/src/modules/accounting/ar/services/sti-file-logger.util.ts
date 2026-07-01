// src/modules/accounting/ar/services/sti-file-logger.util.ts
import * as fs from 'fs';
import * as path from 'path';

export interface StiLogEntry {
  timestamp: string;
  receiptId: number;
  customerId?: number;
  invoiceIds?: number[];
  requestUrl: string;
  payload: any;
  headers: Record<string, any>;
  responseCode?: number;
  responseBody?: string;
  executionTimeMs: number;
  success: boolean;
  errorMessage?: string;
  stackTrace?: string;
}

const SECRET_HEADER_KEYS = ['authorization', 'x-api-key', 'apikey', 'cookie', 'set-cookie'];

/**
 * Appends a single human-readable STI request/response record to
 * logs/sti/YYYY-MM-DD.log. Creates the directory and file if missing.
 * Never throws — logging failures must not break accounting posting.
 */
export function writeStiLog(entry: StiLogEntry): void {
  try {
    const logsDir = path.join(process.cwd(), 'logs', 'sti');
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }

    const dateStr = entry.timestamp.split('T')[0]; // YYYY-MM-DD
    const filePath = path.join(logsDir, `${dateStr}.log`);

    const safeHeaders: Record<string, any> = {};
    for (const [key, value] of Object.entries(entry.headers || {})) {
      if (SECRET_HEADER_KEYS.includes(key.toLowerCase())) {
        safeHeaders[key] = '[REDACTED]';
      } else {
        safeHeaders[key] = value;
      }
    }

    const lines: string[] = [];
    lines.push('='.repeat(80));
    lines.push(`Timestamp:        ${entry.timestamp}`);
    lines.push(`Receipt ID:       ${entry.receiptId}`);
    lines.push(`Customer ID:      ${entry.customerId ?? 'N/A'}`);
    lines.push(`Invoice IDs:      ${entry.invoiceIds?.length ? entry.invoiceIds.join(', ') : 'N/A'}`);
    lines.push(`Request URL:      ${entry.requestUrl}`);
    lines.push(`Payload:          ${safeStringify(entry.payload)}`);
    lines.push(`Headers:          ${safeStringify(safeHeaders)}`);
    lines.push(`Response Code:    ${entry.responseCode ?? 'N/A'}`);
    lines.push(`Response Body:    ${entry.responseBody ?? 'N/A'}`);
    lines.push(`Execution Time:   ${entry.executionTimeMs}ms`);
    lines.push(`Status:           ${entry.success ? 'SUCCESS' : 'FAILURE'}`);
    if (!entry.success && entry.errorMessage) {
      lines.push(`Error Message:    ${entry.errorMessage}`);
    }
    if (entry.stackTrace) {
      lines.push('Stack Trace:');
      lines.push(entry.stackTrace);
    }
    lines.push('='.repeat(80));
    lines.push('');

    fs.appendFileSync(filePath, lines.join('\n') + '\n', { encoding: 'utf8' });
  } catch (err) {
    // Never let logging errors bubble up into the accounting transaction.
    // eslint-disable-next-line no-console
    console.error('[StiFileLogger] Failed to write STI log file:', err);
  }
}

function safeStringify(value: any): string {
  try {
    return JSON.stringify(value ?? null);
  } catch {
    return String(value);
  }
}