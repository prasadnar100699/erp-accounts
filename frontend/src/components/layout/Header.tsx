
import React, { useState } from 'react';
import { Search, Bell, Calendar, Globe, Sun, Moon, ChevronDown, Loader } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';
import { UserProfileDropdown } from './UserProfileDropdown';

export const Header: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const { currentFiscalPeriod, allFiscalPeriods, switchFiscalPeriod, loading } = useFiscalPeriod();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  const handleSwitchFiscalPeriod = async (fiscalPeriodId: number) => {
    try {
      await switchFiscalPeriod(fiscalPeriodId);
      setIsDropdownOpen(false);
    } catch (error) {
      console.error('Failed to switch fiscal period:', error);
    }
  };

  const getPeriodDisplay = () => {
    if (!currentFiscalPeriod) {
      return 'No Period';
    }
    const startMonth = new Date(currentFiscalPeriod.start_date).toLocaleDateString(undefined, { month: 'short' });
    const endMonth = new Date(currentFiscalPeriod.end_date).toLocaleDateString(undefined, { month: 'short' });
    return `FY ${currentFiscalPeriod.year} (${startMonth} - ${endMonth})`;
  };

  return (
    <header className="h-16 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-8 shrink-0 transition-colors duration-200">
      <div className="flex-1"></div>

      <div className="flex items-center gap-4">
        <button 
          onClick={toggleTheme}
          className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 rounded-full transition-colors"
          title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
        >
          {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
        </button>
        <button className="relative p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 rounded-full transition-colors">
          <Bell className="w-5 h-5" />
          <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full border-2 border-white dark:border-slate-950"></span>
        </button>
        
        {/* Fiscal Period Selector */}
        <div className="relative">
          <button 
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="flex items-center gap-2 px-4 py-2 bg-gradient-to-br from-blue-50 to-slate-50 dark:from-blue-950/40 dark:to-slate-900 rounded-lg text-slate-700 dark:text-slate-200 border border-blue-200 dark:border-blue-800/40 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-gradient-to-br hover:from-blue-100 hover:to-slate-100 dark:hover:from-blue-900/50 dark:hover:to-slate-800 transition-all duration-200 shadow-sm hover:shadow-md"
          >
            {loading ? (
              <Loader className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
            ) : (
              <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            )}
            <span className="font-semibold text-sm whitespace-nowrap">{getPeriodDisplay()}</span>
            <ChevronDown className={`w-3 h-3 text-slate-600 dark:text-slate-400 transition-transform duration-200 ${isDropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Dropdown Menu */}
          {isDropdownOpen && (
            <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-50 overflow-hidden">
              {/* Current Selection Section */}
              <div className="bg-gradient-to-r from-blue-50 to-blue-100 dark:from-blue-950 dark:to-blue-900 px-4 py-3 border-b border-blue-200 dark:border-blue-800">
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wide mb-1">Current Period</p>
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-blue-600 dark:bg-blue-400 rounded-full"></div>
                  <p className="text-sm font-bold text-blue-900 dark:text-blue-100">
                    {currentFiscalPeriod ? `FY ${currentFiscalPeriod.year} (${new Date(currentFiscalPeriod.start_date).toLocaleDateString(undefined, { month: 'short' })} - ${new Date(currentFiscalPeriod.end_date).toLocaleDateString(undefined, { month: 'short' })})` : 'No Period'}
                  </p>
                </div>
              </div>

              {/* Other Years Section */}
              {allFiscalPeriods.length > 1 && (
                <>
                  <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/50">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Other Years</p>
                  </div>
                  <div className="max-h-40 overflow-y-auto">
                    {allFiscalPeriods.map((period) => {
                      const isActive = currentFiscalPeriod?.id === period.id;
                      if (isActive) return null; // Skip current period as it's shown above
                      
                      const startMonth = new Date(period.start_date).toLocaleDateString(undefined, { month: 'short' });
                      const endMonth = new Date(period.end_date).toLocaleDateString(undefined, { month: 'short' });
                      const displayName = `FY ${period.year} (${startMonth} - ${endMonth})`;
                      
                      return (
                        <button
                          key={period.id}
                          onClick={() => handleSwitchFiscalPeriod(period.id)}
                          className="w-full text-left px-4 py-2.5 text-sm flex items-center justify-between transition-all hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:translate-x-0.5 group"
                        >
                          <span className="text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-slate-100">
                            {displayName}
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

              {/* No periods available */}
              {allFiscalPeriods.length === 0 && (
                <div className="p-6 text-center">
                  <Calendar className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2 opacity-50" />
                  <p className="text-sm text-slate-400 dark:text-slate-500">No fiscal periods available</p>
                </div>
              )}

              {/* Footer - Manage */}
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

        {/* User Profile Dropdown */}
        <UserProfileDropdown />
      </div>
    </header>
  );
};