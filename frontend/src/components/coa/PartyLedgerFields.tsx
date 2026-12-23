import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Checkbox, DatePicker, Divider, Form, InputNumber, Select, Space, Tag, Typography, message } from 'antd';
import type { FormInstance } from 'antd';
import dayjs from 'dayjs';
import api from '@/lib/api';

const { Text } = Typography;
type PartyType = 'CUSTOMER' | 'SUPPLIER';
type PartyOption = { value: number; label: string };

interface Props {
  form: FormInstance;
  enabled: boolean;
  companyKey?: string | null;
  fiscalPeriodId?: number;
}

const unwrapRows = (value: any): any[] => {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;
  if (Array.isArray(value?.items)) return value.items;
  if (Array.isArray(value?.rows)) return value.rows;
  return [];
};

/** Reusable customer/supplier association and opening-balance fields for COA creation. */
export default function PartyLedgerFields({ form, enabled, companyKey, fiscalPeriodId }: Props) {
  const [partyOptions, setPartyOptions] = useState<PartyOption[]>([]);
  const [partyLoading, setPartyLoading] = useState(false);
  const [mappingLoading, setMappingLoading] = useState(false);
  const [existingMapping, setExistingMapping] = useState<any | null>(null);
  const partyType = Form.useWatch('party_type', form) as PartyType | undefined;
  const partyId = Form.useWatch('party_id', form);
  const openingEnabled = Form.useWatch('opening_balance_enabled', form);

  useEffect(() => {
    setPartyOptions([]);
    form.setFieldValue('party_id', undefined);
    setExistingMapping(null);
    if (!enabled || !partyType) return;
    let cancelled = false;
    setPartyLoading(true);
    const endpoint = partyType === 'CUSTOMER' ? '/ar/customers' : '/ap/suppliers';
    api.get(endpoint)
      .then((res) => {
        if (cancelled) return;
        const rows = unwrapRows(res.data);
        const options = rows.map((row: any) => {
          const id = Number(partyType === 'CUSTOMER' ? (row.client_id ?? row.id) : (row.supplier_key ?? row.supplierKey ?? row.supplier_id ?? row.id));
          const name = row.name ?? row.client_name ?? row.supplier_name ?? `Party ${id}`;
          return { value: id, label: String(name) };
        }).filter((x: PartyOption) => Number.isInteger(x.value) && x.value > 0);
        setPartyOptions(options);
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
      .then((res) => { if (!cancelled) setExistingMapping(res.data || null); })
      .catch(() => { if (!cancelled) setExistingMapping(null); })
      .finally(() => { if (!cancelled) setMappingLoading(false); });
    return () => { cancelled = true; };
  }, [enabled, partyType, partyId, companyKey]);

  const selectedParty = useMemo(() => partyOptions.find((p) => p.value === Number(partyId)), [partyOptions, partyId]);
  if (!enabled) return null;

  return (
    <>
      <Divider orientation="left" plain>Party ledger association</Divider>
      <Form.Item label="Party Type" name="party_type">
        <Select allowClear placeholder="Ordinary COA ledger (not linked to a party)" options={[
          { value: 'CUSTOMER', label: 'Customer' },
          { value: 'SUPPLIER', label: 'Supplier' },
        ]} />
      </Form.Item>
      {partyType && <Form.Item label={partyType === 'CUSTOMER' ? 'Select Customer' : 'Select Supplier'} name="party_id" rules={[{ required: true, message: `Select a ${partyType.toLowerCase()}` }]}>
        <Select showSearch optionFilterProp="label" loading={partyLoading} placeholder={`Search ${partyType.toLowerCase()}`} options={partyOptions} />
      </Form.Item>}
      {partyType && !companyKey && <Alert type="error" showIcon message="Company context is unavailable. Party linking is disabled until a company is selected." />}
      {partyType && existingMapping && <Alert type="warning" showIcon message="This party already has a ledger in this company" description={<span>Existing ledger: <b>{existingMapping.coa_code} · {existingMapping.coa_name}</b>. Use the existing ledger instead of creating another one.</span>} />}
      {partyType && partyId && !existingMapping && !mappingLoading && <Alert type="success" showIcon message={`${selectedParty?.label ?? 'Party'} can be linked to this new ledger.`} />}
      {partyType && mappingLoading && <Text type="secondary">Checking existing party ledger…</Text>}

      {partyType && <>
        <Divider orientation="left" plain>Opening balance</Divider>
        <Form.Item name="opening_balance_enabled" valuePropName="checked" initialValue={false}>
          <Checkbox>Enter opening balance now</Checkbox>
        </Form.Item>
        {!!openingEnabled && <>
          <Text type="secondary">A balanced opening journal will be posted to the party ledger. Any net difference is balanced against Opening Balance Equity (3900), which must be configured when debit and credit differ.</Text>
          <Space size="middle" style={{ display: 'flex', marginTop: 12 }} align="start">
            <Form.Item label="Opening Debit" name="opening_debit" initialValue={0} style={{ flex: 1 }} rules={[{ required: true, message: 'Enter debit amount' }]}>
              <InputNumber min={0} precision={2} style={{ width: '100%' }} placeholder="0.00" />
            </Form.Item>
            <Form.Item label="Opening Credit" name="opening_credit" initialValue={0} style={{ flex: 1 }} rules={[{ required: true, message: 'Enter credit amount' }]}>
              <InputNumber min={0} precision={2} style={{ width: '100%' }} placeholder="0.00" />
            </Form.Item>
          </Space>
          <Form.Item label="Effective Date" name="opening_effective_date" initialValue={dayjs()} rules={[{ required: true, message: 'Select effective date' }]}>
            <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" />
          </Form.Item>
          <Form.Item name="opening_fiscal_period_id" hidden initialValue={fiscalPeriodId}>
            <InputNumber />
          </Form.Item>
          <Tag color="blue">Both debit and credit are retained separately</Tag>
        </>}
      </>}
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
