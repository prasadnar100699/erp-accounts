import type { FiscalPeriod } from '@/context/FiscalPeriodContext';

const getAuthHeaders = () => {
  const token =
    localStorage.getItem('jwt') ||
    localStorage.getItem('token') ||
    localStorage.getItem('access_token');

  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
};

const baseURL = '/api/v1/fiscal-periods';

export const fiscalPeriodAPI = {
  /**
   * GET /api/v1/fiscal-periods
   */
  listFiscalPeriods: async (): Promise<FiscalPeriod[]> => {
    console.log(
      '[FiscalPeriodAPI] Calling:',
      baseURL,
    );

    const response = await fetch(baseURL, {
      method: 'GET',
      headers: getAuthHeaders(),
    });

    console.log(
      '[FiscalPeriodAPI] List response:',
      response.status,
      response.url,
    );

    if (!response.ok) {
      const errorText = await response.text();

      console.error(
        '[FiscalPeriodAPI] List failed:',
        response.status,
        errorText,
      );

      throw new Error(
        `Failed to fetch fiscal periods: HTTP ${response.status}`,
      );
    }

    const data = await response.json();

    console.log(
      '[FiscalPeriodAPI] List data:',
      data,
    );

    if (Array.isArray(data)) {
      return data;
    }

    if (Array.isArray(data?.data)) {
      return data.data;
    }

    return [];
  },

  /**
   * GET /api/v1/fiscal-periods/current
   */
  getCurrentFiscalPeriod: async (): Promise<FiscalPeriod | null> => {
    const url = `${baseURL}/current`;

    console.log(
      '[FiscalPeriodAPI] Calling:',
      url,
    );

    const response = await fetch(url, {
      method: 'GET',
      headers: getAuthHeaders(),
    });

    console.log(
      '[FiscalPeriodAPI] Current response:',
      response.status,
      response.url,
    );

    if (!response.ok) {
      const errorText = await response.text();

      console.error(
        '[FiscalPeriodAPI] Current failed:',
        response.status,
        errorText,
      );

      throw new Error(
        `Failed to fetch current fiscal period: HTTP ${response.status}`,
      );
    }

    const data = await response.json();

    console.log(
      '[FiscalPeriodAPI] Current data:',
      data,
    );

    return data ?? null;
  },

  /**
   * POST /api/v1/fiscal-periods
   */
  createFiscalPeriod: async (
    companyKey: number,
    year: number,
    startDate: string,
    endDate: string,
    periodName?: string,
  ): Promise<FiscalPeriod> => {
    const response = await fetch(baseURL, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        company_key: companyKey,
        year,
        start_date: startDate,
        end_date: endDate,
        period_name:
          periodName || `FY ${year}`,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();

      throw new Error(
        errorText ||
          'Failed to create fiscal period',
      );
    }

    return response.json();
  },

  /**
   * POST /api/v1/fiscal-periods/current
   */
  switchFiscalPeriod: async (
    fiscalPeriodId: number,
  ): Promise<void> => {
    const url = `${baseURL}/current`;

    console.log(
      '[FiscalPeriodAPI] Switching:',
      fiscalPeriodId,
    );

    const response = await fetch(url, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        fiscal_period_id: fiscalPeriodId,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();

      throw new Error(
        errorText ||
          'Failed to switch fiscal period',
      );
    }
  },

  /**
   * POST /api/v1/fiscal-periods/:id/close
   */
  closeFiscalPeriod: async (
    fiscalPeriodId: number,
  ): Promise<void> => {
    const response = await fetch(
      `${baseURL}/${fiscalPeriodId}/close`,
      {
        method: 'POST',
        headers: getAuthHeaders(),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();

      throw new Error(
        errorText ||
          'Failed to close fiscal period',
      );
    }
  },

  /**
   * POST /api/v1/fiscal-periods/:id/reopen
   */
  reopenFiscalPeriod: async (
    fiscalPeriodId: number,
  ): Promise<void> => {
    const response = await fetch(
      `${baseURL}/${fiscalPeriodId}/reopen`,
      {
        method: 'POST',
        headers: getAuthHeaders(),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();

      throw new Error(
        errorText ||
          'Failed to reopen fiscal period',
      );
    }
  },
};