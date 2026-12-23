import { IsNotEmpty, IsNumber, IsOptional, IsBoolean } from 'class-validator';

export class CreateBankMappingDto {
  @IsNotEmpty()
  @IsNumber()
  bankId: number;

  @IsNotEmpty()
  @IsNumber()
  ledgerAccountId: number;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
