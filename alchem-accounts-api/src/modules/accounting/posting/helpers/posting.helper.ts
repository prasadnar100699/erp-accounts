export class PostingHelper {
  static toNumber(value: any): number {
    if (value === null || value === undefined) {
      return 0;
    }

    return Number(value);
  }

  static round(value: number): number {
    return Number(Number(value).toFixed(2));
  }

  static isPositive(value: number): boolean {
    return this.toNumber(value) > 0;
  }
}