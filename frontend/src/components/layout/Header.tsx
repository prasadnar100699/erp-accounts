import React, { useState, useRef, useEffect } from 'react';
import { Bell, Calendar, ChevronDown, Loader, HelpCircle } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';
import { UserProfileDropdown } from './UserProfileDropdown';
import { VoucherTypeGuideModal } from '@/components/common/VoucherTypeGuideModal';

export const Header: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const { currentFiscalPeriod, allFiscalPeriods, switchFiscalPeriod, loading } =
    useFiscalPeriod();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [voucherGuideOpen, setVoucherGuideOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsDropdownOpen(false);
      }
    };

    if (isDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isDropdownOpen]);

  const handleSwitchFiscalPeriod = async (fiscalPeriodId: number) => {
    try {
      await switchFiscalPeriod(fiscalPeriodId);
      setIsDropdownOpen(false);
    } catch (error) {
      console.error('Failed to switch fiscal period:', error);
    }
  };

  const formatPeriod = (period: {
    year: number;
    start_date: string | Date;
    end_date: string | Date;
  }) => {
    const startDate = new Date(period.start_date);
    const endDate = new Date(period.end_date);

    const startYear = startDate.getFullYear();
    const endYear = endDate.getFullYear();

    return `FY ${startYear}-${String(endYear).slice(-2)}`;
  };

  const getPeriodDisplay = () => {
    if (!currentFiscalPeriod) return 'No Period';
    return formatPeriod(currentFiscalPeriod);
  };

  return (
    <header className="h-16 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-8 shrink-0 transition-colors duration-200">
      <div className="flex-1" />

      <div className="flex items-center gap-4">
        {/* Voucher type / number guide */}
        <button
          type="button"
          onClick={() => setVoucherGuideOpen(true)}
          title="Voucher types & number prefixes"
          className="flex items-center gap-1.5 px-3 py-2 text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-900 rounded-lg transition-colors text-sm font-medium"
        >
          <HelpCircle className="w-4 h-4" />
          <span className="hidden sm:inline">Voucher Codes</span>
        </button>

        {/* Notifications */}
        <button className="relative p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 rounded-full transition-colors">
          <Bell className="w-5 h-5" />
          <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full border-2 border-white dark:border-slate-950" />
        </button>

        {/* Fiscal Period Selector */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setIsDropdownOpen((prev) => !prev)}
            className="flex items-center gap-2 px-4 py-2 bg-gradient-to-br from-blue-50 to-slate-50 dark:from-blue-950/40 dark:to-slate-900 rounded-lg text-slate-700 dark:text-slate-200 border border-blue-200 dark:border-blue-800/40 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-gradient-to-br hover:from-blue-100 hover:to-slate-100 dark:hover:from-blue-900/50 dark:hover:to-slate-800 transition-all duration-200 shadow-sm hover:shadow-md"
          >
            {loading ? (
              <Loader className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
            ) : (
              <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            )}
            <span className="font-semibold text-sm whitespace-nowrap">
              {getPeriodDisplay()}
            </span>
            <ChevronDown
              className={`w-3 h-3 text-slate-600 dark:text-slate-400 transition-transform duration-200 ${
                isDropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Dropdown Menu */}
          {isDropdownOpen && (
            <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-50 overflow-hidden">
              {/* Current Selection */}
              <div className="bg-gradient-to-r from-blue-50 to-blue-100 dark:from-blue-950 dark:to-blue-900 px-4 py-3 border-b border-blue-200 dark:border-blue-800">
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wide mb-1">
                  Current Period
                </p>
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-blue-600 dark:bg-blue-400 rounded-full" />
                  <p className="text-sm font-bold text-blue-900 dark:text-blue-100">
                    {currentFiscalPeriod
                      ? formatPeriod(currentFiscalPeriod)
                      : 'No Period'}
                  </p>
                </div>
              </div>

              {/* Other Years */}
              {allFiscalPeriods.length > 1 && (
                <>
                  <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/50">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                      Other Years
                    </p>
                  </div>
                  <div className="max-h-48 overflow-y-auto">
                    {allFiscalPeriods.map((period) => {
                      if (currentFiscalPeriod?.id === period.id) return null;

                      return (
                        <button
                          key={period.id}
                          onClick={() => handleSwitchFiscalPeriod(period.id)}
                          className="w-full text-left px-4 py-2.5 text-sm flex items-center justify-between transition-all hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:translate-x-0.5 group"
                        >
                          <span className="text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-slate-100">
                            {formatPeriod(period)}
                          </span>
                          {period.status === 'CLOSED' && (
                            <span className="text-xs bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-full font-medium">
                              Closed
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Empty state */}
              {allFiscalPeriods.length === 0 && (
                <div className="p-6 text-center">
                  <Calendar className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2 opacity-50" />
                  <p className="text-sm text-slate-400 dark:text-slate-500">
                    No fiscal periods available
                  </p>
                </div>
              )}

              {/* Footer */}
              <div className="p-2 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                <a
                  href="/settings/fiscal-periods"
                  className="block text-center text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline py-2 font-medium transition-colors"
                >
                  ⚙️ Manage Fiscal Years
                </a>
              </div>
            </div>
          )}
        </div>

        {/* User Profile */}
        <UserProfileDropdown />
      </div>

      <VoucherTypeGuideModal
        open={voucherGuideOpen}
        onClose={() => setVoucherGuideOpen(false)}
      />
    </header>
  );
};