// frontend/src/services/profitLossApi.ts
import api from '@/lib/api';

export const getProfitLoss = async (params: {
  from_date: string;
  to_date: string;
  company_id: number;
}) => {

  const response = await api.get('/trial-balance/profit-loss/', {
    params
  });

  return response.data;
};