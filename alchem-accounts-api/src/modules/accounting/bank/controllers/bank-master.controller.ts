import { Controller, Get, Post, Body, UsePipes, ValidationPipe, HttpCode } from '@nestjs/common';
import { BankMasterService } from '../services/bank-master.service';

@Controller('banks/master')
export class BankMasterController {
  constructor(private readonly service: BankMasterService) {}

  @Get()
  async list() {
    return this.service.getActiveBanks();
  }

  @Post()
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @HttpCode(201)
  async create(@Body() body: any) {
    return this.service.create(body);
  }

  
}
