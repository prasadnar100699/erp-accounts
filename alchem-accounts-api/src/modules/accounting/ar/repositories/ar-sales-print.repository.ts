import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

const safeDb = (name: string, fallback: string) =>
  /^[A-Za-z0-9_]+$/.test(name || '') ? name : fallback;

@Injectable()
export class ARSalesPrintRepository {
  private readonly userDb: string;
  private readonly invDb: string;

  constructor(
    @InjectDataSource('sales') private readonly salesDs: DataSource,
    config: ConfigService,
  ) {
    this.userDb = safeDb(config.get<string>('USER_DB_NAME') ?? '', 'alchem_user_service');
    this.invDb = safeDb(config.get<string>('INVENTORY_DB_NAME') ?? '', 'alchem_user_inventory');
  }

  async getHeader(salesInvId: number) {
    const u = this.userDb;
    const rows = await this.salesDs.query(
      `SELECT
        sh.sales_inv_no AS salInvNo, sh.entry_date AS salInvDate,
        sh.ref_client_po_number AS refClientPoNumber, sh.pv_or_do_number AS DnNumber,
        sh.final_amount AS payableAmount, sh.note AS note, sh.declaration AS declaration,
        sh.billing_address AS billingAddress, sh.shipping_address AS shippingAddress,
        so.sales_order_no AS soNumber, so.client_po_number AS piNumber,
        sh.other_cust_info AS otherCustInfo,
        cm.company_name AS companyName, cm.company_logo AS companyLogo,
        a.address AS companyAddress, city.city_name AS companyCity,
        state.state_name AS companyState, country.country_name AS companyCountry,
        a.postal_code AS companyPostalCode, cm.email AS companyEmail, cm.nif_no AS companyNif,
        cm.contact_no AS companyContactNo, cm.assujetti_tva AS companyAssujettiTva,
        cm.trade_number AS tradeNumber, cm.fiscal_center AS fiscalCenter,
        cm.activity_sector AS activitySector, cm.legal_form AS legalForm,
        c.client_name AS clientName, c.nif_no AS nifNo, c.client_address AS clientAddress,
        cityClient.city_name AS clientCity, stateClient.state_name AS clientState,
        c.pin_code AS clientPostalCode, c.assujetti_tva AS clientAssujettiTva,
        m.country_name AS countryName,
        CONCAT(u.first_name,' ',u.last_name) AS createdBy,
        CONCAT(cm.nif_no,'/wsl400000029100321/',
               DATE_FORMAT(sh.entry_date,'%Y%m%d%H%i%s'),'/',
               REPLACE(sh.sales_inv_no,'_','/')) AS obrSignature
       FROM sales_head sh
       LEFT JOIN ${u}.company_master cm ON cm.company_key = sh.company_key
       LEFT JOIN ${u}.address a ON a.address_key = cm.address_key
       LEFT JOIN ${u}.city_master city ON city.city_key = a.city_key
       LEFT JOIN ${u}.state_master state ON state.state_key = a.state_key
       LEFT JOIN ${u}.country_master country ON country.country_key = a.country_key
       LEFT JOIN client_master c ON c.client_id = sh.client_id
       LEFT JOIN ${u}.country_master m ON m.country_key = c.country_id
       LEFT JOIN ${u}.city_master cityClient ON cityClient.city_key = c.city_id
       LEFT JOIN ${u}.state_master stateClient ON stateClient.state_key = c.state_id
       LEFT JOIN ${u}.users u ON u.user_key = sh.user_id
       LEFT JOIN delivery_order d ON FIND_IN_SET(d.do_no, sh.pv_or_do_number)
       LEFT JOIN sales_order so ON so.sales_order_id = d.sales_order_id
       WHERE sh.sales_inv_id = ?
       LIMIT 1`,
      [salesInvId],
    );
    return rows?.[0] ?? null;
  }

  async getProducts(salesInvId: number) {
    const i = this.invDb;
    return this.salesDs.query(
      `SELECT pm.product_code, pm.product_name, spd.product_price_category, spd.batch_name,
        (SELECT MAX(isk.expiry_date) FROM ${i}.inventory_stock isk
          WHERE isk.product_key = spd.product_id AND isk.batch_name = spd.batch_name) AS expiry_date,
        COALESCE(tm.tax_percentage,0) AS tax_percentage,
        COALESCE(spd.product_qty,0)   AS product_qty,
        COALESCE(spd.discount,0)      AS discount,
        COALESCE(spd.product_rate,0)  AS product_rate
       FROM sales_product_details spd
       LEFT JOIN ${i}.product_master pm ON pm.product_key = spd.product_id
       LEFT JOIN ${i}.tax_master tm ON tm.tax_master_key = pm.output_tax_master_key
       WHERE spd.sales_inv_details = ?`,
      [salesInvId],
    );
  }

  async getTerms(salesInvId: number): Promise<Array<{ description: string }>> {
    const i = this.invDb;
    return this.salesDs.query(
      `SELECT tc.description
       FROM sales_terms_condition stc
       LEFT JOIN ${i}.terms_condition tc ON tc.terms_cnd_key = stc.terms_condition_key
       WHERE stc.sales_inv_details = ?`,
      [salesInvId],
    );
  }
}