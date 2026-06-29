import { ApiProperty } from '@nestjs/swagger';

export class BankMappingResponseDto {
  @ApiProperty()
  bank_id: number;

  @ApiProperty()
  bank_name: string;

  @ApiProperty({
    nullable: true,
  })
  swift_code?: string;

  @ApiProperty()
  ledger_account_id: number;

  @ApiProperty()
  ledger_code: string;

  @ApiProperty()
  ledger_name: string;

  @ApiProperty()
  currency: string;

  @ApiProperty()
  balance: number;
}