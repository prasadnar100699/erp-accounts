// frontend/src/features/ap/AddPaymentModal.tsx
import { useState, useEffect } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, MenuItem, Snackbar, Alert, DialogContentText, Box, Typography, Divider } from '@mui/material';
import { AccountBalance, Receipt, MonetizationOn, CheckCircle, ErrorOutline } from '@mui/icons-material';
import { getBanksForInvoice } from '../../lib/api';

interface AddPaymentModalProps {
  open: boolean;
  onClose: () => void;
  supplier: {
    supplier_key: string;
    supplier_name: string;
  };
  invoice: {
    invoice_number: string;
    total_amount: number;
    remaining_amount: number;
    bank_key?: number | string;
    bank_name?: string;
  };
  onSubmit: (amount: number, remark: string, bank_id?: number | null) => void;
}

export default function AddPaymentModal({ open, onClose, supplier, invoice, onSubmit }: AddPaymentModalProps) {
  const [amount, setAmount] = useState(invoice.remaining_amount);
  const [remark, setRemark] = useState('');
  const [error, setError] = useState('');
  const [banks, setBanks] = useState<{ bank_id: number; bank_name: string; branch_name?: string }[]>([]);
  const [selectedBankId, setSelectedBankId] = useState<number | ''>('');
  // Confirmation and success state
  const [showConfirm, setShowConfirm] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  const handleSubmit = () => {
    if (amount <= 0 || amount > invoice.remaining_amount) {
      setError('Enter a valid amount to pay.');
      return;
    }
    setError('');
    setShowConfirm(true);
  };

  // Called after confirmation
  const handleConfirmSubmit = () => {
    setShowConfirm(false);
    onSubmit(amount, remark, selectedBankId === '' ? null : selectedBankId);
    setShowSuccess(true);
  };

  useEffect(() => {
    let mounted = true;
    if (!invoice.invoice_number) return;
    getBanksForInvoice(invoice.invoice_number)
      .then(res => {
        if (!mounted) return;
        // New backend response: { banks: [...], company_bank_details: {...} }
        const banksData = res.data?.banks || [];
        setBanks(banksData);
        // Auto-select bank marked as selected from backend
        const selectedBank = banksData.find((b: any) => b.selected);
        if (selectedBank) {
          setSelectedBankId(selectedBank.bank_id);
        } else if (banksData.length === 1) {
          setSelectedBankId(banksData[0].bank_id);
        } else if (banksData.length > 1) {
          const invoiceBankKey = invoice.bank_key;
          const found = invoiceBankKey ? banksData.find((b: any) => b.bank_id === invoiceBankKey || b.bank_id === Number(invoiceBankKey)) : null;
          if (found) {
            setSelectedBankId(found.bank_id);
          } else if (invoice.bank_name) {
            // Fallback: try to select by bank name if only one matches
            const byName = banksData.filter((b: any) => b.bank_name === invoice.bank_name);
            if (byName.length === 1) {
              setSelectedBankId(byName[0].bank_id);
            } else {
              setSelectedBankId('');
            }
          } else {
            setSelectedBankId('');
          }
        } else {
          setSelectedBankId('');
        }
        // Optionally: show company_bank_details info if needed (not shown in dropdown, but can be used for display)
        // You can add a section to display these details if desired.
      })
      .catch((err) => {
        setBanks([]);
        setSelectedBankId('');
      });
    return () => { mounted = false; };
  }, [invoice]);

  return (
    <>
      <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth PaperProps={{ style: { borderRadius: 12, boxShadow: '0 8px 32px rgba(0,0,0,0.12)', background: '#fff' } }}>
        <Box sx={{ p: 0 }}>
          <DialogTitle sx={{ fontWeight: 700, fontSize: 22, color: '#222', pb: 0, pt: 3 }}>Add Payment</DialogTitle>
          <DialogContent sx={{ pt: 1, pb: 2 }}>
            <Box sx={{ background: '#f9fafb', borderRadius: 2, boxShadow: 'none', p: 2, mb: 2 }}>
              <Typography variant="subtitle2" sx={{ color: '#555', fontWeight: 600, fontSize: 13 }}>Supplier</Typography>
              <Typography variant="h6" sx={{ fontWeight: 600, color: '#222', mb: 1 }}>{supplier.supplier_name}</Typography>
              <Divider sx={{ my: 1 }} />
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
                <Typography variant="subtitle2" sx={{ color: '#555', fontWeight: 600, fontSize: 13 }}>Invoice #</Typography>
                <Typography variant="body2" sx={{ fontFamily: 'monospace', color: '#1976d2', fontWeight: 600, fontSize: 15, ml: 1 }}>{invoice.invoice_number}</Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 3, mt: 1 }}>
                <Typography variant="caption" sx={{ color: '#555', fontWeight: 500 }}>Total</Typography>
                <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 600, fontSize: 15 }}>{invoice.total_amount.toFixed(2)}</Typography>
                <Typography variant="caption" sx={{ color: '#555', fontWeight: 500 }}>Remaining</Typography>
                <Typography variant="body2" sx={{ fontFamily: 'monospace', color: '#1976d2', fontWeight: 600, fontSize: 15 }}>{invoice.remaining_amount.toFixed(2)}</Typography>
              </Box>
            </Box>
            <TextField
              label="Amount to Pay"
              type="text"
              value={amount.toFixed(2)}
              fullWidth
              error={!!error}
              helperText={error}
              inputProps={{ readOnly: true, style: { fontWeight: 600, fontSize: 18, color: '#222', textAlign: 'right' } }}
              sx={{ mt: 1, background: '#f9fafb', borderRadius: 2 }}
            />
            <TextField
              label="Select Bank"
              select
              value={selectedBankId}
              onChange={e => setSelectedBankId(e.target.value === '' ? '' : Number(e.target.value))}
              fullWidth
              sx={{ mt: 3, background: '#f9fafb', borderRadius: 2 }}
            >
              <MenuItem value="">-- Select Bank --</MenuItem>
              {banks.map(b => (
                <MenuItem key={b.bank_id} value={b.bank_id}>
                  {b.bank_name}{b.branch_name ? ` - ${b.branch_name}` : ''}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Narration"
              value={remark}
              onChange={e => setRemark(e.target.value)}
              fullWidth
              multiline
              minRows={2}
              sx={{ mt: 3, background: '#f9fafb', borderRadius: 2 }}
            />
          </DialogContent>
          <DialogActions sx={{ pb: 3, pr: 4, pt: 2 }}>
            <Button onClick={onClose} sx={{ fontWeight: 600, borderRadius: 8, px: 4, color: '#222', background: '#f3f4f6', boxShadow: 'none', ':hover': { background: '#e0e7ef' } }}>Cancel</Button>
            <Button onClick={handleSubmit} variant="contained" color="primary" sx={{ fontWeight: 700, borderRadius: 8, px: 5, fontSize: 16, boxShadow: 'none' }}>Submit</Button>
          </DialogActions>
        </Box>
      </Dialog>

      {/* Confirmation Dialog */}
      <Dialog open={showConfirm} onClose={() => setShowConfirm(false)} maxWidth="xs" fullWidth PaperProps={{ style: { borderRadius: 10 } }}>
        <Box sx={{ p: 3, textAlign: 'center' }}>
          <DialogTitle sx={{ fontWeight: 700, color: '#222', fontSize: 18, pb: 0 }}>Confirm Payment</DialogTitle>
          <DialogContentText sx={{ fontSize: 15, color: '#333', mb: 3, mt: 1 }}>
            Are you sure you want to submit this payment?
          </DialogContentText>
          <DialogActions sx={{ justifyContent: 'center', gap: 2, pb: 0 }}>
            <Button onClick={() => setShowConfirm(false)} sx={{ fontWeight: 600, borderRadius: 8, px: 4, color: '#222', background: '#f3f4f6', boxShadow: 'none', ':hover': { background: '#e0e7ef' } }}>Cancel</Button>
            <Button onClick={handleConfirmSubmit} variant="contained" color="primary" sx={{ fontWeight: 700, borderRadius: 8, px: 5, fontSize: 15, boxShadow: 'none' }}>Yes, Submit</Button>
          </DialogActions>
        </Box>
      </Dialog>

      {/* Success Snackbar */}
      <Snackbar open={showSuccess} autoHideDuration={2200} onClose={() => setShowSuccess(false)} anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        <Alert onClose={() => setShowSuccess(false)} severity="success" sx={{ width: '100%', fontWeight: 600, fontSize: 15, borderRadius: 2, background: '#e8f5e9', color: '#1b5e20' }}>
          Payment created successfully!
        </Alert>
      </Snackbar>
    </>
  );
}
