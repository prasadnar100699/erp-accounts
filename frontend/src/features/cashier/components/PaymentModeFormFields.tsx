import React from 'react';
import { Alert, Checkbox, DatePicker, Form, Input, Select, Typography } from 'antd';
import dayjs from 'dayjs';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import type { CashLedger, MappedBank, ReceiptMode } from '../api/cashierReceiptApi';

const { Text } = Typography;

interface Props {
  mode?: ReceiptMode;
  banks: MappedBank[];
  cashLedgers: CashLedger[];
  banksLoading?: boolean;
  /** Hide cash-ledger selection when the posting destination is fixed by the workflow. */
  showCashLedgerSelection?: boolean;
}

const money = (n?: number, currency?: string) =>
  formatCurrency(Math.abs(n ?? 0), { currencyCode: currency });

/**
 * Fields that depend on the payment mode category. Rules follow SOP FQA-1:
 *  - CASH    : optional cash ledger (only asked when there is more than one)
 *  - BANK    : receiving bank + UTR / OV reference (reconciled every morning)
 *  - WALLET  : IBB M-PLUS receipt / transaction reference
 *  - CHEQUE  : drawee bank, cheque no, cheque date + cashier verification tick
 */
export const PaymentModeFormFields: React.FC<Props> = ({
  mode,
  banks,
  cashLedgers,
  banksLoading,
  showCashLedgerSelection = true,
}) => {
  if (!mode) return null;

  if (mode.category === 'CASH') {
    if (!showCashLedgerSelection || cashLedgers.length <= 1) return null;
    return (
      <Form.Item
        name="ledgerAccountId"
        label="Cash ledger"
        rules={[{ required: true, message: 'Select the cash ledger' }]}
      >
        <Select
          showSearch
          optionFilterProp="label"
          placeholder="Select cash ledger"
          options={cashLedgers.map((l) => ({
            value: l.ledger_account_id,
            label: `${l.ledger_code} — ${l.ledger_name} (${money(l.balance, l.currency)})`,
          }))}
        />
      </Form.Item>
    );
  }

  if (mode.category === 'BANK') {
    return (
      <>
        <Form.Item
          name="bankId"
          label="Receiving bank account"
          rules={[{ required: true, message: 'Select the bank account that received the money' }]}
        >
          <Select
            showSearch
            loading={banksLoading}
            optionFilterProp="label"
            placeholder="Select bank account"
            notFoundContent="No bank account is mapped to a ledger"
            options={banks.map((b) => ({
              value: b.bank_id,
              label: b.ledger_code ? `${b.bank_name} — ${b.ledger_code}` : b.bank_name,
            }))}
          />
        </Form.Item>
        <Form.Item
          name="referenceNo"
          label={mode.code === 'OV' ? 'OV (Ordre de Virement) number' : 'UTR / bank transfer reference'}
          rules={[{ required: true, whitespace: true, message: 'Enter the bank reference' }]}
          extra="Used to match this receipt with the bank statement the next morning."
        >
          <Input maxLength={100} placeholder="e.g. OV-2026-004512" />
        </Form.Item>
      </>
    );
  }

  if (mode.category === 'WALLET') {
    return (
      <Form.Item
        name="referenceNo"
        label={`${mode.name} receipt / transaction reference`}
        rules={[{ required: true, whitespace: true, message: `Enter the ${mode.name} reference` }]}
        extra={`Attach the ${mode.name} receipt to the bill. The ledger is reconciled with the portal at end of day.`}
      >
        <Input maxLength={100} placeholder="e.g. IBB-TXN-554433" />
      </Form.Item>
    );
  }

  // CHEQUE
  return (
    <>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 12 }}
        message="Cheques are recorded as pending"
        description="Accounts approves the receipt after the cheque clears. Hand the cheque to Accounts the next morning."
      />
      <Form.Item
        name="bankName"
        label="Drawee bank"
        rules={[{ required: true, whitespace: true, message: 'Enter the bank the cheque is drawn on' }]}
      >
        <Input maxLength={150} placeholder="e.g. BCB, BANCOBU, Ecobank" />
      </Form.Item>
      <Form.Item
        name="chequeNo"
        label="Cheque number"
        rules={[{ required: true, whitespace: true, message: 'Enter the cheque number' }]}
      >
        <Input maxLength={50} />
      </Form.Item>
      <Form.Item
        name="chequeDate"
        label="Cheque date"
        initialValue={dayjs(todayYmd())}
        rules={[{ required: true, message: 'Select the cheque date' }]}
      >
        <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
      </Form.Item>
      <Form.Item
        name="chequeVerified"
        valuePropName="checked"
        rules={[
          {
            validator: (_, value) =>
              value
                ? Promise.resolve()
                : Promise.reject(new Error('Confirm the cheque checks before saving')),
          },
        ]}
      >
        <Checkbox>
          <Text>
            Client name, amount in figures and words, signature and date are correct, and the
            client is pre-authorized for cheques.
          </Text>
        </Checkbox>
      </Form.Item>
    </>
  );
};