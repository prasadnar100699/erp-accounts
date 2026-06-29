// src/modules/accounting/ar/services/sti-trigger.service.ts

import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError, AxiosResponse } from 'axios';

export interface StiTriggerResult {
  success: boolean;
  statusCode: number;
  response: string;
}

@Injectable()
export class StiTriggerService {
  private readonly logger = new Logger(StiTriggerService.name);

  // ⚠️ Still needs the real class-level @RequestMapping base path
  // from the Java controller — this is a placeholder.
  private readonly STI_BASE_URL =
    'http://alchem.tejgroup.in:8085/<confirm-actual-api-base>';

  async triggerPaymentSti(
    salesInvId: number,
    paidAmount: number,
    authToken: string,
  ): Promise<StiTriggerResult> {
    this.logger.log(`[STI ENTRY] salesInvId=${salesInvId} paidAmount=${paidAmount}`);

    try {
      const response: AxiosResponse = await axios.post(
        `${this.STI_BASE_URL}/sti/payment`,
        null,
        {
          params: { salesInvId, paidAmount },
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
          },
          timeout: 30000,
        },
      );

      this.logger.log(`[STI SUCCESS] salesInvId=${salesInvId} status=${response.status}`);

      return {
        success: true,
        statusCode: response.status,
        response: String(response.data),
      };
    } catch (err) {
      const error = err as AxiosError;
      const statusCode = error.response?.status ?? 0;
      const body = error.response?.data ?? error.message;

      this.logger.error(
        `[STI FAILED] salesInvId=${salesInvId} status=${statusCode} body=${JSON.stringify(body)}`,
      );

      return { success: false, statusCode, response: String(body) };
    }
  }
}