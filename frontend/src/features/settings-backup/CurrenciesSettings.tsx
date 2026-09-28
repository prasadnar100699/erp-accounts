import React, { useState } from 'react';
import { Globe, Plus, Edit2, Trash2 } from 'lucide-react';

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
  currencies: CurrencyMaster[];
  onCurrencyCreate?: (data: any) => Promise<void>;
  onCurrencyUpdate?: (currency_key: number, data: any) => Promise<void>;
  onCurrencyDelete?: (currency_key: number) => Promise<void>;
}

const CurrenciesSettings: React.FC<Props> = ({
  currencies,
  onCurrencyCreate,
  onCurrencyUpdate,
  onCurrencyDelete,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCurrency, setEditingCurrency] = useState<CurrencyMaster | null>(null);

  const [formData, setFormData] = useState({
    currency_name: '',
    currency_code: '',
    symbol: '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  const resetForm = () => {
    setFormData({
      currency_name: '',
      currency_code: '',
      symbol: '',
    });
    setEditingCurrency(null);
  };

  const openCreateModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const openEditModal = (currency: CurrencyMaster) => {
    setEditingCurrency(currency);
    setFormData({
      currency_name: currency.currency_name || '',
      currency_code: currency.currency_code || '',
      symbol: currency.symbol || '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.currency_name || !formData.currency_code) {
      return;
    }

    setIsSubmitting(true);

    try {
      if (editingCurrency && onCurrencyUpdate) {
        await onCurrencyUpdate(editingCurrency.currency_key, formData);
      } else if (onCurrencyCreate) {
        await onCurrencyCreate(formData);
      }

      setIsModalOpen(false);
      resetForm();
    } catch (err) {
      alert('Operation failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (currency_key: number) => {
    if (!window.confirm('Are you sure you want to delete this currency?')) {
      return;
    }

    if (onCurrencyDelete) {
      await onCurrencyDelete(currency_key);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 pb-4">
        <h3 className="text-xl font-bold text-slate-900">
          Currency Management
        </h3>

        <button
          onClick={openCreateModal}
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Add Currency
        </button>
      </div>

      {/* Currency List */}
      <div className="space-y-3">
        {currencies.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white py-16 text-center">
            <Globe className="mx-auto mb-4 h-12 w-12 text-slate-300" />
            <p className="text-slate-500">No currencies available.</p>
          </div>
        ) : (
          currencies.map((currency) => (
            <div
              key={currency.currency_key}
              className="group flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md"
            >
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100">
                  <Globe className="h-6 w-6 text-blue-600" />
                </div>

                <div>
                  <h4 className="font-semibold text-slate-900">
                    {currency.currency_name}
                  </h4>

                  <p className="text-sm text-slate-500">
                    {currency.currency_code}
                    {currency.symbol ? ` • ${currency.symbol}` : ''}
                  </p>

                  <span
                    className={`mt-1 inline-flex rounded-full px-2 py-1 text-xs font-medium ${
                      currency.active_status
                        ? 'bg-green-100 text-green-700'
                        : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {currency.active_status ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 opacity-0 transition group-hover:opacity-100">
                <button
                  onClick={() => openEditModal(currency)}
                  className="rounded-lg p-2 text-blue-600 transition hover:bg-blue-50"
                >
                  <Edit2 className="h-4 w-4" />
                </button>

                <button
                  onClick={() => handleDelete(currency.currency_key)}
                  className="rounded-lg p-2 text-red-600 transition hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="mx-4 w-full max-w-md rounded-2xl bg-white p-6">
            <h3 className="mb-5 text-xl font-bold">
              {editingCurrency ? 'Edit Currency' : 'Add Currency'}
            </h3>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Currency Name
                </label>

                <input
                  type="text"
                  value={formData.currency_name}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      currency_name: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 focus:border-blue-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Currency Code
                </label>

                <input
                  type="text"
                  maxLength={3}
                  value={formData.currency_code}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      currency_code: e.target.value.toUpperCase(),
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 focus:border-blue-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Symbol
                </label>

                <input
                  type="text"
                  value={formData.symbol}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      symbol: e.target.value,
                    })
                  }
                  placeholder="₹, $, €, £"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false);
                    resetForm();
                  }}
                  className="flex-1 rounded-xl border border-slate-300 py-3 font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 rounded-xl bg-blue-600 py-3 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting
                    ? 'Saving...'
                    : editingCurrency
                    ? 'Update'
                    : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default CurrenciesSettings;