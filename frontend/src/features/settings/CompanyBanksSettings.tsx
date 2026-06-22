// frontend/src/features/settings/CompanyBanksSettings.tsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertCircle,
  CheckCircle,
  RefreshCw,
  Eye,
  Banknote,
  FileText,
  X,
  Search,
} from 'lucide-react';

interface Bank {
  bank_id: number;
  bank_name: string;
  branch_name?: string;
  status?: string;
}

interface BankSlipTemplate {
  id: number;
  slip_module: string;
  template_no: number;
  template_uid: string;
  bank_id: number | null;
}

interface TemplateState {
  template_id: number;
  bank_id: number | null;
  isDirty: boolean;
  isSaving: boolean;
}

// Define your API base URL here (adjust as needed)
const apiBase = '/api/v1';

const CompanyBanksSettings: React.FC = () => {
  const [banks, setBanks] = useState<Bank[]>([]);
  const [templates, setTemplates] = useState<BankSlipTemplate[]>([]);
  const [templateStates, setTemplateStates] = useState<Record<number, TemplateState>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [assignFilter, setAssignFilter] = useState<'all' | 'assigned' | 'unassigned'>('all');

  // Fetch data (unchanged)
  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      setError(null);
      try {
        const token = localStorage.getItem('token') || '';
        const [banksRes, tmplRes] = await Promise.all([
          fetch(`${apiBase}/banks`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${apiBase}/bank-slip-templates`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        if (!banksRes.ok || !tmplRes.ok) throw new Error('Failed to load data');

        const [bankData, templateData] = await Promise.all([
          banksRes.json(),
          tmplRes.json(),
        ]);

        setBanks(bankData);
        setTemplates(templateData);

        const states: Record<number, TemplateState> = {};
        templateData.forEach((t: BankSlipTemplate) => {
          states[t.id] = {
            template_id: t.id,
            bank_id: t.bank_id,
            isDirty: false,
            isSaving: false,
          };
        });
        setTemplateStates(states);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Something went wrong');
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, []);

  const displayedTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    // Hide the 6th bank (BBCI) from display, but keep logic and code
    return templates
      .map(t => {
        const bank = banks.find(b => b.bank_id === t.bank_id);
        return {
          ...t,
          bank_name: bank?.bank_name ?? '-',
          branch_name: bank?.branch_name ?? '-',
          bank_status: bank?.status?.toLowerCase() ?? (t.bank_id ? 'assigned' : 'unassigned'),
        };
      })
      .filter((t, idx) => {
        // Hide the 6th template (BBCI)
        // Commented logic: if (t.template_uid === 'template_0006' || t.slip_module.includes('bbci_slip')) return false;
        // To hide by index (6th row):
        if (idx === 5) return false; // 0-based index, 6th item
        // ...existing code...
        if (statusFilter !== 'all') {
          const isActive = t.bank_status === 'open' || t.bank_status === 'active';
          if (statusFilter === 'active' && !isActive) return false;
          if (statusFilter === 'inactive' && isActive) return false;
        }
        if (assignFilter === 'assigned' && t.bank_id == null) return false;
        if (assignFilter === 'unassigned' && t.bank_id != null) return false;
        if (!q) return true;
        return (
          t.bank_name.toLowerCase().includes(q) ||
          t.branch_name.toLowerCase().includes(q) ||
          t.template_uid.toLowerCase().includes(q) ||
          t.slip_module.toLowerCase().includes(q)
        );
      });
  }, [templates, banks, searchQuery, statusFilter, assignFilter]);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [activeId, setActiveId] = useState<number | null>(null);

  const activeTemplate = templates.find(t => t.id === activeId);
  const activeState = activeId ? templateStates[activeId] : null;

  const openAssignModal = (id: number) => {
    setActiveId(id);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setActiveId(null);
  };

  const handleBankSelect = (bankIdStr: string) => {
    if (!activeId || !activeState) return;
    const newBankId = bankIdStr === '' ? null : Number(bankIdStr);

    setTemplateStates(prev => ({
      ...prev,
      [activeId]: { ...prev[activeId], bank_id: newBankId, isDirty: true },
    }));
  };

  const saveAssignment = async () => {
    if (!activeId || !activeState) return;

    setTemplateStates(s => ({
      ...s,
      [activeId]: { ...s[activeId], isSaving: true },
    }));

    try {
      const res = await fetch(`/api/v1/bank-slip-templates/${activeId}/assign-bank`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
        },
        body: JSON.stringify({ bank_id: activeState.bank_id }),
      });

      if (!res.ok) throw new Error('Save failed');

      setTemplates(prev =>
        prev.map(t => (t.id === activeId ? { ...t, bank_id: activeState.bank_id } : t))
      );

      setTemplateStates(s => ({
        ...s,
        [activeId]: { ...s[activeId], isDirty: false, isSaving: false },
      }));

      setSuccess('Bank assignment updated');
      setTimeout(() => setSuccess(null), 3000);
      closeModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setTemplateStates(s => ({
        ...s,
        [activeId!]: { ...s[activeId!], isSaving: false },
      }));
    }
  };

  const getPreviewUrl = (module: string) => {
    const code = module.split('.').pop()?.replace('_slip', '').toUpperCase() || '';
    return `/api/v1/banks/slip/pdf?bank=${encodeURIComponent(code)}&payment_id=0&empty_template=true`;
  };

  const openPreview = (module: string) => {
    const url = getPreviewUrl(module);
    window.open(url, 'bank_slip_preview');
  };

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setAssignFilter('all');
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <div className="mx-auto">

        {/* Header + Filters – unchanged */}
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2.5">
              <Banknote className="w-7 h-7 text-indigo-600" />
              Bank Slip Templates
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Assign & manage payment slip templates for each bank
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search template, bank, module..."
                className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-sm"
              />
            </div>

            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as any)} className="min-w-[140px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm focus:border-indigo-500 focus:ring-indigo-500">
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <select value={assignFilter} onChange={e => setAssignFilter(e.target.value as any)} className="min-w-[160px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm focus:border-indigo-500 focus:ring-indigo-500">
              <option value="all">All Assignments</option>
              <option value="assigned">Assigned</option>
              <option value="unassigned">Unassigned</option>
            </select>

            {(searchQuery || statusFilter !== 'all' || assignFilter !== 'all') && (
              <button onClick={resetFilters} className="px-3 py-2 text-sm border border-slate-300 rounded-lg hover:bg-slate-100 flex items-center gap-1.5">
                <X size={16} /> Clear
              </button>
            )}
          </div>
        </div>

        {/* Messages – unchanged */}
        {error && (
          <div className="mb-5 flex gap-3 rounded-lg border border-red-200 bg-red-50 p-4">
            <AlertCircle className="h-5 w-5 text-red-600 mt-0.5 flex-shrink-0" />
            <div className="text-sm text-red-800">{error}</div>
          </div>
        )}

        {success && (
          <div className="mb-5 flex gap-3 rounded-lg border border-green-200 bg-green-50 p-4">
            <CheckCircle className="h-5 w-5 text-green-600 mt-0.5 flex-shrink-0" />
            <div className="text-sm text-green-800">{success}</div>
          </div>
        )}

        {/* Table & Stats – unchanged except action button calls openAssignModal */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <RefreshCw className="h-10 w-10 text-indigo-500 animate-spin" />
            <p className="mt-4 text-slate-600">Loading templates...</p>
          </div>
        ) : displayedTemplates.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
            <p className="text-lg font-medium text-slate-700">No templates found</p>
            <p className="mt-2 text-sm text-slate-500">Try changing filters or search term</p>
          </div>
        ) : (
          <>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="py-3.5 pl-5 pr-3 text-left text-sm font-semibold text-slate-700">Bank</th>
                      <th className="px-3 py-3.5 text-left text-sm font-semibold text-slate-700">Branch</th>
                      <th className="px-3 py-3.5 text-left text-sm font-semibold text-slate-700">Template</th>
                      <th className="px-3 py-3.5 text-left text-sm font-semibold text-slate-700">Module</th>
                      <th className="px-3 py-3.5 text-left text-sm font-semibold text-slate-700">Status</th>
                      <th className="px-3 py-3.5 text-center text-sm font-semibold text-slate-700">Preview</th>
                      <th className="pr-5 py-3.5 text-right text-sm font-semibold text-slate-700">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayedTemplates.map(t => {
                      const isAssigned = t.bank_id !== null;
                      let statusColor = 'bg-slate-100 text-slate-700';
                      if (isAssigned) statusColor = 'bg-emerald-100 text-emerald-800';

                      return (
                        <tr key={t.id} className="group hover:bg-indigo-50/30 transition-colors">
                          <td className="whitespace-nowrap py-4 pl-5 pr-3 text-sm font-medium text-slate-900">{t.bank_name}</td>
                          <td className="whitespace-nowrap px-3 py-4 text-sm text-slate-600">{t.branch_name}</td>
                          <td className="whitespace-nowrap px-3 py-4 text-sm text-slate-900">
                            {t.template_uid}
                            <div className="text-xs text-slate-400 mt-0.5">#{t.template_no}</div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-4 text-sm text-slate-600 font-mono">{t.slip_module.split('.').pop()}</td>
                          <td className="whitespace-nowrap px-3 py-4">
                            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColor}`}>
                              {isAssigned ? 'Assigned' : 'Unassigned'}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-4 text-center">
                            <button onClick={() => openPreview(t.slip_module)} className="text-slate-500 hover:text-indigo-700" title="Preview slip">
                              <Eye size={18} />
                            </button>
                          </td>
                          <td className="whitespace-nowrap pr-5 py-4 text-right">
                            <button
                              onClick={() => openAssignModal(t.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100 hover:border-indigo-300 transition"
                            >
                              Assign Bank
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {/* Hide BBCI (6th bank) from stats, keep logic and code commented */}
              {/* <StatCard label="BBCI" value={templates.filter(t => t.template_uid === 'template_0006').length} color="slate" /> */}
              <StatCard label="Total" value={templates.length - 1} color="slate" />
              <StatCard label="Assigned" value={templates.filter((t, idx) => t.bank_id !== null && idx !== 5).length} color="emerald" />
              <StatCard label="Unassigned" value={templates.filter((t, idx) => t.bank_id === null && idx !== 5).length} color="amber" />
              <StatCard label="Banks" value={banks.length} color="slate" />
            </div>
          </>
        )}
      </div>

      {/* ─── Centered Modal Dialog ──────────────────────────────────────── */}
      {modalOpen && activeTemplate && activeState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={closeModal}>
          <div
            className="w-full max-w-md transform scale-100 opacity-100 transition-all duration-200 bg-white rounded-xl shadow-2xl"
            onClick={e => e.stopPropagation()} // prevent closing when clicking inside modal
          >
            <div className="flex items-center justify-between border-b px-6 py-4">
              <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
                <FileText className="h-5 w-5 text-indigo-600" />
                Assign Bank to Template
              </h2>
              <button onClick={closeModal} className="text-slate-500 hover:text-slate-800">
                <X size={20} />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <button
                onClick={() => openPreview(activeTemplate.slip_module)}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-indigo-700 hover:bg-indigo-100 transition"
              >
                <Eye size={18} />
                Preview Slip Template (New Tab)
              </button>

              <div>
                <label className="block text-sm font-medium text-slate-700">Template</label>
                <div className="mt-1.5 rounded-lg border bg-slate-50 px-3 py-2.5 text-sm font-medium">
                  {activeTemplate.template_uid} <span className="text-slate-400">#{activeTemplate.template_no}</span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">Module</label>
                <div className="mt-1.5 rounded-lg border bg-slate-50 px-3 py-2.5 font-mono text-sm">
                  {activeTemplate.slip_module.split('.').pop()}
                </div>
              </div>

              <div>
                <label htmlFor="bank-select" className="block text-sm font-medium text-slate-700">
                  Select Bank
                </label>
                <select
                  id="bank-select"
                  value={activeState.bank_id ?? ''}
                  onChange={e => handleBankSelect(e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:ring-indigo-500"
                >
                  <option value="">— Unassigned —</option>
                  {banks.map(b => (
                    <option key={b.bank_id} value={b.bank_id}>
                      {b.bank_name}
                      {b.branch_name && ` (${b.branch_name})`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-5 border-t">
                <button
                  onClick={closeModal}
                  className="rounded-lg border border-slate-300 px-5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={saveAssignment}
                  disabled={!activeState.isDirty || activeState.isSaving}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 transition"
                >
                  {activeState.isSaving ? (
                    <>
                      <RefreshCw size={16} className="animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Save Assignment'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function StatCard({ label, value, color }: { label: string; value: number; color: 'slate' | 'emerald' | 'amber' }) {
  const bg = color === 'emerald' ? 'bg-emerald-50 border-emerald-200' :
             color === 'amber' ? 'bg-amber-50 border-amber-200' :
             'bg-white border-slate-200';
  const text = color === 'emerald' ? 'text-emerald-800' :
               color === 'amber' ? 'text-amber-800' :
               'text-slate-800';
  const labelColor = color === 'emerald' ? 'text-emerald-700' :
                     color === 'amber' ? 'text-amber-700' :
                     'text-slate-500';

  return (
    <div className={`rounded-lg border ${bg} p-4 text-center`}>
      <div className={`text-xs font-semibold uppercase tracking-wide ${labelColor}`}>{label}</div>
      <div className={`mt-1 text-2xl font-bold ${text}`}>{value}</div>
    </div>
  );
}

export default CompanyBanksSettings;