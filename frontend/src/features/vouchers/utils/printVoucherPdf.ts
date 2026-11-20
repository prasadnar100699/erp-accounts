import api from '@/lib/api';
import { message } from 'antd';

/** Fetches the voucher PDF (auth header included) and opens it in a new tab. */
export async function printVoucherPdf(journalId: number): Promise<void> {
  // Open the tab synchronously so pop-up blockers allow it, then point it at the blob.
  const win = window.open('', '_blank');
  if (!win) {
    message.error('Please allow pop-ups to print');
    return;
  }
  try {
    const res = await api.get(`/journals/${journalId}/print`, { responseType: 'blob' });
    const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
    win.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err: any) {
    win.close();
    message.error('Failed to generate voucher PDF');
    console.error('Voucher print error:', err);
  }
}