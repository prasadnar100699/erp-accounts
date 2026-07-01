// src/modules/accounting/ap/services/ap.service.ts

import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
// 1. Import your working CurrenciesService
import { CurrenciesService } from '../../currency/services/currencies.service'; 
import { Supplier } from '../../integration/entities/supplier.entity'; 


export interface SupplierResponse {
  id: string;
  name: string;
  contact: string;
  currency: string;
  outstanding: number;
  open_bills: number;
  last_activity: string | null;
  supplier_category: 'Domestic' | 'International';
}


@Injectable()
export class ApService {
  constructor(
    @InjectDataSource()
    private readonly defaultDataSource: DataSource,
    @InjectDataSource('inventory')
    private readonly purchaseDataSource: DataSource,
    // 2. Inject it into the constructor
    private readonly currenciesService: CurrenciesService, 
  ) {}

  async getSuppliers(): Promise<SupplierResponse[]> {
    // 3. Leverage your working connection!
    const currencyMap: Record<string, string> = {};
    const currencies = await this.currenciesService.getCurrencies();
    
    for (const curr of currencies) {
      // Your CurrenciesService maps it as currency_key and currency_code
      currencyMap[String(curr.currency_key)] = curr.currency_code;
    }

    // 4. Proceed safely with your Supplier Summary Query
    const summaryQuery = `
      SELECT
        supplier_key,
        COUNT(*) AS open_bills,
        COALESCE(SUM(amount_need_to_pay), 0) AS outstanding
      FROM payment_waiting_list
      WHERE
        supplier_key IS NOT NULL
        AND (deleted = b'0' OR deleted IS NULL)
        AND status = 'APPROVED'
      GROUP BY supplier_key
      HAVING SUM(amount_need_to_pay) > 0 OR COUNT(*) > 0
    `;

    const summaryResult = await this.purchaseDataSource.manager.query(summaryQuery);

    // 3. Convert Summary Map & Collect Supplier Keys
    const supplierSummaryMap = new Map<number, { open_bills: number; outstanding: number }>();
    const activeSupplierKeys: number[] = [];

    for (const row of summaryResult) {
      if (row.supplier_key === null || row.supplier_key === undefined) continue;
      
      const supplierKey = Number(row.supplier_key);
      activeSupplierKeys.push(supplierKey);

      supplierSummaryMap.set(supplierKey, {
        open_bills: Number(row.open_bills || 0),
        outstanding: Number(row.outstanding || 0),
      });
    }

    if (activeSupplierKeys.length === 0) {
      return []; 
    }

    // 4. Fetch Only Relevant Suppliers via TypeORM Repository
    const suppliers = await this.purchaseDataSource.getRepository(Supplier).find({
      where: {
        is_delete: 0,
        active_status: 1,
        supplier_key: In(activeSupplierKeys),
      },
    });

    // 5. Build & Map response models
    return suppliers.map((supplier) => {
      const supplierKey = supplier.supplier_key;
      const summary = supplierSummaryMap.get(supplierKey) || { outstanding: 0, open_bills: 0 };
      const currencyDisplay = currencyMap[String(supplier.supplier_currency)] || 'N/A';

      const rawCategory = supplier.supplier_category || 'Domestic';
      const displayCategory = ['international', 'foreign', 'import'].includes(rawCategory.toLowerCase())
        ? 'International'
        : 'Domestic';

      return {
        id: String(supplierKey),
        name: supplier.supplier_name,
        contact: supplier.supplier_address || 'N/A',
        currency: currencyDisplay,
        outstanding: summary.outstanding,
        open_bills: summary.open_bills,
        last_activity: (supplier as any).updated_dt ? new Date((supplier as any).updated_dt).toISOString() : null,
        supplier_category: displayCategory as 'Domestic' | 'International',
      };
    });
  }
}