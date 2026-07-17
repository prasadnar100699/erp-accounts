import { PartialType, OmitType } from '@nestjs/mapped-types';
import { CreateAccountingEventDto } from './create-accounting-event.dto';

// eventCode is immutable after creation (mirrors the disabled field in
// AccountingEvents.tsx's edit drawer). If you need code changes with
// cascade updates like the old FastAPI COA endpoint did, that belongs in
// a separate, explicit endpoint - not a silent side effect of PUT /events/:id.
export class UpdateAccountingEventDto extends PartialType(
  OmitType(CreateAccountingEventDto, ['eventCode'] as const),
) {}
