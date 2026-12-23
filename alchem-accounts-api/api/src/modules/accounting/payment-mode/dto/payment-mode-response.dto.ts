import { ApiProperty } from '@nestjs/swagger';

class LedgerAccountDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  code: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  full_name: string;
}

export class PaymentModeResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty({ required: false, nullable: true })
  code?: string;

  @ApiProperty({ enum: ['CASH', 'BANK', 'CHEQUE', 'WALLET'] })
  category: 'CASH' | 'BANK' | 'CHEQUE' | 'WALLET';

  @ApiProperty({ nullable: true })
  description?: string;

  @ApiProperty({ nullable: true })
  ledger_account_id?: number;

  @ApiProperty({ nullable: true, type: LedgerAccountDto })
  ledger_account?: LedgerAccountDto | null;

  @ApiProperty()
  is_active: boolean;

  @ApiProperty()
  show_in_cashier: boolean;
}
