// src/modules/accounting/voucher/dto/post-voucher.dto.ts
import { IsOptional, IsInt, IsString } from 'class-validator';

/**
 * No required fields. The voucher_number is taken from the route param,
 * not the body — this DTO exists only for optional future context
 * (e.g. who is posting), which is not yet enforced or wired through
 * to authentication. No company_id/company_key field exists here by design.
 */
export class PostVoucherDto {
  @IsOptional()
  @IsInt()
  user_id?: number;

  @IsOptional()
  @IsString()
  user_name?: string;
}