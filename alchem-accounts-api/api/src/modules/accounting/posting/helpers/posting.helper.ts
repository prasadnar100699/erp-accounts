export class PostingHelper {
  static toNumber(value: any): number {
    if (value === null || value === undefined) {
      return 0;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  /**
   * Posting Centre whole-unit rounding: fractions >= .50 round up and
   * fractions < .50 round down. Use absolute-value rounding so negative
   * adjustment values are symmetric around zero.
   */
  static round(value: number): number {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return 0;
    const rounded = Math.floor(Math.abs(amount) + 0.5);
    return amount < 0 ? -rounded : rounded;
  }

  static isPositive(value: number): boolean {
    return this.toNumber(value) > 0;
  }
}
