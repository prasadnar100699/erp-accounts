import React, { useEffect, useState } from 'react';
import { Check, Loader } from 'lucide-react';

interface CompanyProfile {
  company_key: number;
  company_name: string;
  contact_no: string;
  email: string;
  address_key?: number;
  reg_no?: string;
  financial_year_start_month?: string;
  default_currency?: number;
  company_logo?: string;
  attach_profile?: string;
  created_dt?: string;
  updated_date?: string;
  nif_no?: string;
  is_grn_approval?: boolean;
  is_pi_approval?: boolean;
  is_po_approval?: boolean;
  is_prn_approval?: boolean;
  is_rfq_approval?: boolean;
  is_rfq_rate_approval?: boolean;
  is_spi_approval?: boolean;
  is_os_approval?: boolean;
  is_pp_approval?: boolean;
}

const GeneralInfoSettings: React.FC = () => {
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchCompany = async () => {
      setLoading(true);
      setError(null);
      try {
        const token = localStorage.getItem('jwt') || localStorage.getItem('token');
        const res = await fetch('/api/v1/company/profile', {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
        if (!res.ok) throw new Error('Failed to fetch company profile');
        const data = await res.json();
        setCompany(data);
      } catch (err: any) {
        setError(err.message || 'Error fetching company profile');
      } finally {
        setLoading(false);
      }
    };
    fetchCompany();
  }, []);

  if (loading) {
    return <div className="flex items-center gap-2 text-blue-600"><Loader className="animate-spin" /> Loading company profile...</div>;
  }
  if (error) {
    return <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">{error}</div>;
  }
  if (!company) {
    return <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg text-yellow-700">No company profile found.</div>;
  }

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-bold text-slate-900 border-b pb-4">Company Profile</h3>
      <div className="grid grid-cols-2 gap-6">
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-500 uppercase">Company Name</label>
          <input type="text" value={company.company_name || ''} readOnly className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm font-medium outline-none" />
        </div>
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-500 uppercase">Contact No</label>
          <input type="text" value={company.contact_no || ''} readOnly className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm font-medium outline-none" />
        </div>
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-500 uppercase">Email</label>
          <input type="text" value={company.email || ''} readOnly className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm font-medium outline-none" />
        </div>
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-500 uppercase">Registration No</label>
          <input type="text" value={company.reg_no || ''} readOnly className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm font-medium outline-none" />
        </div>
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-500 uppercase">Financial Year Start Month</label>
          <input type="text" value={company.financial_year_start_month || ''} readOnly className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm font-medium outline-none" />
        </div>
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-500 uppercase">NIF No</label>
          <input type="text" value={company.nif_no || ''} readOnly className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm font-medium outline-none" />
        </div>
        {/* Add more fields as needed */}
        <div className="col-span-2 space-y-2">
          <label className="text-xs font-bold text-slate-500 uppercase">Company Logo</label>
          {company.company_logo ? (
            <img src={company.company_logo} alt="Company Logo" className="h-16" />
          ) : (
            <span className="text-slate-400">No logo uploaded</span>
          )}
        </div>
      </div>
      {/* Approval flags and other info can be shown below as needed */}
      <div className="flex justify-end pt-4">
        <button className="px-6 py-2 bg-blue-600 text-white font-bold rounded hover:bg-blue-700 transition-all flex items-center gap-2" disabled>
          <Check className="w-4 h-4" /> Save Changes
        </button>
      </div>
    </div>
  );
};

export default GeneralInfoSettings;
