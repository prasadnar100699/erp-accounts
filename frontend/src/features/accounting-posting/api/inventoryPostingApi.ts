import axios from 'axios';

const BASE = '/api/v1/accounting/sync/inventory';

export type InventorySourceType = 'OPENING_STOCK' | 'STOCK_ADJUSTMENT' | 'SUPPLIER_MATERIAL_RETURN';
export interface InventoryPostingRow {
  sourceType: InventorySourceType;
  sourceId: number;
  sourceNumber: string;
  date: string;
  companyKey: string | number;
  amount: number;
  narration: string;
  postingStatus: 'PENDING' | 'POSTED' | 'FAILED' | 'BLOCKED';
  journalEntryId?: number | null;
  voucherNumber?: string | null;
  lastError?: string | null;
  error?: string;
}

export const fetchInventoryPostingQueue = (): Promise<InventoryPostingRow[]> =>
  axios.get(`${BASE}/queue`).then((r) => r.data);

export const postInventoryRecord = (sourceType: InventorySourceType, sourceId: number, postingDate: string) =>
  axios.post(`${BASE}/${sourceType}/${sourceId}`, null, { params: { postingDate } }).then((r) => r.data);

export const postPendingInventory = (sourceType?: InventorySourceType, limit = 100, postingDate?: string) =>
  axios.post(`${BASE}/post/pending`, null, { params: { ...(sourceType ? { sourceType } : {}), limit, postingDate } }).then((r) => r.data);

export const fetchInventoryPostingHistory = (params: any = {}) =>
  axios.get(`${BASE}/history`, { params }).then((r) => r.data);

export const fetchInventoryPostingPreview = (sourceType: InventorySourceType, sourceId: number) =>
  axios.get(`${BASE}/${sourceType}/${sourceId}/preview`).then((r) => r.data);
