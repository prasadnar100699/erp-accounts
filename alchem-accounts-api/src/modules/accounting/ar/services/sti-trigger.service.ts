// src/modules/accounting/ar/services/sti-trigger.service.ts

import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError, AxiosResponse } from 'axios';
import { writeStiLog } from './sti-file-logger.util';

export interface StiTriggerResult {
  success: boolean;
  statusCode: number;
  response: string;
}

export interface StiTriggerParams {
  salesInvId: number;
  paidAmount: number;
  authToken: string;
  receiptId: number;
  customerId?: number;
  invoiceIds?: number[];
}

@Injectable()
export class StiTriggerService {
  private readonly logger = new Logger(StiTriggerService.name);

  // ⚠️ Still needs the real class-level @RequestMapping base path
  // from the Java controller — this is a placeholder.
  private readonly STI_BASE_URL =
    'http://alchem.tejgroup.in:8085/<confirm-actual-api-base>';

  /**
   * Triggers the external STI payment notification.
   *
   * This method must NEVER throw. STI is a best-effort side integration —
   * a failure here must not roll back or abort accounting posting. On
   * failure, the caller should persist status = FAILED so it can be
   * retried manually later; this method only reports success/failure.
   */
  async triggerPaymentSti(params: StiTriggerParams): Promise<StiTriggerResult> {
    const { salesInvId, paidAmount, authToken, receiptId, customerId, invoiceIds } = params;
    const requestUrl = `${this.STI_BASE_URL}/sti/payment`;
    const startedAt = Date.now();
    const timestamp = new Date().toISOString();

    const requestHeaders = {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    };
    const requestPayload = { salesInvId, paidAmount };

    this.logger.log(`[STI ENTRY] salesInvId=${salesInvId} paidAmount=${paidAmount} receiptId=${receiptId}`);

    try {
      const response: AxiosResponse = await axios.post(requestUrl, null, {
        params: requestPayload,
        headers: requestHeaders,
        timeout: 30000,
      });

      const executionTimeMs = Date.now() - startedAt;

      this.logger.log(`[STI SUCCESS] salesInvId=${salesInvId} status=${response.status}`);

      writeStiLog({
        timestamp,
        receiptId,
        customerId,
        invoiceIds,
        requestUrl,
        payload: requestPayload,
        headers: requestHeaders,
        responseCode: response.status,
        responseBody: safeToString(response.data),
        executionTimeMs,
        success: true,
      });

      return {
        success: true,
        statusCode: response.status,
        response: safeToString(response.data),
      };
    } catch (err) {
      const executionTimeMs = Date.now() - startedAt;
      const error = err as AxiosError;
      const statusCode = error.response?.status ?? 0;
      const body = error.response?.data ?? error.message;

      this.logger.error(
        `[STI FAILED] salesInvId=${salesInvId} status=${statusCode} body=${JSON.stringify(body)}`,
      );

      writeStiLog({
        timestamp,
        receiptId,
        customerId,
        invoiceIds,
        requestUrl,
        payload: requestPayload,
        headers: requestHeaders,
        responseCode: statusCode,
        responseBody: safeToString(body),
        executionTimeMs,
        success: false,
        errorMessage: error.message,
        stackTrace: error.stack,
      });

      // Do NOT throw — accounting posting must survive STI failure.
      return { success: false, statusCode, response: safeToString(body) };
    }
  }
}

function safeToString(value: any): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}