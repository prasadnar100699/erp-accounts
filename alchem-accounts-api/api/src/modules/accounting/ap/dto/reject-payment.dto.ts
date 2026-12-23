import { IsString, Matches, MaxLength } from 'class-validator';

export class RejectPaymentDto {
  @IsString()
  @Matches(/\S/, { message: 'A rejection reason is required.' })
  @MaxLength(500)
  rejectionReason!: string;
}
