// src/features/ar/ReceiptPreviewModal.tsx
import React, { useState, useEffect } from 'react';
import { X, Download, RefreshCw, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { getApiBaseUrl } from '@/lib/apiConfig';

interface Props {
  receipt: {
    receipt_id: number | string;
    receipt_no: string;
    client_name: string;
    // ... other fields you might use
  };
  onClose: () => void;
}

export default function ReceiptPreviewModal({ receipt, onClose }: Props) {
  const [reloadKey, setReloadKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  // Base URL without query params
  const baseUrl = `${getApiBaseUrl()}/ar/receipts/${receipt.receipt_id}/pdf`;

  // Preview URL (inline + cache buster)
  const previewParams = new URLSearchParams({
    disposition: 'inline',
    v: reloadKey.toString(),
  });
  const previewUrl = `${baseUrl}?${previewParams.toString()}`;

  // Download URL (attachment, no cache buster needed)
  const downloadParams = new URLSearchParams({
    disposition: 'attachment',
  });
  const downloadUrl = `${baseUrl}?${downloadParams.toString()}`;

  // Auto-reload when receipt changes
  useEffect(() => {
    setReloadKey((prev) => prev + 1);
    setIsLoading(true);
    setHasError(false);
  }, [receipt.receipt_id]);

  const handleReload = () => {
    setReloadKey((prev) => prev + 1);
    setIsLoading(true);
    setHasError(false);
    toast.success('Preview refreshed');
  };

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = `Receipt_${receipt.receipt_no.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Receipt downloaded successfully');
  };

  const handleIframeLoad = () => {
    setIsLoading(false);
  };

  const handleIframeError = () => {
    setIsLoading(false);
    setHasError(true);
    toast.error('Failed to load receipt preview');
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[100] p-2">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[60vw] max-h-[98vh] flex flex-col overflow-hidden border border-gray-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b px-6 py-4 bg-gradient-to-r from-indigo-50 to-blue-50">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Receipt Voucher Preview</h2>
            <p className="text-sm text-gray-600 mt-0.5">
              {receipt.receipt_no} • {receipt.client_name || 'Customer'}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={handleReload}
              disabled={isLoading}
              className={`flex items-center gap-2 px-4 py-2 text-white rounded-lg transition font-medium shadow-sm ${
                isLoading
                  ? 'bg-green-400 cursor-not-allowed'
                  : 'bg-green-600 hover:bg-green-700'
              }`}
            >
              {isLoading ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <RefreshCw size={18} />
              )}
              Reload Preview
            </button>

            <button
              onClick={handleDownload}
              className="flex items-center gap-2 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition font-medium shadow-sm"
            >
              <Download size={18} />
              Download PDF
            </button>

            <button
              onClick={onClose}
              className="text-gray-600 hover:text-gray-800 p-2 rounded-full hover:bg-gray-100 transition"
              aria-label="Close preview"
            >
              <X size={28} />
            </button>
          </div>
        </div>

        {/* PDF Viewer Area */}
        <div className="flex-1 bg-gray-50 p-0 overflow-hidden relative flex flex-col">
          <div className="flex-1 w-full h-full border border-gray-300 rounded-xl overflow-hidden shadow-inner bg-white flex flex-col">
            {isLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/70 z-10">
                <div className="flex flex-col items-center gap-3">
                  <Loader2 size={48} className="animate-spin text-indigo-600" />
                  <p className="text-gray-600 font-medium">Loading receipt...</p>
                </div>
              </div>
            )}

            {hasError ? (
              <div className="h-full flex flex-col items-center justify-center text-red-600 p-8 text-center">
                <X size={64} className="mb-4 opacity-80" />
                <h3 className="text-xl font-semibold mb-2">Failed to load preview</h3>
                <p className="mb-6 max-w-md">
                  The PDF could not be displayed. Try reloading or downloading directly.
                </p>
                <button
                  onClick={handleReload}
                  className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition"
                >
                  Try Again
                </button>
              </div>
            ) : (
              <iframe
                key={reloadKey}
                src={previewUrl}
                className="w-full h-full min-h-[700px]"
                title={`Receipt Voucher - ${receipt.receipt_no}`}
                onLoad={handleIframeLoad}
                onError={handleIframeError}
                allowFullScreen
              />
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 text-center text-xs text-gray-500 border-t bg-gray-50">
          This is a computer-generated receipt • No signature required • 
          Changes will appear after reload
        </div>
      </div>
    </div>
  );
}