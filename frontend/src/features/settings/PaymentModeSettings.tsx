import { useEffect, useState } from "react";
import { Plus, Trash2, Edit2, AlertCircle, CheckCircle, CreditCard, DollarSign } from "lucide-react";
import api from "../../lib/api";

interface PaymentMode {
  id: number;
  name: string;
  description: string;
}

export default function PaymentModeSettings() {
  const [modes, setModes] = useState<PaymentMode[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const fetchModes = async () => {
    setLoading(true);
    try {
      const res = await api.get("/payment-modes");
      setModes(res.data || []);
      setError("");
    } catch (err: any) {
      setError("Failed to load payment modes");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchModes();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Mode name is required");
      return;
    }

    setLoading(true);
    setError("");
    try {
      await api.post("/payment-modes", { name: name.trim(), description: description.trim() });
      
      setSuccess("Payment mode added successfully!");
      setName("");
      setDescription("");
      fetchModes();

      setTimeout(() => setSuccess(""), 3000);
    } catch (err: any) {
      setError(err.response?.data?.detail || "Failed to add payment mode");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to delete this payment mode?")) return;

    try {
      await api.delete(`/payment-modes/${id}`);
      setSuccess("Payment mode deleted successfully!");
      fetchModes();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err: any) {
      setError("Failed to delete payment mode");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-slate-900">Payment Modes</h2>
          <p className="text-slate-600 text-sm mt-1">Manage and configure payment methods used in transactions</p>
        </div>
        <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3">
          <p className="text-xs text-slate-600 font-medium">Total Modes</p>
          <p className="text-lg font-bold text-blue-600 mt-1">{modes.length}</p>
        </div>
      </div>

      {/* Success / Error Messages */}
      {success && (
        <div className="flex items-start gap-3 p-4 bg-green-50 border border-green-200 rounded-lg text-green-800 animate-in slide-in-from-top-2">
          <CheckCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
          <span className="text-sm">{success}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-lg text-red-800">
          <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
          <span className="text-sm">{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Add New Payment Mode Form */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-lg border border-slate-200 shadow-sm hover:shadow-md transition-shadow duration-200 p-6 sticky top-6">
            <h3 className="text-base font-semibold text-slate-900 mb-5 flex items-center gap-2">
              <div className="bg-blue-100 p-2 rounded-lg">
                <Plus className="w-4 h-4 text-blue-600" />
              </div>
              New Payment Mode
            </h3>

            <form onSubmit={handleAdd} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2 uppercase tracking-wider">
                  Mode Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm transition-all duration-200"
                  placeholder="e.g. Net Banking"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2 uppercase tracking-wider">Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm resize-none transition-all duration-200"
                  placeholder="Brief description..."
                />
              </div>

              <button
                type="submit"
                disabled={loading || !name.trim()}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white font-semibold rounded-lg transition-all duration-200 flex items-center justify-center gap-2 text-sm active:scale-95"
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Adding...
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    Add Mode
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Payment Modes List */}
        <div className="lg:col-span-2">
          <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
            {/* List Header */}
            <div className="px-6 py-4 border-b border-slate-200 bg-gradient-to-r from-slate-50 to-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="bg-blue-100 p-2 rounded-lg">
                  <CreditCard className="w-4 h-4 text-blue-600" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Payment Modes</h3>
                  <p className="text-xs text-slate-500 mt-0.5">All configured payment methods</p>
                </div>
              </div>
            </div>

            {/* List Content */}
            {loading && modes.length === 0 ? (
              <div className="py-12 text-center">
                <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-sm text-slate-500">Loading payment modes...</p>
              </div>
            ) : modes.length === 0 ? (
              <div className="py-12 text-center px-6">
                <div className="bg-slate-50 w-12 h-12 rounded-lg flex items-center justify-center mx-auto mb-3">
                  <DollarSign className="w-6 h-6 text-slate-300" />
                </div>
                <p className="text-sm font-medium text-slate-700 mb-1">No payment modes added</p>
                <p className="text-xs text-slate-500">Create your first payment mode to get started</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {modes.map((mode, idx) => (
                  <div
                    key={mode.id}
                    className="px-6 py-4 hover:bg-slate-50 transition-colors duration-150 flex items-start justify-between group"
                  >
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-1">
                        <span className="text-xs font-semibold text-slate-400 bg-slate-100 px-2.5 py-1 rounded">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <h4 className="text-sm font-semibold text-slate-900">
                          {mode.name}
                        </h4>
                      </div>
                      {mode.description && (
                        <p className="text-xs text-slate-500 ml-11">
                          {mode.description}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 ml-4 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                      <button
                        onClick={() => {/* Add edit logic later */}}
                        className="p-2 hover:bg-blue-50 text-slate-400 hover:text-blue-600 rounded-lg transition-all duration-200"
                        title="Edit"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        onClick={() => handleDelete(mode.id)}
                        className="p-2 hover:bg-red-50 text-slate-400 hover:text-red-600 rounded-lg transition-all duration-200"
                        title="Delete"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}