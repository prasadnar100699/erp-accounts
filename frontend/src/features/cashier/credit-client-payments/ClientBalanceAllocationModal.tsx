import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Input, InputNumber, Modal, Select, Space, Table, Tag, Typography, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { SearchOutlined } from '@ant-design/icons';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useClientCreditSalesInvoices, useCreditClients, type CreditSalesInvoice } from './creditClientPaymentApi';

const { Text } = Typography;
type SourceType = 'ON_ACCOUNT' | 'ADVANCE';
type AllocationDraft = { sourceType: SourceType; amount: number | null; remarks: string };
const num = (v: unknown) => Number.isFinite(Number(v)) ? Number(v) : 0;

interface Props { open: boolean; onClose: () => void; onSuccess: () => void; }

export default function ClientBalanceAllocationModal({ open, onClose, onSuccess }: Props) {
  const [clientSearch, setClientSearch] = useState('');
  const [clientId, setClientId] = useState<number | undefined>();
  const [onAccount, setOnAccount] = useState(0);
  const [advance, setAdvance] = useState(0);
  const [drafts, setDrafts] = useState<Record<number, AllocationDraft>>({});
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [saving, setSaving] = useState(false);
  const clientsQ = useCreditClients(clientSearch);
  const invoicesQ = useClientCreditSalesInvoices(clientId);
  const invoices = invoicesQ.data?.invoices ?? [];

  useEffect(() => {
    if (!open) return;
    setClientId(undefined); setClientSearch(''); setOnAccount(0); setAdvance(0); setDrafts({});
  }, [open]);

  useEffect(() => {
    if (!open || !clientId) { setOnAccount(0); setAdvance(0); return; }
    let active = true;
    setLoadingBalance(true);
    api.get(`/ar/customers/${clientId}`)
      .then(({ data }) => {
        if (!active) return;
        const debtor = data?.debtor ?? data?.data?.debtor ?? {};
        setOnAccount(num(debtor.on_account_amount));
        setAdvance(num(debtor.advance_amount));
      })
      .catch((e) => { if (active) message.error(e?.response?.data?.message || 'Unable to load customer balances'); })
      .finally(() => { if (active) setLoadingBalance(false); });
    setDrafts({});
    return () => { active = false; };
  }, [open, clientId]);

  const totals = useMemo(() => Object.values(drafts).reduce((a, d) => {
    if (d.sourceType === 'ADVANCE') a.advance += num(d.amount); else a.onAccount += num(d.amount);
    return a;
  }, { advance: 0, onAccount: 0 }), [drafts]);
  const remainingAdvance = Math.max(0, advance - totals.advance);
  const remainingOnAccount = Math.max(0, onAccount - totals.onAccount);
  const selectedCount = Object.values(drafts).filter(d => num(d.amount) > 0).length;

  const updateDraft = (id: number, patch: Partial<AllocationDraft>) => setDrafts(prev => ({
    ...prev,
    [id]: { sourceType: 'ON_ACCOUNT', amount: null, remarks: '', ...prev[id], ...patch },
  }));

  const submit = async () => {
    if (!clientId || !selectedCount) return;
    const rows = Object.entries(drafts).filter(([, d]) => num(d.amount) > 0);
    const invalid = rows.some(([id, d]) => {
      const invoice = invoices.find(i => i.id === Number(id));
      return !invoice || num(d.amount) > num(invoice.outstanding) + 0.001 ||
        num(d.amount) > (d.sourceType === 'ADVANCE' ? advance : onAccount) + 0.001;
    });
    if (invalid || totals.advance > advance + 0.001 || totals.onAccount > onAccount + 0.001) {
      message.error('Allocation exceeds the available customer balance or invoice outstanding amount'); return;
    }
    setSaving(true);
    let completed = 0;
    try {
      const rawUser = localStorage.getItem('user');
      const user = rawUser ? JSON.parse(rawUser) : {};
      const performedBy = user?.username || user?.email || user?.name || 'system';
      for (const [id, draft] of rows) {
        const invoice = invoices.find(i => i.id === Number(id))!;
        await api.post('/ar/manual-adjust', {
          client_id: clientId,
          invoice_state_id: invoice.id,
          amount: num(draft.amount),
          from_type: draft.sourceType,
          company_key: user?.company?.company_key ?? user?.company_key,
          created_by: performedBy,
          remarks: draft.remarks?.trim() || `Allocated ${draft.sourceType} balance to ${invoice.invoiceNo}`,
        });
        completed += 1;
      }
      message.success(`${completed} invoice allocation(s) saved successfully. Audit details recorded.`);
      onSuccess(); onClose();
    } catch (e: any) {
      message.error(completed
        ? `${completed} allocation(s) saved; remaining allocations failed: ${e?.response?.data?.message || e?.message || 'Unknown error'}`
        : (e?.response?.data?.message || e?.message || 'Allocation failed'));
      if (completed) onSuccess();
    } finally { setSaving(false); }
  };

  const columns: ColumnsType<CreditSalesInvoice> = [
    { title: 'Sales Invoice No.', dataIndex: 'invoiceNo', width: 150, render: v => <Text code>{v}</Text> },
    { title: 'Invoice Date', dataIndex: 'invoiceDate', width: 105 },
    { title: 'Invoice Amount', dataIndex: 'finalAmount', align: 'right', width: 135, render: v => formatCurrency(v) },
    { title: 'Received', dataIndex: 'receivedAmount', align: 'right', width: 125, render: v => formatCurrency(v) },
    { title: 'Outstanding', dataIndex: 'outstanding', align: 'right', width: 135, render: v => <Text strong>{formatCurrency(v)}</Text> },
    { title: 'Balance Source', width: 155, render: (_, r) => {
      const d = drafts[r.id];
      return <Select size="small" style={{ width: '100%' }} value={d?.sourceType ?? 'ON_ACCOUNT'} onChange={v => updateDraft(r.id, { sourceType: v })}
        options={[{ value: 'ON_ACCOUNT', label: 'On Account' }, { value: 'ADVANCE', label: 'Advance' }]} />;
    } },
    { title: 'Allocate Amount', width: 155, render: (_, r) => <InputNumber size="small" min={0} max={r.outstanding} precision={2} style={{ width: '100%' }}
      value={drafts[r.id]?.amount ?? null} onChange={v => updateDraft(r.id, { amount: v })} placeholder="0.00" /> },
    { title: 'Remarks', width: 190, render: (_, r) => <Input size="small" value={drafts[r.id]?.remarks ?? ''} onChange={e => updateDraft(r.id, { remarks: e.target.value })} placeholder="Allocation reason (optional)" /> },
  ];

  return <Modal title="Allocate On-Account / Advance Balance to Invoices" open={open} onCancel={onClose} width={1180}
    destroyOnClose confirmLoading={saving} okText={`Save ${selectedCount || ''} Allocation(s)`} onOk={submit} okButtonProps={{ disabled: !clientId || selectedCount === 0 }}>
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <div>
        <Text strong>Select Client</Text>
        <Select showSearch filterOption={false} allowClear style={{ width: '100%', marginTop: 5 }} placeholder="Search and select customer"
          suffixIcon={<SearchOutlined />} value={clientId} onSearch={setClientSearch} onChange={v => setClientId(v)} loading={clientsQ.isFetching}
          options={(clientsQ.data ?? []).map(c => ({ value: c.id, label: `${c.name} (${c.code})` }))} />
      </div>
      {clientId && <>
        <Alert type="info" showIcon message="Available customer balances" description={<Space wrap size="large">
          <span>On Account: <Text strong>{formatCurrency(onAccount)}</Text></span>
          <span>Advance: <Text strong>{formatCurrency(advance)}</Text></span>
          <span>Remaining On Account: <Text strong>{formatCurrency(remainingOnAccount)}</Text></span>
          <span>Remaining Advance: <Text strong>{formatCurrency(remainingAdvance)}</Text></span>
        </Space>} />
        <Card size="small" title={<Space>Outstanding Credit Sales Invoices <Tag>{invoices.length}</Tag></Space>} loading={invoicesQ.isLoading || loadingBalance}>
          <Table<CreditSalesInvoice> size="small" rowKey="id" columns={columns} dataSource={invoices} pagination={{ pageSize: 8, showSizeChanger: true }} scroll={{ x: 1150 }}
            locale={{ emptyText: 'No outstanding credit sales invoices for this client' }} />
        </Card>
        <Text type="secondary">Each saved allocation records the client, source balance type, amount, target invoice, date/time, user and remarks in the existing AR manual adjustment audit table. Allocations are saved as individual transactions; if a later row fails, earlier successful rows remain saved.</Text>
      </>}
    </Space>
  </Modal>;
}
