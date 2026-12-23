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
}