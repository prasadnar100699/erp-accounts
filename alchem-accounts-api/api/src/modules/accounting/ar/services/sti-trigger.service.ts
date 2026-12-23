// src/modules/accounting/ar/services/sti-trigger.service.ts

import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError, AxiosResponse } from 'axios';
import { ConfigService } from '@nestjs/config';
import { writeStiLog } from './sti-file-logger.util';

export interface StiTriggerResult {
  success: boolean;
  statusCode: number;
  response: string;
}

export interface StiTriggerParams {
  salesInvId: number;
  paidAmount: number;
  paymentStatus: string;
  receiptId: number;
  companyKey?: string;
  customerId?: number;
  invoiceIds?: number[];
  authToken?: string;
}

@Injectable()
export class StiTriggerService {
  private readonly logger = new Logger(StiTriggerService.name);
  private readonly salesServiceBaseUrl: string;

  constructor(
    private readonly configService: ConfigService,
  ) {
    const rawUrl = this.configService.get<string>('SALES_SERVICE_URL');
    if (!rawUrl) {
      throw new Error('SALES_SERVICE_URL is not configured');
    }
    this.salesServiceBaseUrl = rawUrl.replace(/\/+$/, '');
  }

  async triggerPaymentSti(params: StiTriggerParams): Promise<StiTriggerResult> {
    const {
      salesInvId,
      paidAmount,
      receiptId,
      customerId,
      invoiceIds,
      authToken,
    } = params;

    const authorization = authToken;
    const requestUrl = `${this.salesServiceBaseUrl}/salesinvoice/sti/payment`;
    const startedAt = Date.now();
    const timestamp = new Date().toISOString();

    if (!authorization) {
      const executionTimeMs = Date.now() - startedAt;
      const message = 'Authorization token missing';

      this.logger.error(
        `[STI AUTH FAILED] salesInvId=${salesInvId} receiptId=${receiptId} message=${message}`,
      );

      writeStiLog({
        timestamp,
        receiptId,
        customerId,
        invoiceIds,
        requestUrl,
        payload: { salesInvId, paidAmount },
        headers: {
          Accept: '*/*',
        },
        responseCode: 401,
        responseBody: message,
        executionTimeMs,
        success: false,
        errorMessage: message,
      });

      return { success: false, statusCode: 401, response: message };
    }

    const requestHeaders = {
      Authorization: authorization,
      Accept: '*/*',
    };

    // Only the two query params the Java endpoint accepts
    const requestPayload = { salesInvId, paidAmount, companyKey: params.companyKey };

    this.logger.log(
      `[STI ENTRY] salesInvId=${salesInvId} paidAmount=${paidAmount} receiptId=${receiptId}`,
    );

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