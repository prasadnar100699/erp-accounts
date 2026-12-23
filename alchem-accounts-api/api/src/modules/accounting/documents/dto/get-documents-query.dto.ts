import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumberString, IsOptional, IsString } from 'class-validator';

export class GetDocumentsQueryDto {
  @ApiPropertyOptional({ description: 'Commercial invoice no. or proforma invoice no. (string match only)' })
  @IsOptional() @IsString()
  transaction_key?: string;

  @ApiPropertyOptional({ description: 'payment_waiting_list.payment_waiting_id', example: '122' })
  @IsOptional() @IsNumberString()
  payment_waiting_id?: string;

  @ApiPropertyOptional({ description: 'ap_payments.id', example: '8' })
  @IsOptional() @IsNumberString()
  payment_id?: string;

  @ApiPropertyOptional({ description: 'Appended by frontend API client' })
  @IsOptional() @IsString()
  fiscal_period_id?: string;
}