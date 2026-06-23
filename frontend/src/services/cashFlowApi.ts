// frontend/src/services/cashFlowApi.ts

import { CFData } from '@/features/reports/CashFlowStatement';

export interface CashFlowQueryParams {
  from_date: string;
  to_date: string;
  company_id: number;
}

const BASE_URL = '/api/v1';

export async function fetchCashFlow(params: CashFlowQueryParams): Promise<CFData> {
  const query = new URLSearchParams({
    from_date: params.from_date,
    to_date: params.to_date,
    company_id: String(params.company_id),
  });

  const response = await fetch(`${BASE_URL}/cash-flow/?${query.toString()}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Cash flow API error: ${response.status} ${response.statusText}`);
  }

  const json: CFData = await response.json();

  if (!json.success) {
    throw new Error('Cash flow API returned success: false');
  }

  return json;
}