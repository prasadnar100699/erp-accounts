import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '@/lib/api';
import { Bell, Calendar, ChevronDown, Loader, HelpCircle, Menu, CheckCheck, CheckCircle2, Clock3, ArrowUpRight, Inbox } from 'lucide-react';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';
import { UserProfileDropdown } from './UserProfileDropdown';
import { VoucherTypeGuideModal } from '@/components/common/VoucherTypeGuideModal';

interface HeaderProps {
  /** Called when the hamburger is clicked (wire to your sidebar collapse state). */
  onToggleSidebar?: () => void;
  /** Number shown on the bell badge. Badge is hidden when 0. */
  notificationCount?: number;
}

export const Header: React.FC<HeaderProps> = ({ onToggleSidebar }) => {
  const { currentFiscalPeriod, allFiscalPeriods, switchFiscalPeriod, loading } =
    useFiscalPeriod();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [voucherGuideOpen, setVoucherGuideOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [approvalNotifications, setApprovalNotifications] = useState<any[]>([]);
  const [approvalUnreadCount, setApprovalUnreadCount] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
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

  const loadApprovalNotifications = useCallback(async () => {
    try {
      setNotificationsLoading(true);
      const response = await api.get('/accounting/approvals/notifications?limit=20');
      setApprovalNotifications(response.data?.items || []);
      setApprovalUnreadCount(Number(response.data?.unread_count || 0));
    } catch {
      // Notification availability must not block the ERP header.
    } finally { setNotificationsLoading(false); }
  }, []);

  useEffect(() => {
    void loadApprovalNotifications();
    const timer = window.setInterval(() => void loadApprovalNotifications(), 30000);
    return () => window.clearInterval(timer);
  }, [loadApprovalNotifications]);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target as Node)) setNotificationsOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const openApprovalNotification = async (notification: any) => {
    try { await api.post(`/accounting/approvals/notifications/${notification.id}/read`); } catch { /* refresh below */ }
    await loadApprovalNotifications();
    setNotificationsOpen(false);
    const requestId = notification.request_id ? `&requestId=${encodeURIComponent(notification.request_id)}` : '';
    navigate(`/accounting/coa?approvals=1${requestId}`);
  };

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
    <header className="h-[58px] bg-[#2A4A97] flex items-center justify-between px-6 shrink-0 shadow-sm">
      {/* Left: hamburger */}
      <div className="flex items-center">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle sidebar"
          className="p-2 -ml-2 text-white/90 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>

      {/* Right: actions */}
      <div className="flex items-center gap-3">
        {/* Voucher type / number guide */}
        <button
          type="button"
          onClick={() => setVoucherGuideOpen(true)}
          title="Voucher types & number prefixes"
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-white/90 hover:text-white hover:bg-white/10 rounded-md transition-colors text-xs font-medium"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Voucher Codes</span>
        </button>

        {/* Fiscal Period Selector */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setIsDropdownOpen((prev) => !prev)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-white rounded-md hover:bg-white/10 transition-colors"
            title="Fiscal period"
          >
            {loading ? (
              <Loader className="w-4 h-4 animate-spin" />
            ) : (
              <Calendar className="w-4 h-4" />
            )}
            <span className="font-semibold text-xs whitespace-nowrap">
              {getPeriodDisplay()}
            </span>
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-200 ${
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

        {/* Approval notifications */}
        <div className="relative" ref={notificationRef}>
          <button
            type="button"
            onClick={() => { setNotificationsOpen(v => !v); if (!notificationsOpen) void loadApprovalNotifications(); }}
            className="relative flex h-9 w-9 items-center justify-center rounded-full text-white/95 hover:bg-white/12 transition-colors"
            aria-label={`Notifications${approvalUnreadCount ? `, ${approvalUnreadCount} unread` : ''}`}
          >
            <Bell className="h-[18px] w-[18px]" />
            {approvalUnreadCount > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-[#2A4A97] bg-rose-500 px-1 text-[9px] font-bold text-white">{approvalUnreadCount > 99 ? '99+' : approvalUnreadCount}</span>}
          </button>
          {notificationsOpen && <div className="absolute right-0 top-11 z-[100] w-[390px] max-w-[92vw] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-2xl shadow-slate-900/20">
            <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Bell className="h-4 w-4" /></span>
                <div><div className="text-sm font-semibold text-slate-900">Notifications</div><div className="text-[11px] text-slate-500">Approval activity and updates</div></div>
              </div>
              <div className="flex items-center gap-2">
                {approvalUnreadCount > 0 && <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700">{approvalUnreadCount} unread</span>}
                <button className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Mark all as read" onClick={async () => { try { await api.post('/accounting/approvals/notifications/read-all'); } finally { await loadApprovalNotifications(); } }}><CheckCheck className="h-4 w-4" /></button>
              </div>
            </div>
            <div className="max-h-[430px] overflow-y-auto p-2">
              {notificationsLoading && <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500"><Loader className="h-4 w-4 animate-spin"/>Loading notifications…</div>}
              {!notificationsLoading && approvalNotifications.length === 0 && <div className="flex flex-col items-center px-6 py-10 text-center"><span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400"><Inbox className="h-6 w-6"/></span><div className="text-sm font-semibold text-slate-700">You're all caught up</div><div className="mt-1 text-xs text-slate-400">New approval updates will appear here.</div></div>}
              {approvalNotifications.map((item: any) => {
                const type = String(item.notification_type || '').toUpperCase();
                const approved = type.includes('APPROVED');
                const rejected = type.includes('REJECTED');
                const iconClass = approved ? 'bg-emerald-50 text-emerald-600' : rejected ? 'bg-rose-50 text-rose-600' : 'bg-blue-50 text-blue-600';
                const Icon = approved ? CheckCircle2 : Clock3;
                return <button key={item.id} onClick={() => void openApprovalNotification(item)} className={`group mb-1 flex w-full gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-slate-50 ${!item.read_at ? 'bg-blue-50/60' : ''}`}>
                  <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconClass}`}><Icon className="h-[17px] w-[17px]"/></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2"><span className="text-[13px] font-semibold leading-5 text-slate-800">{item.title || 'Approval update'}</span>{!item.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-600"/>}</span>
                    <span className="mt-1 block text-xs leading-[18px] text-slate-500">{item.message}</span>
                    <span className="mt-2 flex items-center gap-1 text-[10px] font-medium text-slate-400">{item.created_at ? new Date(item.created_at).toLocaleString() : 'Recently'}<ArrowUpRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100"/></span>
                  </span>
                </button>;
              })}
            </div>
            <div className="border-t border-slate-100 bg-slate-50/80 p-2"><button className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50" onClick={() => { setNotificationsOpen(false); navigate('/accounting/coa?approvals=1'); }}>Open Approval Center <ArrowUpRight className="h-3.5 w-3.5"/></button></div>
          </div>}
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