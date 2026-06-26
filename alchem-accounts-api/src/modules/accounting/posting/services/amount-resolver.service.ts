// src/modules/accounting/posting/services/amount-resolver.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { AccountingEventMappingLine } from '../../entities/accounting-event-mapping-line.entity';
import { PostingContext } from '../interfaces/posting-context.interface';
import { PostingHelper } from '../helpers/posting.helper';

@Injectable()
export class AmountResolverService {
  private readonly logger = new Logger(AmountResolverService.name);

  /**
   * Main entry point of the service. Coordinates the evaluation of the accounting 
   * mapping line configurations to compute the final safe, rounded numerical value.
   *
   * @param mappingLine Configured rules for this specific booking row.
   * @param context Payload structure representing the transaction document.
   * @returns Calculated and normalized monetary amount.
   */
  public async resolveAmount(
    mappingLine: AccountingEventMappingLine,
    context: PostingContext,
  ): Promise<number> {
    let baseAmount = 0;

    // 1. Process Static Matrix Configuration (Fixed Amount Overrides)
    if (mappingLine.fixedAmount !== null && mappingLine.fixedAmount !== undefined) {
      baseAmount = this.resolveFixedAmount(mappingLine);
    }
    // 2. Prefer explicit source field extraction when provided.
    else if (mappingLine.sourceField) {
      baseAmount = this.resolveFromSourceField(mappingLine, context);
    }
    // 3. Fall back to dynamic source extraction when amount resolution is tied to a runtime field.
    else if (mappingLine.isDynamic && mappingLine.dynamicSource) {
      baseAmount = this.resolveDynamicAmount(mappingLine, context);
    }

    // 4. Apply Mathematical/Directional Modifiers if explicitly defined
    if (mappingLine.amountModifier) {
      baseAmount = this.applyModifier(baseAmount, mappingLine.amountModifier, context);
    }

    // 5. Apply Strict Financial Precision Sanitization
    return this.normalizeAmount(baseAmount);
  }

  /**
   * Extracts quantitative values matching explicit property fields declared in the context payload.
   * Handles string-indexed structural lookups gracefully safely falling back to zero.
   */
  public resolveFromSourceField(
    mappingLine: AccountingEventMappingLine,
    context: PostingContext,
  ): number {
    const fieldName = mappingLine.sourceField;
    if (!fieldName || !context) {
      return 0;
    }

    const value = context[fieldName];
    return this.normalizeAmount(value);
  }

  /**
   * Resolves hardcoded default adjustments directly configured within the transaction blueprint matrix.
   * Standardizes database fractional strings into standard runtime floats safely.
   */
  public resolveFixedAmount(mappingLine: AccountingEventMappingLine): number {
    if (mappingLine.fixedAmount === null || mappingLine.fixedAmount === undefined) {
      return 0;
    }
    return this.normalizeAmount(mappingLine.fixedAmount);
  }

  /**
   * Evaluates advanced runtime data extraction logic using dynamic source definitions.
   * Isolates metadata variable evaluation cleanly from relational ledger updates.
   */
  public resolveDynamicAmount(
    mappingLine: AccountingEventMappingLine,
    context: PostingContext,
  ): number {
    const dynamicKey = mappingLine.dynamicSource;
    if (!dynamicKey || !context) {
      return 0;
    }

    const value = context[dynamicKey];
    return this.normalizeAmount(value);
  }

  /**
   * Applies arithmetic variations and directional signs transformations on extracted primitives.
   * Supported Operations:
   * - NEGATIVE: Flips the value to explicitly indicate balance reduction elements.
   * - ABS: Absolute numeric representation preventing unintended reversal signage.
   * - PERCENTAGE: Interprets target values as standard factor multipliers against baseline context amounts.
   * - ROUND: Mathematically rounds raw precision metrics upfront.
   */
  public applyModifier(baseAmount: number, modifier: string, context: PostingContext): number {
    if (!modifier) {
      return baseAmount;
    }

    const standardModifier = modifier.toUpperCase().trim();

    switch (standardModifier) {
      case 'NEGATIVE':
        return baseAmount * -1;

      case 'ABS':
        return Math.abs(baseAmount);

      case 'ROUND':
        return PostingHelper.round(baseAmount);

      case 'PERCENTAGE':
        // Safe evaluation against the base 'amount' field inside context to parse tax/discount expressions.
        const parentAmount = context ? PostingHelper.toNumber(context.amount) : 0;
        if (parentAmount === 0) {
          return 0;
        }
        return (baseAmount / 100) * parentAmount;

      default:
        this.logger.warn(`Unrecognized amount modifier configuration: '${modifier}'. Baseline scalar returned.`);
        return baseAmount;
    }
  }

  /**
   * Structural Guardrail enforcing extreme decimal precision safety across runtime instances.
   * Strips out structural impurities like NaN, infinite bounds, undefined inputs, or invalid types.
   */
  public normalizeAmount(value: any): number {
    const parsed = PostingHelper.toNumber(value);
    
    if (Number.isNaN(parsed) || !Number.isFinite(parsed)) {
      return 0;
    }

    return PostingHelper.round(parsed);
  }
}