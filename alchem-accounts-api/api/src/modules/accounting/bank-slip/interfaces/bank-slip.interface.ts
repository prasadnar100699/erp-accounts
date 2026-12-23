// interfaces/bank-slip.interface.ts
import { PdfDoc } from './pdf-doc.type';
import { SlipData } from './slip-data.interface';

export interface IBankSlip {
  readonly bankCode: string;
  readonly templateNo: number;
  getEmptyData(): SlipData;
  getDefaultData(): SlipData;
  draw(doc: PdfDoc, data: SlipData): void;
}