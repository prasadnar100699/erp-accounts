// src/features/expenses/sti-expense/utils/numberToWords.ts
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen',
  'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function threeDigitsToWords(n: number): string {
  let result = '';
  if (n >= 100) {
    result += `${ONES[Math.floor(n / 100)]} Hundred`;
    n %= 100;
    if (n > 0) result += ' ';
  }
  if (n >= 20) {
    result += TENS[Math.floor(n / 10)];
    if (n % 10 > 0) result += `-${ONES[n % 10]}`;
  } else if (n > 0) {
    result += ONES[n];
  }
  return result;
}

/** International (million/billion) grouping — fine for BIF/INR whole-unit amounts. */
export function numberToWords(amount: number): string {
  const value = Math.round(Math.abs(amount));
  if (value === 0) return 'Zero';

  const groups = [
    { value: 1_000_000_000, label: 'Billion' },
    { value: 1_000_000, label: 'Million' },
    { value: 1_000, label: 'Thousand' },
  ];

  let remaining = value;
  const parts: string[] = [];

  for (const group of groups) {
    if (remaining >= group.value) {
      const count = Math.floor(remaining / group.value);
      parts.push(`${threeDigitsToWords(count)} ${group.label}`);
      remaining %= group.value;
    }
  }
  if (remaining > 0) parts.push(threeDigitsToWords(remaining));

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

export function amountInWords(amount: number, currencyLabel: string): string {
  return `${numberToWords(amount)} ${currencyLabel} Only`;
}