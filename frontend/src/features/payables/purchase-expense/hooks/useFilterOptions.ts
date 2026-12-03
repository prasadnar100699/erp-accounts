import { useCallback, useEffect, useState } from 'react';
import { message } from 'antd';
import { getPurchaseExpenseFilterOptions } from '../api/purchaseExpenseApi';
import { getDmcFilterOptions } from '../api/dmcApi';
import type {
  DmcFilterOptions,
  PurchaseExpenseFilterOptions,
} from '../types/filters.types';

const EMPTY_PE: PurchaseExpenseFilterOptions = {
  accountTypes: [],
  transportModes: [],
  paymentMethods: [],
  currencies: [],
  supportingAccounts: [],
  banks: [],
};

const EMPTY_DMC: DmcFilterOptions = { paymentPurposes: [], banks: [] };

/** Dropdown values for both tabs, taken from the data that actually exists. */
export function useFilterOptions(companyKey: number | null) {
  const [peOptions, setPeOptions] = useState(EMPTY_PE);
  const [dmcOptions, setDmcOptions] = useState(EMPTY_DMC);

  const refresh = useCallback(async () => {
    if (companyKey === null) {
      setPeOptions(EMPTY_PE);
      setDmcOptions(EMPTY_DMC);
      return;
    }
    const [pe, dmc] = await Promise.allSettled([
      getPurchaseExpenseFilterOptions(companyKey),
      getDmcFilterOptions(companyKey),
    ]);
    setPeOptions(pe.status === 'fulfilled' ? pe.value : EMPTY_PE);
    setDmcOptions(dmc.status === 'fulfilled' ? dmc.value : EMPTY_DMC);
    if (pe.status === 'rejected' || dmc.status === 'rejected') {
      message.error('Failed to load filter options');
    }
  }, [companyKey]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { peOptions, dmcOptions, refresh };
}
