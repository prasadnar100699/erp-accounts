// src/modules/accounting/ar/dto/receipt-allocation.dto.ts
import { IsNotEmpty, IsNumber, IsArray, ValidateNested, IsEnum, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class AllocationItemDto {
  @IsOptional()
  @IsNumber()
  invoice_state_id?: number;

  @IsNotEmpty()
  @IsNumber()
  allocated_amount: number;
}

export class ReceiptAllocateDto {
  @IsNotEmpty()
  @IsEnum(['AGAINST_INVOICE', 'ON_ACCOUNT', 'ADVANCE'])
  allocation_type: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AllocationItemDto)
  allocations: AllocationItemDto[];
}