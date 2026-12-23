// src/modules/accounting/coa/dto/coa-response.dto.ts
export class CoaResponseDto {
  id: number;
  code: string;
  name: string;
  description?: string;
  account_type: string;
  is_group: boolean;
  currency?: string;
  is_active: boolean;
  is_locked: boolean;
  parent_id: number | null;
  children?: CoaResponseDto[];
}