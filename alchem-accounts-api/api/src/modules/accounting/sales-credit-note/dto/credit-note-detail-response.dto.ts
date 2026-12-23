import { CreditNoteResponseDto } from './credit-note-response.dto';
import { CreditNoteLineDto } from './credit-note-line.dto';

export class CreditNoteDetailResponseDto extends CreditNoteResponseDto {
  lines: CreditNoteLineDto[];
}