// src/modules/accounting/cashier/dto/customer-receipt.dto.ts  (NEW)
import { Type } from 'class-transformer';
import {
  ArrayUnique, IsArray, IsDateString, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional,
  IsPositive, IsString, MaxLength, ValidateNested,
} from 'class-validator';

export class CustomerReceiptAllocationDto {
  /** sales_head.sales_inv_id (same id the AR screens use) */
  @Type(() => Number) @IsInt() invoiceId: number;
  @Type(() => Number) @IsNumber() @IsPositive() amount: number;
}

export class CustomerReceiptDto {
  @Type(() => Number) @IsInt() clientId: number;

  @Type(() => Number) @IsInt()
  paymentModeId: number;

  @Type(() => Number) @IsNumber() @IsPositive()
  amount: number;

  @IsDateString() receiptDate: string;

  @IsString() @IsNotEmpty() @MaxLength(255)
  receivedFrom: string;

  @IsIn(['AGAINST_INVOICE', 'ON_ACCOUNT', 'ADVANCE'])
  paymentType: 'AGAINST_INVOICE' | 'ON_ACCOUNT' | 'ADVANCE';

  @IsOptional() @IsArray() @ArrayUnique((a: CustomerReceiptAllocationDto) => a.invoiceId)
  @ValidateNested({ each: true }) @Type(() => CustomerReceiptAllocationDto)
  allocations?: CustomerReceiptAllocationDto[];

  @IsOptional() @Type(() => Number) @IsInt() companyKey?: number;
  @IsOptional() @Type(() => Number) @IsInt() bankId?: number;
  @IsOptional() @Type(() => Number) @IsInt() ledgerAccountId?: number;
  @IsOptional() @IsString() @MaxLength(100) referenceNo?: string;
  @IsOptional() @IsString() @MaxLength(150) bankName?: string;
  @IsOptional() @IsString() @MaxLength(50) chequeNo?: string;
  @IsOptional() @IsDateString() chequeDate?: string;
  @IsOptional() @IsString() @MaxLength(500) narration?: string;
}