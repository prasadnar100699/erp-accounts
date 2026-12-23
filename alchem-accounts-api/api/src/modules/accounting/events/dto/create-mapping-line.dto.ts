import {
  IsInt,
  IsOptional,
  IsIn,
  IsString,
  IsBoolean,
  IsNotEmpty,
  IsNumberString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class CreateMappingLineDto {
  // Required unless this line is dynamic (resolved at posting time from
  // dynamicSource, e.g. 'supplier_ledger'). The old FastAPI endpoint required
  // account_id unconditionally, which is why the React form's "dynamic
  // source" dropdown never actually worked end-to-end.
  @ValidateIf((o) => !o.isDynamic)
  @IsInt()
  @IsNotEmpty({ message: 'accountId is required unless isDynamic is true' })
  accountId?: number;

  @IsIn(['DEBIT', 'CREDIT'])
  entryType: 'DEBIT' | 'CREDIT';

  @IsInt()
  sequence: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  sourceField?: string;

  @IsOptional()
  @IsBoolean()
  isDynamic?: boolean = false;

  @ValidateIf((o) => o.isDynamic)
  @IsString()
  @IsNotEmpty({ message: 'dynamicSource is required when isDynamic is true' })
  @MaxLength(50)
  dynamicSource?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  @IsOptional()
  @IsNumberString()
  fixedAmount?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  amountModifier?: string;
}
