import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class GetDocumentsQueryDto {
  @ApiProperty({
    description: 'Transaction key to fetch documents for',
    example: 'TXN-2024-00123',
  })
  @IsString()
  @IsNotEmpty()
  transaction_key: string;
}