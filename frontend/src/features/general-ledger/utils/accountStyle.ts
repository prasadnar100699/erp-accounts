// frontend/src/features/general-ledger/utils/accountStyle.ts
import React from 'react';
import {
  FileText,
  Landmark,
  Wallet,
  TrendingUp,
  TrendingDown,
  Scale,
} from 'lucide-react';

export const getAccountTypeStyle = (
  accountType: string,
): { icon: React.ElementType; color: string; bg: string } => {
  const t = accountType?.toUpperCase();
  if (t === 'ASSET')
    return { icon: Landmark, color: 'text-blue-600', bg: 'bg-blue-50' };
  if (t === 'LIABILITY')
    return { icon: Scale, color: 'text-red-600', bg: 'bg-red-50' };
  if (t === 'EQUITY')
    return { icon: Wallet, color: 'text-emerald-600', bg: 'bg-emerald-50' };
  if (t === 'INCOME')
    return { icon: TrendingUp, color: 'text-green-600', bg: 'bg-green-50' };
  if (t === 'EXPENSE')
    return { icon: TrendingDown, color: 'text-orange-600', bg: 'bg-orange-50' };
  return { icon: FileText, color: 'text-slate-500', bg: 'bg-slate-100' };
};
