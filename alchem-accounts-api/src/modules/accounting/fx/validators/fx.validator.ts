// src/modules/accounting/fx/validators/fx.validator.ts
import { Injectable, BadRequestException } from '@nestjs/common';

@Injectable()
export class FxValidator {
  assertPositiveRate(rate: number, currencyLabel?: string): void {
    if (rate == null || Number(rate) <= 0) {
      throw new BadRequestException(
        currencyLabel ? `Invalid exchange rate for ${currencyLabel}` : 'Invalid exchange rate',
      );
    }
  }

  assertValidModule(module: string): asserts module is 'AP' | 'AR' {
    if (module !== 'AP' && module !== 'AR') {
      throw new BadRequestException('Invalid module. Use AP or AR');
    }
  }

  assertValidRateType(rateType: string): asserts rateType is 'INVOICE' | 'PAYMENT' | 'REVALUATION' {
    if (!['INVOICE', 'PAYMENT', 'REVALUATION'].includes(rateType)) {
      throw new BadRequestException(`Invalid rate type: ${rateType}`);
    }
  }
}
