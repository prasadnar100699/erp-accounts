// frontend/src/lib/agentExpenseAccountingApi.ts

import api from "./api";

export async function createAgentExpenseVoucher(
  paymentWaitingId: number
) {
  const fiscalPeriodId = localStorage.getItem(
    "current_fiscal_period_id"
  );
  const user = JSON.parse(
    localStorage.getItem("user") || "{}"
  );

  const response = await api.post(
    `/agent-invoices/${paymentWaitingId}/create-voucher`,
    {},
    {
      params: {
        fiscal_period_id: fiscalPeriodId,
        user_id: user.id,
      },
    }
  );

  return response.data;
}

export async function getAgentExpenseAccountingPreview(
  paymentWaitingId: number
) {
  const fiscalPeriodId = localStorage.getItem(
    "current_fiscal_period_id"
  );

  const response = await api.get(
    `/agent-invoices/${paymentWaitingId}/accounting-preview`,
    {
      params: {
        fiscal_period_id: fiscalPeriodId,
      },
    }
  );

  return response.data;
}

export async function postAgentExpenseVoucher(
  voucherNumber: string
) {
  const fiscalPeriodId = localStorage.getItem(
    "current_fiscal_period_id"
  );

  const response = await api.post(
    `/accounting/vouchers/${voucherNumber}/post`,
    {},
    {
      params: {
        fiscal_period_id: fiscalPeriodId,
      },
    }
  );

  return response.data;
}