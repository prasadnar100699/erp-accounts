// frontend/src/components/ap/CompletePaymentModal.tsx
import React, { useState, useEffect, useRef } from 'react';
import { X, AlertCircle, CheckCircle, Upload } from 'lucide-react';
import api from '@/lib/api';
import { parseApiError } from '@/lib/apiError';
import { todayYmd } from '@/lib/dateFormat';
import { formatCurrency } from '@/lib/currencyFormatting';

/**
 * The /ap/payments/:id/complete DTO is unconfirmed for `payment_date`.
 * The old modal collected it but never sent it. Flip to true ONLY after the backend
 * DTO accepts it (a whitelisting ValidationPipe may reject unknown fields with 400).
 */
const SEND_PAYMENT_DATE = false;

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

const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const MAX_BYTES = 10 * 1024 * 1024;

export const CompletePaymentModal: React.FC<CompletePaymentModalProps> = ({
  payment,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    reference_no: '',
    payment_date: todayYmd(),
    remarks: '',
  });
  const [confirmed, setConfirmed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadedPath, setUploadedPath] = useState<string | null>(null);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  // Synchronous guard: state updates are async, so a fast double click could still fire twice.
  const inFlight = useRef(false);

  useEffect(() => {
    if (isOpen && payment) {
      setFormData({ reference_no: '', payment_date: todayYmd(), remarks: '' });
      setConfirmed(false);
      setError(null);
      setUploadedFile(null);
      setFileName('');
      setUploadProgress(0);
      setUploadedPath(null);
      setShowConfirmDialog(false);
      inFlight.current = false;
    }
  }, [isOpen, payment]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      e.target.value = '';
      setUploadedFile(null);
      setFileName('');
      setUploadedPath(null);
      setUploadProgress(0);
      setError('Only PDF, JPG, PNG allowed');
      return;
    }
    if (file.size > MAX_BYTES) {
      e.target.value = '';
      setUploadedFile(null);
      setFileName('');
      setUploadedPath(null);
      setUploadProgress(0);
      setError('Max 10 MB');
      return;
    }

    setUploadedFile(file);
    setFileName(file.name);
    setError(null);
    setUploadedPath(null);
    setUploadProgress(0);
  };

  // Goes through the shared axios instance so the auth interceptor applies
  // (the previous raw XMLHttpRequest sent no Authorization header).
  const uploadFile = async (): Promise<string> => {
    if (!uploadedFile || !payment) throw new Error('No file or payment');

    const body = new FormData();
    body.append('file', uploadedFile);

    setUploading(true);
    setUploadProgress(0);
    try {
      const res = await api.post(`/ap/payments/${payment.id}/upload-proof`, body, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
        },
      });
      const path = res.data?.path || res.data?.file_path || res.data?.url;
      if (!path) throw new Error('No file path returned from server');
      return path;
    } finally {
      setUploading(false);
    }
  };

  const doSubmit = async () => {
    if (!payment || inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setSubmitting(true);
    try {
      // Reuse an already-uploaded proof on retry so a failed /complete doesn't re-upload.
      let proofPath = uploadedPath;
      if (!proofPath) {
        proofPath = await uploadFile();
        setUploadedPath(proofPath);
      }

      await api.post(`/ap/payments/${payment.id}/complete`, {
        reference_no: formData.reference_no.trim(),
        proof_file_path: proofPath,
        remarks: formData.remarks.trim() || null,
        ...(SEND_PAYMENT_DATE ? { payment_date: formData.payment_date } : {}),
      });

      setShowSuccess(true);
      onSuccess();
      setTimeout(() => {
        setShowSuccess(false);
        onClose();
      }, 1800);
    } catch (err) {
      setError(parseApiError(err, 'Failed to process payment'));
      console.error(err);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
      setUploading(false);
      setShowConfirmDialog(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payment) return;
    if (!formData.reference_no.trim()) return setError('Reference number required');
    if (!uploadedFile) return setError('Proof document required');
    if (!confirmed) return setError('Confirmation required');
    setError(null);
    setShowConfirmDialog(true);
  };

  const isBusy = uploading || submitting;

  if (!isOpen || !payment) return null;

  const invoice = payment.invoice_number || payment.ref || '—';
  const amount = payment.amount_need_to_pay ?? payment.requested_payment_amount ?? 0;
  const amountStr = formatCurrency(amount, { currencyCode: payment.currency });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div className="w-full max-w-2xl bg-white rounded-xl shadow-2xl overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-7 py-4 border-b flex items-center justify-between bg-gradient-to-r from-slate-50 to-slate-100">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">Complete Payment</h2>
            <p className="text-xs text-slate-500 mt-1">
              <span className="font-mono font-semibold text-blue-700">{invoice}</span> •{' '}
              <span className="font-semibold">{amountStr}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={isBusy}
            className="p-2 rounded-full hover:bg-slate-200 disabled:opacity-50"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {showSuccess && (
          <div className="mx-7 mt-5 mb-2 p-4 bg-green-50 border border-green-200 rounded flex items-center gap-2 text-base text-green-800 font-semibold shadow">
            <CheckCircle size={20} />
            Payment submitted successfully!
          </div>
        )}

        {error && (
          <div className="mx-7 mt-5 mb-2 p-3 bg-red-50 border border-red-200 rounded flex items-center gap-2 text-sm text-red-800">
            <AlertCircle size={16} />
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-7 space-y-6">
          <div className="space-y-5">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Bank Reference No <span className="text-red-500">*</span>
                <span className="text-xs text-slate-500 ml-1.5">(UTR/SWIFT/LC)</span>
              </label>
              <input
                required
                value={formData.reference_no}
                onChange={(e) => setFormData({ ...formData, reference_no: e.target.value })}
                placeholder="e.g. UTR20240215ABC123456"
                className="w-full px-4 py-2 text-base border rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-500"
                disabled={isBusy}
              />
            </div>

            <div className="grid grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  Payment Date <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  type="date"
                  max={todayYmd()}
                  value={formData.payment_date}
                  onChange={(e) => setFormData({ ...formData, payment_date: e.target.value })}
                  className="w-full px-4 py-2 text-base border rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-500"
                  disabled={isBusy}
                />
                {!SEND_PAYMENT_DATE && (
                  <p className="mt-1 text-[11px] text-slate-400">
                    Shown for the record; not yet submitted to the server.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  Proof Document <span className="text-red-500">*</span>
                </label>
                <label
                  className={`flex flex-col items-center justify-center h-24 border-2 border-dashed rounded-lg cursor-pointer text-base transition-colors relative overflow-hidden ${
                    fileName
                      ? uploadedPath
                        ? 'border-green-500 bg-green-50/50'
                        : 'border-amber-500 bg-amber-50/50'
                      : 'border-slate-300 hover:border-blue-400'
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
                  <span className="text-slate-600 truncate max-w-[90%]">
                    {fileName || 'Select file (≤10MB)'}
                  </span>
                  {uploading && uploadProgress > 0 && uploadProgress < 100 && (
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-gray-200">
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
                  <p className="mt-1 text-xs text-green-600">✓ Uploaded successfully</p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Narration</label>
              <textarea
                value={formData.remarks}
                onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                placeholder="Optional..."
                rows={2}
                className="w-full px-4 py-2 text-base border rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-500"
                disabled={isBusy}
              />
            </div>
          </div>

          <div className="flex items-start gap-3 py-3 px-4 bg-blue-50/60 rounded-lg border border-blue-100">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              disabled={isBusy}
              className="mt-1 h-5 w-5 text-blue-600 rounded border-slate-300"
            />
            <span className="text-base text-slate-700">
              I confirm payment of <strong>{amountStr} {payment.currency}</strong> was executed.
            </span>
          </div>

          <div className="flex justify-end gap-4 pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="px-5 py-2 text-base border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 font-semibold"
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
                  Confirm &amp; Save
                </>
              )}
            </button>
          </div>
        </form>

        {showConfirmDialog && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40">
            <div className="bg-white rounded-xl shadow-2xl border border-slate-200 p-8 max-w-sm w-full flex flex-col items-center">
              <AlertCircle size={36} className="text-amber-500 mb-3" />
              <div className="text-lg font-bold mb-2 text-slate-900">Are you sure?</div>
              <div className="text-base text-slate-600 mb-6 text-center">
                Do you want to submit this payment? This action cannot be undone.
              </div>
              <div className="flex gap-4 w-full justify-center">
                <button
                  onClick={() => setShowConfirmDialog(false)}
                  className="px-5 py-2 rounded-lg border border-slate-300 bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200 transition-colors"
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  onClick={doSubmit}
                  className="px-7 py-2 rounded-lg bg-blue-600 text-white font-bold hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-60"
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