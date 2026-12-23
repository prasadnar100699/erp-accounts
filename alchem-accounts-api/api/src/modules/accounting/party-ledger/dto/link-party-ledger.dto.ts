import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';

export class LinkPartyLedgerDto {
  @Transform(({ value }) => String(value ?? '').trim())
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  company_key: string;

  @Transform(({ value }) => String(value ?? '').trim().toUpperCase())
  @IsString()
  @IsIn(['CUSTOMER', 'SUPPLIER'])
  party_type: 'CUSTOMER' | 'SUPPLIER';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  party_id: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  coa_account_id: number;
}
