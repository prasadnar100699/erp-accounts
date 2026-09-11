import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PaymentModeService } from '../services/payment-mode.service';
import { PaymentModeResponseDto } from '../dto/payment-mode-response.dto';
import { CreatePaymentModeDto } from '../dto/create-payment-mode.dto';
import { UpdatePaymentModeDto } from '../dto/update-payment-mode.dto';

@ApiTags('Payment Modes')
@Controller('payment-modes')
export class PaymentModeController {
  constructor(private readonly paymentModeService: PaymentModeService) {}

  @Get()
  async listPaymentModes(): Promise<PaymentModeResponseDto[]> {
    return this.paymentModeService.listPaymentModes();
  }

  @Post()
  async createPaymentMode(
    @Body() dto: CreatePaymentModeDto,
  ): Promise<PaymentModeResponseDto> {
    return this.paymentModeService.createPaymentMode(dto);
  }

  @Patch(':id')
  async updatePaymentMode(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePaymentModeDto,
  ): Promise<PaymentModeResponseDto> {
    return this.paymentModeService.updatePaymentMode(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deactivatePaymentMode(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.paymentModeService.deactivatePaymentMode(id);
  }
}