import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';

export class PartyLedgerQueryDto {
  @Transform(({ value }) => String(value ?? '').trim())
  @IsString()
  @MaxLength(50)
  company_key: string;

  @Transform(({ value }) => value ? String(value).trim().toUpperCase() : value)
  @IsOptional()
  @IsIn(['CUSTOMER', 'SUPPLIER'])
  party_type?: 'CUSTOMER' | 'SUPPLIER';
}
