import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' || value === null || value === undefined ? undefined : value;

export class UploadDocumentDto {
  @ApiProperty({ example: 'SUPPLIER', description: 'Existing document_category.doc_category value' })
  @IsString()
  @IsNotEmpty()
  documentCategory: string;

  @ApiPropertyOptional({ example: 1, description: 'Existing document_type.doc_type_key' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  docTypeKey?: number;

  @ApiPropertyOptional({ example: 1250 })
  @IsOptional()
  @Transform(emptyToUndefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  transactionKey?: number;

  @ApiPropertyOptional({ example: 45 })
  @IsOptional()
  @Transform(emptyToUndefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  beneficiaryKey?: number;

  @ApiPropertyOptional({ example: 'supplier-row-1' })
  @IsOptional()
  @IsString()
  rowId?: string;
}
