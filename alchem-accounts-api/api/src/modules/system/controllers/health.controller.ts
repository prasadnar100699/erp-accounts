import { Controller, Get } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';

@Controller('health')
export class HealthController {
  constructor(
    @InjectDataSource()
    private readonly accountsDb: DataSource,

    @InjectDataSource('users')
    private readonly usersDb: DataSource,

    @InjectDataSource('inventory')
    private readonly inventoryDb: DataSource,

    @InjectDataSource('sales')
    private readonly salesDb: DataSource,
  ) {}

  @Get()
  test() {
    return {
      message: 'Health module loaded',
    };
  }

  @Get('db')
  async dbStatus() {
    return {
      accounts: this.accountsDb.isInitialized,
      users: this.usersDb.isInitialized,
      inventory: this.inventoryDb.isInitialized,
      sales: this.salesDb.isInitialized,
    };
  }
}