import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class CompanyService {
  constructor(
    @InjectDataSource('users') private readonly userDb: DataSource,
    private readonly configService: ConfigService,
  ) {}

  async getCompanyProfile() {
    const userDbName = this.configService.get<string>('USER_DB_NAME');

    const result = await this.userDb.query(
      `
      SELECT 
        company_key,
        company_name,
        contact_no,
        email,
        address_key,
        reg_no,
        financial_year_start_month,
        default_currency,
        company_logo,
        attach_profile,
        created_dt,
        updated_date,
        nif_no,
        is_grn_approval,
        is_pi_approval,
        is_po_approval,
        is_prn_approval,
        is_rfq_approval,
        is_rfq_rate_approval,
        is_spi_approval,
        is_os_approval,
        is_pp_approval,
        is_plc_approval,
        dn_approval,
        is_pwl_approval,
        si_approval,
        so_approval,
        sspi_approval,
        tender_approval,
        pwl_international_approval,
        sti_approval,
        sta_approval
      FROM ${userDbName}.company_master
      LIMIT 1
      `,
    );

    if (!result || result.length === 0) {
      throw new NotFoundException('Company profile not found');
    }

    return result[0];
  }
}