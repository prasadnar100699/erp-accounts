// Fiscal Period API functions
import { FiscalPeriod, CompanyFiscalSettings } from '@/context/FiscalPeriodContext';

/**
 * IMPORTANT: These endpoints are for MANAGING fiscal periods (create, switch, close, etc.)
 * They use company_key because they operate on periods for a company.
 * 
 * For DATA QUERIES (receipts, ledger, etc.), use fiscal_period_id instead.
 * See: FISCAL_PERIOD_USAGE.ts for examples.
 */

const getAuthHeaders = () => {
  const token = localStorage.getItem('jwt') || localStorage.getItem('token') || localStorage.getItem('access_token');
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
};

const baseURL = '/api/v1/fiscal-period';

export const fiscalPeriodAPI = {
  /**
   * Get all fiscal periods for a company
   */
  listFiscalPeriods: async (companyKey: number): Promise<FiscalPeriod[]> => {
    try {
      const response = await fetch(`${baseURL}/list?company_key=${companyKey}`, {
        method: 'GET',
        headers: getAuthHeaders(),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch fiscal periods');
      }

      return await response.json();
    } catch (error) {
      console.error('Error fetching fiscal periods:', error);
      throw error;
    }
  },

  /**
   * Get current active fiscal period for company
   */
  getCurrentFiscalPeriod: async (companyKey: number): Promise<FiscalPeriod> => {
    try {
      const response = await fetch(`${baseURL}/current?company_key=${companyKey}`, {
        method: 'GET',
        headers: getAuthHeaders(),
      });

      if (!response.ok) {
        throw new Error('No fiscal period set for company');
      }

      return await response.json();
    } catch (error) {
      console.error('Error fetching current fiscal period:', error);
      throw error;
    }
  },

  /**
   * Get company fiscal settings
   */
  getCompanyFiscalSettings: async (companyKey: number): Promise<CompanyFiscalSettings> => {
    try {
      const response = await fetch(`${baseURL}/settings?company_key=${companyKey}`, {
        method: 'GET',
        headers: getAuthHeaders(),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch fiscal settings');
      }

      return await response.json();
    } catch (error) {
      console.error('Error fetching fiscal settings:', error);
      throw error;
    }
  },

  /**
   * Create a new fiscal period/year
   */
  createFiscalPeriod: async (
    companyKey: number,
    year: number,
    startDate: string,
    endDate: string,
    periodName?: string
  ): Promise<FiscalPeriod> => {
    try {
      const response = await fetch(`${baseURL}/create`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          company_key: companyKey,
          year,
          start_date: startDate,
          end_date: endDate,
          period_name: periodName || `FY ${year}`,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Failed to create fiscal period');
      }

      return await response.json();
    } catch (error) {
      console.error('Error creating fiscal period:', error);
      throw error;
    }
  },

  /**
   * Switch to a different fiscal period
   */
  switchFiscalPeriod: async (companyKey: number, fiscalPeriodId: number): Promise<void> => {
    try {
      const response = await fetch(`${baseURL}/switch`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          company_key: companyKey,
          fiscal_period_id: fiscalPeriodId,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Failed to switch fiscal period');
      }
    } catch (error) {
      console.error('Error switching fiscal period:', error);
      throw error;
    }
  },

  /**
   * Close/lock a fiscal period
   */
  closeFiscalPeriod: async (fiscalPeriodId: number): Promise<void> => {
    try {
      const response = await fetch(`${baseURL}/${fiscalPeriodId}/close`, {
        method: 'PUT',
        headers: getAuthHeaders(),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Failed to close fiscal period');
      }
    } catch (error) {
      console.error('Error closing fiscal period:', error);
      throw error;
    }
  },

  /**
   * Reopen a closed fiscal period
   */
  reopenFiscalPeriod: async (fiscalPeriodId: number): Promise<void> => {
    try {
      const response = await fetch(`${baseURL}/${fiscalPeriodId}/reopen`, {
        method: 'PUT',
        headers: getAuthHeaders(),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || 'Failed to reopen fiscal period');
      }
    } catch (error) {
      console.error('Error reopening fiscal period:', error);
      throw error;
    }
  },
};
