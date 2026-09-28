import React, { useState, useEffect } from 'react';
import { Plus, Lock, Unlock, Loader, AlertCircle, Check, X } from 'lucide-react';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';
import { fiscalPeriodAPI } from '@/lib/fiscal_period_api';

const FiscalPeriodsSettings: React.FC = () => {
  const { currentFiscalPeriod, allFiscalPeriods, companyKey, loading, refreshFiscalPeriod } = useFiscalPeriod();
  const [showNewPeriodForm, setShowNewPeriodForm] = useState(false);
  const [formData, setFormData] = useState({
    year: new Date().getFullYear() + 1,
    startMonth: 1,
    startDay: 1,
    endMonth: 12,
    endDay: 31,
  });
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [closingPeriodId, setClosingPeriodId] = useState<number | null>(null);
  const [reopeningPeriodId, setReopeningPeriodId] = useState<number | null>(null);

  const handleCreateFiscalPeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const startDate = new Date(formData.year, formData.startMonth - 1, formData.startDay)
        .toISOString()
        .split('T')[0];
      const endDate = new Date(formData.year, formData.endMonth - 1, formData.endDay)
        .toISOString()
        .split('T')[0];

      await fiscalPeriodAPI.createFiscalPeriod(
        companyKey,
        formData.year,
        startDate,
        endDate,
        `FY ${formData.year}`
      );

      setSuccessMessage(`Fiscal Year ${formData.year} created successfully!`);
      setShowNewPeriodForm(false);
      setFormData({
        year: formData.year + 1,
        startMonth: 1,
        startDay: 1,
        endMonth: 12,
        endDay: 31,
      });

      // Refresh the list
      await refreshFiscalPeriod();

      // Clear success message after 3 seconds
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to create fiscal period');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseFiscalPeriod = async (periodId: number) => {
    if (!window.confirm('Are you sure you want to close this fiscal period? No new transactions can be added.')) {
      return;
    }

    setClosingPeriodId(periodId);
    try {
      await fiscalPeriodAPI.closeFiscalPeriod(periodId);
      setSuccessMessage('Fiscal period closed successfully!');
      await refreshFiscalPeriod();
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to close fiscal period');
    } finally {
      setClosingPeriodId(null);
    }
  };

  const handleReopenFiscalPeriod = async (periodId: number) => {
    if (!window.confirm('Are you sure you want to reopen this fiscal period?')) {
      return;
    }

    setReopeningPeriodId(periodId);
    try {
      await fiscalPeriodAPI.reopenFiscalPeriod(periodId);
      setSuccessMessage('Fiscal period reopened successfully!');
      await refreshFiscalPeriod();
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to reopen fiscal period');
    } finally {
      setReopeningPeriodId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <h3 className="text-2xl font-bold text-slate-900 dark:text-white">Fiscal Year Settings</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">Manage your fiscal periods and accounting years</p>
        </div>
        <div className="flex flex-col items-center justify-center p-12">
          <Loader className="w-8 h-8 animate-spin text-blue-600 dark:text-blue-400 mb-3" />
          <span className="text-slate-600 dark:text-slate-400 text-sm font-medium">Loading fiscal periods...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-start gap-4">
        <div className="space-y-2">
          <h3 className="text-2xl font-bold text-slate-900 dark:text-white">Fiscal Year Settings</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">Manage your fiscal periods and accounting years</p>
        </div>
        <button
          onClick={() => setShowNewPeriodForm(!showNewPeriodForm)}
          className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 active:bg-blue-800 transition-all shadow-md hover:shadow-lg whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          New Fiscal Year
        </button>
      </div>

      {/* Success/Error Messages */}
      {successMessage && (
        <div className="p-4 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 rounded-lg flex items-start gap-3 shadow-sm">
          <Check className="w-5 h-5 text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-green-800 dark:text-green-300">{successMessage}</p>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg flex items-start gap-3 shadow-sm">
          <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-800 dark:text-red-300">{errorMessage}</p>
        </div>
      )}

      {/* Message if no fiscal periods exist */}
      {!currentFiscalPeriod && allFiscalPeriods.length === 0 && (
        <div className="p-6 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-xl text-center">
          <AlertCircle className="w-8 h-8 text-amber-600 dark:text-amber-400 mx-auto mb-3" />
          <h4 className="font-semibold text-amber-900 dark:text-amber-100 mb-2">No Fiscal Periods Created</h4>
          <p className="text-sm text-amber-700 dark:text-amber-300 mb-4">Create your first fiscal year to get started with accounting</p>
        </div>
      )}

      {/* Current Fiscal Period - Redesigned */}
      {currentFiscalPeriod && (
        <div className="p-6 bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-950/30 dark:to-indigo-950/30 border border-blue-200 dark:border-blue-800/50 rounded-xl shadow-sm">
          <div className="flex justify-between items-start mb-6">
            <div className="flex-1">
              <div className="flex items-baseline gap-3 mb-3">
                <h4 className="text-2xl font-bold text-blue-900 dark:text-blue-100">FY {currentFiscalPeriod.year}</h4>
                <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                  currentFiscalPeriod.status === 'CLOSED' 
                    ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300' 
                    : 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300'
                }`}>
                  {currentFiscalPeriod.status === 'CLOSED' ? '🔒 Closed' : '✓ Active'}
                </span>
              </div>
              <p className="text-sm text-blue-700 dark:text-blue-300 font-medium">
                {new Date(currentFiscalPeriod.start_date).toLocaleDateString('en-US', { 
                  year: 'numeric', 
                  month: 'long', 
                  day: 'numeric' 
                })} – {new Date(currentFiscalPeriod.end_date).toLocaleDateString('en-US', { 
                  year: 'numeric', 
                  month: 'long', 
                  day: 'numeric' 
                })}
              </p>
            </div>
          </div>

          {/* Quarter and Duration Info */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Duration', value: `${Math.round((new Date(currentFiscalPeriod.end_date).getTime() - new Date(currentFiscalPeriod.start_date).getTime()) / (1000 * 60 * 60 * 24))} days` },
              { label: 'Started', value: new Date(currentFiscalPeriod.start_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) },
              { label: 'Ends', value: new Date(currentFiscalPeriod.end_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) }
            ].map((item, idx) => (
              <div key={idx} className="p-3 bg-white dark:bg-slate-800/50 rounded-lg border border-blue-100 dark:border-blue-900/30">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1">{item.label}</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.value}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* New Fiscal Period Modal */}
      {showNewPeriodForm && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/70 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full max-h-screen overflow-y-auto transform transition-all duration-300 ease-out animate-in fade-in zoom-in-95">
            {/* Modal Header */}
            <div className="sticky top-0 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950 dark:to-indigo-950 px-6 py-5 border-b border-blue-100 dark:border-blue-900 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-900 dark:text-white text-lg">Create New Fiscal Year</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">Add a new accounting period</p>
              </div>
              <button
                onClick={() => setShowNewPeriodForm(false)}
                className="p-1.5 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4">
              <form onSubmit={handleCreateFiscalPeriod} className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
                    Fiscal Year
                  </label>
                  <input
                    type="number"
                    value={formData.year}
                    onChange={(e) => setFormData({ ...formData, year: parseInt(e.target.value) })}
                    className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                    required
                  />
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Enter the fiscal year (e.g., 2026)</p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
                      Start Month
                    </label>
                    <select
                      value={formData.startMonth}
                      onChange={(e) => setFormData({ ...formData, startMonth: parseInt(e.target.value) })}
                      className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m}>
                          {new Date(2000, m - 1).toLocaleString('default', { month: 'long' })}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
                      Start Day
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={formData.startDay}
                      onChange={(e) => setFormData({ ...formData, startDay: parseInt(e.target.value) })}
                      className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
                      End Month
                    </label>
                    <select
                      value={formData.endMonth}
                      onChange={(e) => setFormData({ ...formData, endMonth: parseInt(e.target.value) })}
                      className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m}>
                          {new Date(2000, m - 1).toLocaleString('default', { month: 'long' })}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
                      End Day
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={formData.endDay}
                      onChange={(e) => setFormData({ ...formData, endDay: parseInt(e.target.value) })}
                      className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                    />
                  </div>
                </div>

                {/* Preview */}
                <div className="p-4 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/50 rounded-lg">
                  <p className="text-xs text-slate-600 dark:text-slate-400 mb-1">Period Preview</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    FY {formData.year}: {new Date(formData.year, formData.startMonth - 1, formData.startDay).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – {new Date(formData.year, formData.endMonth - 1, formData.endDay).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </p>
                </div>

                {/* Modal Footer */}
                <div className="flex gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setShowNewPeriodForm(false)}
                    className="flex-1 px-4 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg font-semibold text-sm hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 px-4 py-2.5 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-lg font-semibold text-sm hover:from-blue-700 hover:to-blue-800 active:from-blue-800 active:to-blue-900 disabled:from-blue-400 disabled:to-blue-500 transition-all flex items-center justify-center gap-2"
                  >
                    {submitting && <Loader className="w-4 h-4 animate-spin" />}
                    {submitting ? 'Creating...' : 'Create Fiscal Year'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* All Fiscal Periods List */}
      {allFiscalPeriods.length > 0 && (
        <div className="space-y-4">
          <h4 className="font-bold text-slate-900 dark:text-white text-sm uppercase tracking-wide">All Fiscal Years</h4>
          <div className="space-y-3">
            {allFiscalPeriods.map((period, idx) => {
              const isCurrent = currentFiscalPeriod?.id === period.id;
              return (
                <div
                  key={period.id}
                  className={`p-4 rounded-lg border transition-all ${
                    isCurrent
                      ? 'bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/30 dark:to-indigo-950/30 border-blue-200 dark:border-blue-800/50'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <h5 className={`text-base font-semibold ${isCurrent ? 'text-blue-900 dark:text-blue-100' : 'text-slate-900 dark:text-white'}`}>
                          FY {period.year}
                        </h5>
                        {isCurrent && (
                          <span className="px-2.5 py-0.5 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-xs font-semibold rounded-full">
                            Current
                          </span>
                        )}
                      </div>
                      <p className={`text-sm ${isCurrent ? 'text-blue-700 dark:text-blue-300' : 'text-slate-600 dark:text-slate-400'}`}>
                        {new Date(period.start_date).toLocaleDateString('en-US', { 
                          month: 'short', 
                          day: 'numeric',
                          year: '2-digit'
                        })} – {new Date(period.end_date).toLocaleDateString('en-US', { 
                          month: 'short', 
                          day: 'numeric',
                          year: '2-digit'
                        })}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold ${
                          period.status === 'CLOSED'
                            ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                            : 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300'
                        }`}
                      >
                        {period.status === 'CLOSED' ? '🔒 Closed' : '✓ Open'}
                      </span>

                      {period.status === 'OPEN' && (
                        <button
                          onClick={() => handleCloseFiscalPeriod(period.id)}
                          disabled={closingPeriodId === period.id}
                          className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-lg transition-all disabled:opacity-50"
                          title="Close fiscal period"
                        >
                          {closingPeriodId === period.id ? (
                            <Loader className="w-4 h-4 animate-spin" />
                          ) : (
                            <Lock className="w-4 h-4" />
                          )}
                        </button>
                      )}

                      {period.status === 'CLOSED' && (
                        <button
                          onClick={() => handleReopenFiscalPeriod(period.id)}
                          disabled={reopeningPeriodId === period.id}
                          className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-lg transition-all disabled:opacity-50"
                          title="Reopen fiscal period"
                        >
                          {reopeningPeriodId === period.id ? (
                            <Loader className="w-4 h-4 animate-spin" />
                          ) : (
                            <Unlock className="w-4 h-4" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default FiscalPeriodsSettings;
