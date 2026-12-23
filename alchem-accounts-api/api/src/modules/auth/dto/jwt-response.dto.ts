// src/modules/auth/dto/jwt-response.dto.ts
export class JwtResponseDto {
  accessToken: string;
  tokenType: string;
  id: number;
  username: string;
  email: string;
  roles: string[];
  expiresIn?: number;

  company?: {
    company_key: string;
    company_name: string;
    default_currency?: string;
  } | null;

  fiscal?: {
    fiscal_period_id?: number;
    fiscal_year?: string;
  } | null;

  fullName?: string | null;
  department?: {
    department_key: number;
    department_name: string;
  } | null;
}