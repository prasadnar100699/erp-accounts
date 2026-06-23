// frontend/src/components/ap/CompletePaymentModal.tsx
import React, { useState, useEffect } from 'react';
import { X, AlertCircle, CheckCircle, Download, Upload } from 'lucide-react';
import api from '@/lib/api'; // assume this is axios instance
import { getApiBaseUrl } from '@/lib/apiConfig';

interface Payment {
  id: number;
  ref?: string;
  invoice_number?: string;
  supplier_name: string;
  amount_need_to_pay?: number;
  requested_payment_amount?: number;
  currency: string;
  slip_path?: string;
}

interface CompletePaymentModalProps {
  payment: Payment | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const CompletePaymentModal: React.FC<CompletePaymentModalProps> = ({
  payment,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    reference_no: '',
    payment_date: new Date().toISOString().split('T')[0],
    remarks: '',
  });
  const [confirmed, setConfirmed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadedPath, setUploadedPath] = useState<string | null>(null);

  // Confirmation and success state
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  useEffect(() => {
    if (isOpen && payment) {
      setFormData({ reference_no: '', payment_date: new Date().toISOString().split('T')[0], remarks: '' });
      setConfirmed(false);
      setError(null);
      setUploadedFile(null);
      setFileName('');
      setUploadProgress(0);
      setUploadedPath(null);
    }
  }, [isOpen, payment]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) {
      setError('Only PDF, JPG, PNG allowed');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Max 10 MB');
      return;
    }

    setUploadedFile(file);
    setFileName(file.name);
    setError(null);
    setUploadedPath(null); // reset previous upload
    setUploadProgress(0);
  };

  const uploadFile = (): Promise<string> => {
    if (!uploadedFile || !payment) return Promise.reject('No file or payment');

    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('file', uploadedFile);

      const xhr = new XMLHttpRequest();
      // Fixed: Use correct API endpoint with v1 prefix and payment_id in path
      xhr.open('POST', `${getApiBaseUrl()}/ap/payments/${payment.id}/upload-proof`);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.round((event.loaded / event.total) * 100);
          setUploadProgress(percent);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const response = JSON.parse(xhr.responseText);
            const path = response.path || response.file_path || response.url;
            if (path) {
              resolve(path);
            } else {
              reject(new Error('No file path returned from server'));
            }
          } catch (err) {
            reject(new Error('Invalid upload response'));
          }
        } else {
          reject(new Error(`Upload failed: ${xhr.status} ${xhr.statusText}`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error during upload'));
      setUploading(true);
      xhr.send(formData);
    });
  };


  // Handles the actual submission after confirmation
  const doSubmit = async () => {
    if (!payment) return;
    setError(null);
    setSubmitting(true);
    try {
      // Step 1: Upload file if not already uploaded
      let proofPath = uploadedPath;
      if (!proofPath) {
        proofPath = await uploadFile();
        setUploadedPath(proofPath);
      }
      // Step 2: Submit payment completion
      await api.post(`/ap/payments/${payment.id}/complete`, {
        reference_no: formData.reference_no.trim(),
        proof_file_path: proofPath,
        remarks: formData.remarks.trim() || null,
      });
      setShowSuccess(true);
      onSuccess();
      setTimeout(() => {
        setShowSuccess(false);
        onClose();
      }, 1800);
    } catch (err: any) {
      setError(err.message || err.response?.data?.detail || 'Failed to process payment');
      console.error(err);
    } finally {
      setSubmitting(false);
      setUploading(false);
      setShowConfirmDialog(false);
    }
  };

  // Handles form validation and triggers confirmation dialog
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payment) return;
    if (!formData.reference_no.trim()) {
      setError('Reference number required');
      return;
    }
    if (!uploadedFile) {
      setError('Proof document required');
      return;
    }
    if (!confirmed) {
      setError('Confirmation required');
      return;
    }
    setError(null);
    setShowConfirmDialog(true);
  };

  const isBusy = uploading || submitting;


  if (!isOpen || !payment) return null;

  const invoice = payment.invoice_number || payment.ref || '—';
  const amount = payment.amount_need_to_pay ?? payment.requested_payment_amount ?? 0;
  const amountStr = amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-xl shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
        {/* Header */}
        <div className="px-7 py-4 border-b dark:border-slate-700 flex items-center justify-between bg-gradient-to-r from-slate-50 to-slate-100 dark:from-slate-800/60 dark:to-slate-900/40">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Complete Payment</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">{invoice}</span> • <span className="font-semibold">{amountStr} {payment.currency}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={isBusy}
            className="p-2 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Success message */}
        {showSuccess && (
          <div className="mx-7 mt-5 mb-2 p-4 bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 rounded flex items-center gap-2 text-base text-green-800 dark:text-green-300 font-semibold shadow">
            <CheckCircle size={20} />
            Payment submitted successfully!
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="mx-7 mt-5 mb-2 p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded flex items-center gap-2 text-sm text-red-800 dark:text-red-300">
            <AlertCircle size={16} />
            {error}
          </div>
        )}

        {/* Main Form */}
        <form onSubmit={handleSubmit} className="p-7 space-y-6">
          <div className="space-y-5">
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Bank Reference No <span className="text-red-500">*</span>
                <span className="text-xs text-slate-500 ml-1.5">(UTR/SWIFT/LC)</span>
              </label>
              <input
                required
                value={formData.reference_no}
                onChange={e => setFormData({ ...formData, reference_no: e.target.value })}
                placeholder="e.g. UTR20240215ABC123456"
                className="w-full px-4 py-2 text-base border rounded-lg dark:bg-slate-800 dark:border-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-500"
                disabled={isBusy}
              />
            </div>

            <div className="grid grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Payment Date <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  type="date"
                  value={formData.payment_date}
                  onChange={e => setFormData({ ...formData, payment_date: e.target.value })}
                  className="w-full px-4 py-2 text-base border rounded-lg dark:bg-slate-800 dark:border-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-500"
                  disabled={isBusy}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Proof Document <span className="text-red-500">*</span>
                </label>
                <label
                  className={`flex flex-col items-center justify-center h-24 border-2 border-dashed rounded-lg cursor-pointer text-base transition-colors relative overflow-hidden ${
                    fileName
                      ? uploadedPath
                        ? 'border-green-500 bg-green-50/50 dark:bg-green-950/30'
                        : 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/30'
                      : 'border-slate-300 hover:border-blue-400 dark:border-slate-600 dark:hover:border-blue-500'
                  }`}
                >
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={handleFileChange}
                    className="hidden"
                    disabled={isBusy}
                  />
                  <Upload size={22} className="text-slate-400 mb-1" />
                  <span className="text-slate-600 dark:text-slate-300 truncate max-w-[90%]">
                    {fileName || 'Select file (≤10MB)'}
                  </span>
                  {/* Progress bar */}
                  {uploading && uploadProgress > 0 && uploadProgress < 100 && (
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-gray-200 dark:bg-gray-700">
                      <div
                        className="h-full bg-blue-600 transition-all duration-300"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  )}
                </label>
                {fileName && !uploadedPath && !uploading && (
                  <p className="mt-1 text-xs text-slate-500">Ready to upload on submit</p>
                )}
                {uploadedPath && (
                  <p className="mt-1 text-xs text-green-600 dark:text-green-400">✓ Uploaded successfully</p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">Narration</label>
              <textarea
                value={formData.remarks}
                onChange={e => setFormData({ ...formData, remarks: e.target.value })}
                placeholder="Optional..."
                rows={2}
                className="w-full px-4 py-2 text-base border rounded-lg dark:bg-slate-800 dark:border-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-500"
                disabled={isBusy}
              />
            </div>
          </div>

          <div className="flex items-start gap-3 py-3 px-4 bg-blue-50/60 dark:bg-blue-950/20 rounded-lg border border-blue-100 dark:border-blue-900/40">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={e => setConfirmed(e.target.checked)}
              disabled={isBusy}
              className="mt-1 h-5 w-5 text-blue-600 rounded border-slate-300"
            />
            <span className="text-base text-slate-700 dark:text-slate-200">
              I confirm payment of <strong>{amountStr} {payment.currency}</strong> was executed.
            </span>
          </div>

          <div className="flex justify-end gap-4 pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="px-5 py-2 text-base border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy || !confirmed || !fileName}
              className="px-7 py-2 text-base font-bold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-slate-400 flex items-center gap-2 min-w-[160px] justify-center shadow-sm transition-colors"
            >
              {uploading ? (
                <>
                  <div className="h-5 w-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Uploading {uploadProgress}%
                </>
              ) : submitting ? (
                <>
                  <div className="h-5 w-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <CheckCircle size={18} />
                  Confirm & Save
                </>
              )}
            </button>
          </div>
        </form>

        {/* Confirmation Dialog */}
        {showConfirmDialog && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/40">
            <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 p-8 max-w-sm w-full flex flex-col items-center">
              <AlertCircle size={36} className="text-amber-500 mb-3" />
              <div className="text-lg font-bold mb-2 text-slate-900 dark:text-slate-100">Are you sure?</div>
              <div className="text-base text-slate-600 dark:text-slate-300 mb-6 text-center">Do you want to submit this payment? This action cannot be undone.</div>
              <div className="flex gap-4 w-full justify-center">
                <button
                  onClick={() => setShowConfirmDialog(false)}
                  className="px-5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  onClick={doSubmit}
                  className="px-7 py-2 rounded-lg bg-blue-600 text-white font-bold hover:bg-blue-700 transition-colors shadow-sm"
                  disabled={submitting}
                >
                  Yes, Submit
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CompletePaymentModal;