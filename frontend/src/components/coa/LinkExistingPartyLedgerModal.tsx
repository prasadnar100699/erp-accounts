import React, { useEffect, useState } from 'react';
import { Alert, Form, Modal, Select, message } from 'antd';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

type PartyType = 'CUSTOMER' | 'SUPPLIER';
const rowsOf = (v: any): any[] => Array.isArray(v) ? v : Array.isArray(v?.data) ? v.data : Array.isArray(v?.items) ? v.items : [];
const flattenLedgers = (nodes: any[], prefix = ''): { value: number; label: string }[] => nodes.flatMap((n) => {
  const label = `${prefix}${n.code ? `${n.code} · ` : ''}${n.name}`;
  return [ ...(n.is_group ? [] : [{ value: Number(n.id), label }]), ...flattenLedgers(n.children || [], `${prefix}— `) ];
});

export default function LinkExistingPartyLedgerModal({ open, onClose, onSuccess }: { open: boolean; onClose: () => void; onSuccess: () => void }) {
  const [form] = Form.useForm();
  const { user } = useAuth();
  const companyKey = user?.company?.company_key;
  const [partyOptions, setPartyOptions] = useState<{ value: number; label: string }[]>([]);
  const [coaOptions, setCoaOptions] = useState<{ value: number; label: string }[]>([]);
  const [existing, setExisting] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const partyType = Form.useWatch('party_type', form) as PartyType | undefined;
  const partyId = Form.useWatch('party_id', form);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    setExisting(null);
    api.get('/accounting/coa/tree').then((r) => setCoaOptions(flattenLedgers(rowsOf(r.data)))).catch(() => message.error('Unable to load COA ledgers'));
  }, [open, form]);

  useEffect(() => {
    setPartyOptions([]); setExisting(null); form.setFieldValue('party_id', undefined);
    if (!open || !partyType) return;
    const endpoint = partyType === 'CUSTOMER' ? '/ar/customers' : '/ap/suppliers';
    api.get(endpoint)
      .then((r) => setPartyOptions(rowsOf(r.data).map((x: any) => ({
        value: Number(partyType === 'CUSTOMER' ? (x.client_id ?? x.id) : (x.supplier_key ?? x.supplierKey ?? x.supplier_id ?? x.id)),
        label: String(x.name ?? x.client_name ?? x.supplier_name ?? 'Unnamed party'),
      })).filter((x: any) => x.value > 0)))
      .catch(() => message.error(`Unable to load ${partyType.toLowerCase()} list`));
  }, [open, partyType, form]);

  useEffect(() => {
    setExisting(null);
    if (!open || !companyKey || !partyType || !partyId) return;
    api.get(`/accounting/party-ledger/${partyType}/${partyId}`, { params: { company_key: companyKey } })
      .then((r) => setExisting(r.data || null)).catch(() => setExisting(null));
  }, [open, companyKey, partyType, partyId]);

  const submit = async () => {
    try {
      const values = await form.validateFields();
      if (!companyKey) throw new Error('Company context is missing.');
      if (existing?.coa_account_id) throw new Error(`Party already linked to ${existing.coa_code} · ${existing.coa_name}`);
      setLoading(true);
      await api.post('/accounting/party-ledger/link', {
        company_key: companyKey,
        party_type: values.party_type,
        party_id: Number(values.party_id),
        coa_account_id: Number(values.coa_account_id),
      });
      message.success('Existing COA ledger linked to party successfully');
      onSuccess(); onClose();
    } catch (e: any) {
      if (e?.errorFields) return;
      const m = e?.response?.data?.message ?? e?.message ?? 'Unable to link ledger';
      message.error(Array.isArray(m) ? m[0] : m);
    } finally { setLoading(false); }
  };

  return <Modal title="Link Existing COA Ledger" open={open} onCancel={onClose} onOk={submit} confirmLoading={loading} okText="Link Ledger" destroyOnClose width={540}>
    <Form form={form} layout="vertical" className="mt-4">
      <Form.Item label="Party Type" name="party_type" rules={[{ required: true, message: 'Select party type' }]}>
        <Select placeholder="Select customer or supplier" options={[{ value: 'CUSTOMER', label: 'Customer' }, { value: 'SUPPLIER', label: 'Supplier' }]} />
      </Form.Item>
      {partyType && <Form.Item label={partyType === 'CUSTOMER' ? 'Customer' : 'Supplier'} name="party_id" rules={[{ required: true, message: 'Select party' }]}>
        <Select showSearch optionFilterProp="label" placeholder="Select party" options={partyOptions} />
      </Form.Item>}
      {existing?.coa_account_id && <Alert type="warning" showIcon message="Party already has a ledger" description={`${existing.coa_code} · ${existing.coa_name}`} />}
      <Form.Item label="Existing COA Ledger" name="coa_account_id" rules={[{ required: true, message: 'Select existing COA ledger' }]}>
        <Select showSearch optionFilterProp="label" placeholder="Search COA code or name" options={coaOptions} disabled={!partyType || !!existing?.coa_account_id} />
      </Form.Item>
      {!companyKey && <Alert type="error" message="Company context is unavailable." />}
      <Alert type="info" showIcon message="Linking does not create or modify any journal entries. Existing ledger transactions remain unchanged." />
    </Form>
  </Modal>;
}
