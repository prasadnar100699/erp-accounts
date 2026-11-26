export interface CurrencyMasterEntry {
  currency_code: string;
  symbol: string;
}

export interface CurrencyFormatOptions {
  currencyCode?: string | null;
  includeSymbol?: boolean;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  useGrouping?: boolean;
}

let currencySymbols = new Map<string, string>();
let defaultCurrencyCode = '';

export const getDefaultCurrencyCode = () => defaultCurrencyCode;

export const setCurrencyFormattingData = (
  currencies: CurrencyMasterEntry[],
  defaultCode: string,
) => {
  currencySymbols = new Map(
    currencies
      .filter((currency) => currency.currency_code && currency.symbol)
      .map((currency) => [currency.currency_code.trim().toUpperCase(), currency.symbol.trim()]),
  );
  defaultCurrencyCode = defaultCode.trim().toUpperCase();
};

export const getCurrencySymbol = (currencyCode?: string | null) => {
  const code = (currencyCode || defaultCurrencyCode).trim().toUpperCase();
  return currencySymbols.get(code);
};

export const formatCurrency = (
  value: number | string | null | undefined,
  options: CurrencyFormatOptions = {},
): string => {
  const numericValue = Number(value ?? 0);
  const amount = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: options.minimumFractionDigits ?? 2,
    maximumFractionDigits: options.maximumFractionDigits ?? 2,
    useGrouping: options.useGrouping ?? true,
  }).format(Number.isFinite(numericValue) ? numericValue : 0);

  if (options.includeSymbol === false) return amount;

  const symbol = getCurrencySymbol(options.currencyCode);
  return symbol ? `${symbol} ${amount}` : amount;
};
