// frontend/src/services/cashFlowApi.ts

import { CFData } from '@/features/reports/CashFlowStatement';

export interface CashFlowQueryParams {
  fromDate?: string;
  toDate?: string;
  company_id?: number;
  activityType?: 'operating' | 'investing' | 'financing';
  search?: string;
  view?: 'detailed' | 'condensed';
  cashAccountId?: number;
}

const BASE_URL = '/api/v1';

export async function fetchCashFlow(
  params: CashFlowQueryParams = {},
): Promise<CFData> {
  const query = new URLSearchParams();

  if (params.fromDate) query.set('fromDate', params.fromDate);
  if (params.toDate) query.set('toDate', params.toDate);

  // Only if your API actually uses it
  if (params.company_id != null) {
    query.set('company_id', String(params.company_id));
  }

  if (params.activityType) query.set('activityType', params.activityType);
  if (params.search) query.set('search', params.search);
  if (params.view) query.set('view', params.view);
  if (params.cashAccountId != null) {
    query.set('cashAccountId', String(params.cashAccountId));
  }

  const qs = query.toString();
  // IMPORTANT: no trailing slash before the ?
  const url = `${BASE_URL}/cash-flow${qs ? `?${qs}` : ''}`;

  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(
      `Cash flow API error: ${response.status} ${response.statusText}`,
    );
  }

  const json: CFData = await response.json();

  if (!json.success) {
    throw new Error('Cash flow API returned success: false');
  }

  return json;
}