import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UsePipes,
  ValidationPipe,
  HttpCode,
} from '@nestjs/common';
import { CompanyBankService } from '../services/company-bank.service';
import { CreateCompanyBankDto } from '../dto/create-company-bank.dto';
import { UpdateCompanyBankDto } from '../dto/update-company-bank.dto';
import { BankResponseDto } from '../dto/bank-response.dto';

@Controller('banks')
export class CompanyBankController {
  constructor(private readonly service: CompanyBankService) {}

  @Get()
  async list(@Query('company_key') companyKey?: string): Promise<BankResponseDto[]> {
    const key = companyKey != null ? Number(companyKey) : undefined;
    return this.service.list(key);
  }

  @Post('company')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @HttpCode(201)
  async create(@Body() body: CreateCompanyBankDto): Promise<any> {
    return this.service.create(body as any);
  }

  @Put('company/:id')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async update(@Param('id') id: string, @Body() body: UpdateCompanyBankDto) {
    return this.service.update(Number(id), body as any);
  }

  @Patch('company/:id/status')
  async toggleStatus(@Param('id') id: string, @Body() body: any) {
    return this.service.toggleStatus(Number(id), body as any);
  }

  @Delete('company/:id')
  @HttpCode(204)
  async remove(@Param('id') id: string) {
    await this.service.remove(Number(id));
    return;
  }

  @Post('company/:id/ledger/auto-create')
  @HttpCode(201)
  async autoCreateLedger(@Param('id') id: string) {
    return this.service.autoCreateLedger(Number(id));
  }
}
