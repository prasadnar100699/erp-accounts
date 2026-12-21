
const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function chunkToWords(n: number): string {
  if (n === 0) return '';

  if (n < 20) {
    return ONES[n];
  }

  if (n < 100) {
    return `${TENS[Math.floor(n / 10)]}${
      n % 10 ? ' ' + ONES[n % 10] : ''
    }`;
  }

  if (n < 1000) {
    return `${ONES[Math.floor(n / 100)]} Hundred${
      n % 100 ? ' ' + chunkToWords(n % 100) : ''
    }`;
  }

  throw new Error(`chunkToWords supports values below 1000. Received: ${n}`);
}

function integerToWords(n: number): string {
  if (n === 0) return 'Zero';

  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error('Invalid integer amount');
  }

  const units = [
    { value: 1_000_000_000, label: 'Billion' },
    { value: 1_000_000, label: 'Million' },
    { value: 1_000, label: 'Thousand' },
    { value: 1, label: '' },
  ];

  let remaining = n;
  const parts: string[] = [];

  for (const unit of units) {
    const count = Math.floor(remaining / unit.value);

    if (count > 0) {
      parts.push(
        `${chunkToWords(count)}${unit.label ? ' ' + unit.label : ''}`
      );

      remaining %= unit.value;
    }
  }

  return parts.join(' ').trim();
}

/**
 * Converts a numeric amount into words.
 *
 * Example:
 * 12345.50 -> Twelve Thousand Three Hundred Forty Five
 *             and 50/100 INR Only
 *
 * Uses International numbering:
 * Billion, Million, Thousand.
 */
export function numberToWords(
  amount: number,
  currency: string
): string {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error('Invalid amount');
  }

  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;

  const wholePart = Math.floor(rounded);
  const paise = Math.round((rounded - wholePart) * 100);

  const words = integerToWords(wholePart);
  const suffix = currency ? ` ${currency}` : '';

  return paise > 0
    ? `${words} and ${paise}/100${suffix} Only`
    : `${words}${suffix} Only`;
}
