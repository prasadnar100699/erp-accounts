import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class DocumentResponseDto {
  @ApiProperty()
  document_key: string | number;

  @ApiProperty()
  document_name: string;

  @ApiPropertyOptional()
  file_path?: string | null;

  @ApiProperty()
  category_desc: string;

  @ApiProperty()
  doc_desc: string;

  @ApiPropertyOptional({ nullable: true })
  download_url: string | null;

  @ApiPropertyOptional({ nullable: true })
  mime_type?: string | null;

  @ApiPropertyOptional({ nullable: true })
  file_size?: number | null;

  @ApiPropertyOptional({ nullable: true })
  created_at?: Date | string | null;

  @ApiPropertyOptional({ nullable: true })
  transaction_key?: string | null;
}
