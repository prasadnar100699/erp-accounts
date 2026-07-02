import { PartialType } from '@nestjs/swagger';
import { CreateCompanyBankDto } from './create-company-bank.dto';

export class UpdateCompanyBankDto extends PartialType(CreateCompanyBankDto) {}
