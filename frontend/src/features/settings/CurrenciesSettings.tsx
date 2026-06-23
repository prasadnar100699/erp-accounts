import React from 'react';
import { Loader, Globe } from 'lucide-react';

interface ForexRate {
  forex_rate_key: number;
  company_key: number;
  currency_key: number;
  forex_rate_avg: number;
  market_rate: number;
  forex_rate_date: string;
  active_status: number;
}

interface CurrencyMaster {
  currency_key: number;
  currency_name: string;
  currency_code: string;
  symbol: string;
  country_key?: number;
  delete_flag?: number;
  active_status?: number;
}

interface Props {
  forexRates: ForexRate[];
  currencies: CurrencyMaster[];
  loadingForex: boolean;
  forexError: string | null;
}

const CurrenciesSettings: React.FC<Props> = ({ forexRates, currencies, loadingForex, forexError }) => (
  <div className="space-y-6">
    <div className="flex justify-between items-center border-b pb-4">
      <h3 className="text-lg font-bold text-slate-900">Forex Rates & Exchange</h3>
      <button className="px-3 py-1.5 bg-slate-100 text-slate-600 rounded text-xs font-bold hover:bg-slate-200 transition-all">+ Add Rate</button>
    </div>

    {loadingForex && (
      <div className="flex items-center justify-center py-8">
        <Loader className="w-6 h-6 text-blue-600 animate-spin" />
        <span className="ml-2 text-slate-600">Loading forex rates...</span>
      </div>
    )}

    {forexError && (
      <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
        <p className="text-sm text-red-700">Error loading forex rates: {forexError}</p>
      </div>
    )}

    {!loadingForex && forexRates.length === 0 && !forexError && (
      <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
        <p className="text-sm text-yellow-700">No forex rates found. Start by adding a new rate.</p>
      </div>
    )}

    {!loadingForex && currencies.length > 0 && (
      <div className="space-y-3">
        {currencies.map(currency => {
          // Find the latest forex rate for this currency
          const rate = forexRates.find(r => r.currency_key === currency.currency_key);
          return (
            <div key={currency.currency_key} className="flex items-center justify-between p-4 bg-slate-50 rounded-lg border border-slate-200 group">
              <div className="flex items-center gap-4 flex-1">
                <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                  <Globe className="w-6 h-6 text-blue-600" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-800">
                    {`${currency.currency_name || ''} (${currency.currency_code || ''})${currency.symbol ? ` - ${currency.symbol}` : ''}`}
                  </p>
                  <p className="text-xs text-slate-500">
                    {rate && rate.forex_rate_date ? `Last Updated: ${new Date(rate.forex_rate_date).toLocaleDateString()}` : 'No forex rate available'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 flex-1">
                <div className="text-center">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Average Rate</p>
                  <p className="text-sm font-mono font-bold text-slate-900">{rate ? parseFloat(rate.forex_rate_avg?.toString() || '0').toFixed(4) : '-'}</p>
                </div>
                <div className="text-center">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Market Rate</p>
                  <p className="text-sm font-mono font-bold text-slate-900">{rate ? parseFloat(rate.market_rate?.toString() || '0').toFixed(4) : '-'}</p>
                </div>
              </div>

              <button className="text-xs font-bold text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity ml-4">Edit</button>
            </div>
          );
        })}
      </div>
    )}
  </div>
);

export default CurrenciesSettings;
