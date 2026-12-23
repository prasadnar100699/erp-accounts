import { IsEnum } from 'class-validator';

export enum ExportFormat {
  CSV = 'csv',
  EXCEL = 'excel',
  PDF = 'pdf',
  JSON = 'json',
}

export class ExportAuditDto {
  @IsEnum(ExportFormat)
  format: ExportFormat;
}
