import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { PaymentModeService } from '../services/payment-mode.service';
import { PaymentModeResponseDto } from '../dto/payment-mode-response.dto';

@ApiTags('Payment Modes')
@Controller('payment-modes')
export class PaymentModeController {
  constructor(
    private readonly paymentModeService: PaymentModeService,
  ) {}

  @Get()
  async listPaymentModes(): Promise<PaymentModeResponseDto[]> {
    return this.paymentModeService.listPaymentModes();
  }
}