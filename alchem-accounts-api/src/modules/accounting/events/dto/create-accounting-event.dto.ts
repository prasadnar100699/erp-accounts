import { IsString, IsNotEmpty, IsOptional, IsBoolean, MaxLength } from 'class-validator';

export class CreateAccountingEventDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  eventCode: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  eventName: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;
}
