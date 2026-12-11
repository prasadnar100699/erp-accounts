import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsInt, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';

export class CreateStiCashierGroupItemDto {
  @Type(() => Number) @IsInt() @Min(1) invoiceId: number;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) payableAmount: number;
}
export class CreateStiCashierGroupDto {
  @IsArray() @ArrayMinSize(2) @ValidateNested({ each: true }) @Type(() => CreateStiCashierGroupItemDto)
  items: CreateStiCashierGroupItemDto[];
  @IsOptional() @IsString() narration?: string;
}
export class UpdateStiCashierGroupItemDto {
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) payableAmount: number;
}
