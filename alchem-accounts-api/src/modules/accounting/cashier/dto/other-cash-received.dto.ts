import { IsDateString, IsIn, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
export class CreateOtherCashReceivedDto {
  @IsNumber() companyKey: number;
  @IsDateString() receiptDate: string;
  @IsString() @MaxLength(180) receivedFrom: string;
  @IsString() @MaxLength(100) category: string;
  @IsString() @MaxLength(250) purpose: string;
  @IsNumber() @Min(0.01) amount: number;
  @IsOptional() @IsString() currencyCode?: string;
  @IsOptional() @IsString() paymentMode?: string;
  @IsOptional() @IsString() accountReference?: string;
  @IsOptional() @IsString() bankName?: string;
  @IsOptional() @IsString() instrumentNo?: string;
  @IsOptional() @IsDateString() instrumentDate?: string;
  @IsOptional() @IsString() referenceDocumentNo?: string;
  @IsString() description: string;
  @IsOptional() @IsString() narration?: string;
  @IsOptional() @IsString() remarks?: string;
  @IsOptional() attachmentRefs?: string[];
}
export class ReviewOtherCashReceivedDto {
  @IsIn(['RETURNED','APPROVED']) status: 'RETURNED'|'APPROVED';
  @IsOptional() @IsString() accountsRemarks?: string;
  @IsOptional() @IsIn(['JOURNAL','RECEIPT','PAYMENT']) voucherType?: string;
  @IsOptional() @IsNumber() voucherId?: number;
}
