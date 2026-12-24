import React, { useEffect, useState } from 'react';
import { Alert, Checkbox, DatePicker, Form, InputNumber, Select, message } from 'antd';
import type { FormInstance } from 'antd';
import dayjs from 'dayjs';
import api from '@/lib/api';

type PartyType = 'CUSTOMER' | 'SUPPLIER';
type PartyOption = { value: number; label: string };

interface Props {
  form: FormInstance;
  enabled: boolean;
  companyKey?: string | null;
  fiscalPeriodId?: number;
}

export function SectionTitle({ title, extra }: { title: string; extra?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h3 className="m-0 text-sm font-semibold text-slate-800">{title}</h3>
      {extra}
    </div>
  );
}

const unwrapRows = (v: any): any[] =>
  [v, v?.data, v?.items, v?.rows].find(Array.isArray) ?? [];

const withCommas = (v: any) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const noCommas = (v?: string) => (v ?? '').replace(/,/g, '') as unknown as number;

/** Reusable customer/supplier association and opening-balance fields for COA creation. */
export default function PartyLedgerFields({ form, enabled, companyKey, fiscalPeriodId }: Props) {
  const [partyOptions, setPartyOptions] = useState<PartyOption[]>([]);
  const [partyLoading, setPartyLoading] = useState(false);
  const [mappingLoading, setMappingLoading] = useState(false);
  const [existingMapping, setExistingMapping] = useState<any | null>(null);
  const partyType = Form.useWatch('party_type', form) as PartyType | undefined;
  const partyId = Form.useWatch('party_id', form);
  const openingEnabled = Form.useWatch('opening_balance_enabled', form);
  const debit = Number(Form.useWatch('opening_debit', form) ?? 0);
  const credit = Number(Form.useWatch('opening_credit', form) ?? 0);
  const net = Math.round((debit - credit) * 100) / 100;

  useEffect(() => {
    setPartyOptions([]);
    setExistingMapping(null);
    if (!enabled || !partyType) return;
    let cancelled = false;
    setPartyLoading(true);
    api.get(partyType === 'CUSTOMER' ? '/ar/customers' : '/ap/suppliers')
      .then((res) => {
        if (cancelled) return;
        setPartyOptions(unwrapRows(res.data).map((row: any) => {
          const id = Number(partyType === 'CUSTOMER' ? (row.client_id ?? row.id) : (row.supplier_key ?? row.supplierKey ?? row.supplier_id ?? row.id));
          return { value: id, label: String(row.name ?? row.client_name ?? row.supplier_name ?? `Party ${id}`) };
        }).filter((x) => Number.isInteger(x.value) && x.value > 0));
      })
      .catch(() => message.error(`Unable to load ${partyType.toLowerCase()} list`))
      .finally(() => { if (!cancelled) setPartyLoading(false); });
    return () => { cancelled = true; };
  }, [enabled, partyType, form]);

  useEffect(() => {
    setExistingMapping(null);
    if (!enabled || !partyType || !partyId || !companyKey) return;
    let cancelled = false;
    setMappingLoading(true);
    api.get(`/accounting/party-ledger/${partyType}/${partyId}`, { params: { company_key: companyKey } })
      .then((res) => { if (!cancelled) setExistingMapping(res.data?.coa_account_id ? res.data : null); })
      .catch(() => { if (!cancelled) setExistingMapping(null); })
      .finally(() => { if (!cancelled) setMappingLoading(false); });
    return () => { cancelled = true; };
  }, [enabled, partyType, partyId, companyKey]);

  if (!enabled) return null;
  const noun = partyType === 'SUPPLIER' ? 'supplier' : 'customer';

  return (
    <>
      <section className="mt-3 rounded-xl border border-slate-200 p-4 pb-0">
        <SectionTitle title="Linked party" />
        <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-3">
          <Form.Item label="Party type" name="party_type">
            <Select allowClear placeholder="Not linked" onChange={() => form.setFieldValue('party_id', undefined)} options={[
              { value: 'CUSTOMER', label: 'Customer' },
              { value: 'SUPPLIER', label: 'Supplier' },
            ]} />
          </Form.Item>
          {partyType && (
            <Form.Item className="sm:col-span-2" label={`Select ${noun}`} name="party_id"
              rules={[{ required: true, message: `Select a ${noun}` }]}
              extra={mappingLoading ? 'Checking for an existing ledger…' : partyId && companyKey && !existingMapping
                ? <span className="text-green-700">✓ Ready to link to this new ledger</span> : undefined}>
              <Select showSearch optionFilterProp="label" loading={partyLoading} placeholder={`Search ${noun}`} options={partyOptions} />
            </Form.Item>
          )}
        </div>
        {partyType && !companyKey && <Alert className="mb-4" type="error" showIcon message="Select a company before linking a party." />}
        {partyType && existingMapping && (
          <Alert className="mb-4" type="warning" showIcon message={`This ${noun} already has a ledger`}
            description={<>Use <b>{existingMapping.coa_code} · {existingMapping.coa_name}</b> instead of creating another one.</>} />
        )}
      </section>

      {partyType && (
        <section className="mt-3 rounded-xl border border-slate-200 p-4 pb-0">
          <SectionTitle title="Opening balance" />
          <Form.Item name="opening_balance_enabled" valuePropName="checked" initialValue={false}>
            <Checkbox>Enter opening balance now</Checkbox>
          </Form.Item>
          {!!openingEnabled && (
            <>
              <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-3">
                {(['debit', 'credit'] as const).map((side) => (
                  <Form.Item key={side} label={`Opening ${side}`} name={`opening_${side}`} initialValue={0}
                    rules={[{ required: true, message: `Enter ${side} amount` }]}>
                    <InputNumber min={0} precision={2} addonBefore="BIF" formatter={withCommas} parser={noCommas}
                      style={{ width: '100%' }} onFocus={(e) => e.target.select()} />
                  </Form.Item>
                ))}
                <Form.Item label="Effective date" name="opening_effective_date" initialValue={dayjs()}
                  rules={[{ required: true, message: 'Select effective date' }]}>
                  <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                </Form.Item>
              </div>
              <Form.Item name="opening_fiscal_period_id" hidden initialValue={fiscalPeriodId}>
                <InputNumber />
              </Form.Item>
              <div className="mb-2 flex items-center justify-between rounded-lg bg-slate-800 px-4 py-3 text-white">
                <span className="text-xs text-slate-300">Net opening balance</span>
                <span className="text-lg font-semibold tabular-nums">
                  BIF {Math.abs(net).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  {net !== 0 && <span className="ml-2 text-sm text-amber-300">{net > 0 ? 'Dr' : 'Cr'}</span>}
                </span>
              </div>
              <p className="mb-4 text-xs text-slate-500">
                Debit and credit are posted separately, as entered, through an Opening voucher.
              </p>
            </>
          )}
        </section>
      )}
    </>
  );
}

export function buildPartyLedgerPayload(values: any, companyKey?: string | null) {
  const payload: Record<string, any> = {};
  if (values.party_type) {
    payload.company_key = companyKey;
    payload.party_type = values.party_type;
    payload.party_id = Number(values.party_id);
  }
  if (values.party_type && values.party_id && values.opening_balance_enabled) {
    payload.opening_balance = {
      enabled: true,
      debit: Number(values.opening_debit ?? 0),
      credit: Number(values.opening_credit ?? 0),
      effective_date: values.opening_effective_date?.format?.('YYYY-MM-DD') ?? dayjs().format('YYYY-MM-DD'),
      fiscal_period_id: Number(values.opening_fiscal_period_id || 0) || undefined,
    };
  }
  return payload;
}