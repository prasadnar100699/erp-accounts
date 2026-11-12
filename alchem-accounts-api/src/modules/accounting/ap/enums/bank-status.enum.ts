export enum BankStatus {
  PENDING = 'PENDING',
  OVP_SENT = 'OVP_SENT',
  BANK_PROCESSING = 'BANK_PROCESSING',
  ACCEPTED = 'ACCEPTED',
  REJECTED_FROM_BANK = 'REJECTED_FROM_BANK',
}

export const BANK_STATUS_TRANSITIONS: Record<BankStatus, BankStatus[]> = {
  [BankStatus.PENDING]: [BankStatus.OVP_SENT],
  [BankStatus.OVP_SENT]: [BankStatus.BANK_PROCESSING, BankStatus.REJECTED_FROM_BANK],
  [BankStatus.BANK_PROCESSING]: [BankStatus.ACCEPTED, BankStatus.REJECTED_FROM_BANK],
  [BankStatus.ACCEPTED]: [],
  // retry only via an authorized action with a reason
  [BankStatus.REJECTED_FROM_BANK]: [BankStatus.PENDING],
};

export const canTransition = (from: BankStatus, to: BankStatus) =>
  BANK_STATUS_TRANSITIONS[from]?.includes(to) ?? false;