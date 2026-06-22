import api from "./api";

export async function fetchPaymentWaitingList() {
  const res = await api.get("/payment-waiting-list/");
  return res.data;
}
