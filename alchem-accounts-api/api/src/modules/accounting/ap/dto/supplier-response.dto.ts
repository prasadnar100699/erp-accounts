// src/modules/accounting/ap/dto/supplier-response.dto.ts
export class SupplierResponse {
  id: string;
  name: string;
  contact: string;
  currency: string;
  outstanding: number;
  open_bills: number;
  last_activity: string | null;
  supplier_category: 'Domestic' | 'International';
}