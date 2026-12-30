import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Card, DatePicker, Descriptions, Drawer, Form, Input, Modal,
  Select, Space, Spin, Table, Tabs, Tag, Typography, message,
} from 'antd';
import {
  CheckCircleOutlined, PlusOutlined, ReloadOutlined, SafetyCertificateOutlined,
  SearchOutlined, SettingOutlined, SendOutlined,
} from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import type { ColumnsType } from 'antd/es/table';
import api from '@/lib/api';
import { useCompany } from '@/context/CompanyContext';

const { Text, Title } = Typography;
type SourceField = {
  source_table: string; source_column: string; data_type: string;
  numeric_candidate: boolean; registered: boolean; discovery_status: string;
};
type ComponentRow = {
  id: number; component_code: string; component_name: string; source_table: string;
  source_column: string; component_category: string; calculation_type: string;
  employee_level: number; is_active: number;
};
type Ledger = { id: number; code: string; name: string; account_type: string };
type Mapping = { id: number; mapping_name: string; mapping_version: number; effective_from: string; effective_to?: string; status: string; line_count: number };
type MappingLine = { component_id?: number; ledger_id?: number; posting_side: 'DEBIT'|'CREDIT'; amount_rule: string; employee_ledger_required?: boolean; narration?: string };

const statusColor: Record<string, string> = { DRAFT: 'default', PENDING_APPROVAL: 'processing', APPROVED: 'success', REJECTED: 'error', SUPERSEDED: 'warning' };

export default function PayrollAccountingSettings() {
  const company = useCompany();
  const companyKey = company?.company_key ?? null;
  const [activeTab, setActiveTab] = useState('components');
  const [loading, setLoading] = useState(false);
  const [discovery, setDiscovery] = useState<SourceField[]>([]);
  const [components, setComponents] = useState<ComponentRow[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [search, setSearch] = useState('');
  const [registerField, setRegisterField] = useState<SourceField | null>(null);
  const [mappingOpen, setMappingOpen] = useState(false);
  const [mappingName, setMappingName] = useState('Payroll Accounting Mapping');
  const [effectiveFrom, setEffectiveFrom] = useState<Dayjs>(dayjs());
  const [lines, setLines] = useState<MappingLine[]>([{ posting_side: 'DEBIT', amount_rule: 'DIRECT' }, { posting_side: 'CREDIT', amount_rule: 'DIRECT' }]);
  const [detail, setDetail] = useState<any>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!companyKey) return;
    setLoading(true);
    try {
      const [d, c, l, m] = await Promise.all([
        api.get('/payroll/accounting-config/discovery'),
        api.get('/payroll/accounting-config/components'),
        api.get('/payroll/accounting-config/ledgers'),
        api.get('/payroll/accounting-config/mappings'),
      ]);
      setDiscovery(Array.isArray(d.data) ? d.data : []);
      setComponents(Array.isArray(c.data) ? c.data : []);
      setLedgers(Array.isArray(l.data) ? l.data : []);
      setMappings(Array.isArray(m.data) ? m.data : []);
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Unable to load payroll accounting configuration');
    } finally { setLoading(false); }
  }, [companyKey]);

  useEffect(() => { void load(); }, [load]);

  const filteredDiscovery = useMemo(() => discovery.filter((f) =>
    `${f.source_table} ${f.source_column} ${f.data_type}`.toLowerCase().includes(search.toLowerCase()),
  ), [discovery, search]);

  const register = async (values: any) => {
    if (!registerField) return;
    try {
      await api.post('/payroll/accounting-config/components', {
        ...values, source_table: registerField.source_table, source_column: registerField.source_column,
        component_code: values.component_code.toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
      });
      message.success('Payroll component registered'); setRegisterField(null); await load();
    } catch (e: any) { message.error(e?.response?.data?.message || 'Component registration failed'); }
  };

  const createMapping = async () => {
    if (!mappingName.trim() || !effectiveFrom || lines.some((l) => !l.component_id || !l.ledger_id)) {
      message.warning('Complete the mapping name, effective date, component and ledger on every line'); return;
    }
    try {
      await api.post('/payroll/accounting-config/mappings', {
        mapping_name: mappingName, effective_from: effectiveFrom.format('YYYY-MM-DD'),
        lines: lines.map((l, i) => ({ ...l, sequence_no: i + 1 })),
      });
      message.success('Draft mapping created'); setMappingOpen(false); setLines([{ posting_side: 'DEBIT', amount_rule: 'DIRECT' }, { posting_side: 'CREDIT', amount_rule: 'DIRECT' }]); await load();
    } catch (e: any) { message.error(e?.response?.data?.message || 'Could not create mapping'); }
  };

  const mappingAction = async (id: number, action: 'submit'|'approve'|'reject') => {
    setBusyId(id);
    try {
      if (action === 'reject') {
        const reason = window.prompt('Enter rejection reason');
        if (!reason?.trim()) return;
        await api.post(`/payroll/accounting-config/mappings/${id}/reject`, { comments: reason });
      } else {
        await api.post(`/payroll/accounting-config/mappings/${id}/${action}`, {});
      }
      message.success(`Mapping ${action === 'submit' ? 'submitted' : action === 'approve' ? 'approved' : 'rejected'}`); await load();
    } catch (e: any) { message.error(e?.response?.data?.message || `Could not ${action} mapping`); }
    finally { setBusyId(null); }
  };

  const openDetail = async (id: number) => {
    try { const { data } = await api.get(`/payroll/accounting-config/mappings/${id}`); setDetail(data); setDetailOpen(true); }
    catch (e: any) { message.error(e?.response?.data?.message || 'Could not load mapping'); }
  };

  const componentColumns: ColumnsType<ComponentRow> = [
    { title: 'Component', dataIndex: 'component_name', render: (v, r) => <Space direction="vertical" size={0}><Text strong>{v}</Text><Text type="secondary" code>{r.component_code}</Text></Space> },
    { title: 'HRMS source', render: (_, r) => <Text code>{r.source_table}.{r.source_column}</Text> },
    { title: 'Category', dataIndex: 'component_category', render: (v) => <Tag>{v}</Tag> },
    { title: 'Employee-level', dataIndex: 'employee_level', render: (v) => v ? <Tag color="blue">Required</Tag> : 'No' },
  ];
  const mappingColumns: ColumnsType<Mapping> = [
    { title: 'Mapping', dataIndex: 'mapping_name', render: (v, r) => <a onClick={() => void openDetail(r.id)}>{v} · v{r.mapping_version}</a> },
    { title: 'Effective from', dataIndex: 'effective_from' },
    { title: 'Lines', dataIndex: 'line_count', width: 80 },
    { title: 'Status', dataIndex: 'status', render: (v) => <Tag color={statusColor[v]}>{v?.replace('_', ' ')}</Tag> },
    { title: 'Actions', render: (_, r) => <Space wrap>
      <Button size="small" onClick={() => void openDetail(r.id)}>View</Button>
      {['DRAFT','REJECTED'].includes(r.status) && <Button size="small" type="primary" icon={<SendOutlined />} loading={busyId===r.id} onClick={() => void mappingAction(r.id,'submit')}>Submit</Button>}
      {r.status === 'PENDING_APPROVAL' && <><Button size="small" type="primary" icon={<CheckCircleOutlined />} loading={busyId===r.id} onClick={() => void mappingAction(r.id,'approve')}>Approve</Button><Button size="small" danger onClick={() => void mappingAction(r.id,'reject')}>Reject</Button></>}
    </Space> },
  ];

  if (!companyKey) return <Alert type="error" showIcon message="Company context is unavailable. Please sign in again or select a company." />;

  return <div style={{ padding: 8 }}>
    <Space align="center" style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }} wrap>
      <div><Title level={4} style={{ margin: 0 }}>Payroll Accounting</Title><Text type="secondary">Company: {company?.company_name || companyKey} · Dedicated payroll mapping configuration</Text></div>
      <Space><Button icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>Refresh</Button><Button type="primary" icon={<PlusOutlined />} onClick={() => setMappingOpen(true)}>New mapping</Button></Space>
    </Space>
    <Alert type="warning" showIcon style={{ marginBottom: 16 }} message="Configuration foundation — posting integration is a separate phase" description="HRMS discovery is read-only. New fields require registration, ledger mapping and approval. The existing payroll posting flow remains unchanged until the dedicated mapping engine is connected and tested." />
    <Spin spinning={loading}>
      <Tabs activeKey={activeTab} onChange={setActiveTab} items={[
        { key: 'components', label: `Components (${components.length})`, children: <>
          <Space style={{ marginBottom: 12 }} wrap><Input allowClear prefix={<SearchOutlined />} placeholder="Search HRMS fields" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 280 }} /><Text type="secondary">{discovery.filter(f=>f.numeric_candidate).length} numeric candidates · {discovery.filter(f=>!f.registered).length} unregistered fields</Text></Space>
          <Table rowKey={(r) => `${r.source_table}.${r.source_column}`} size="small" pagination={{ pageSize: 12 }} dataSource={filteredDiscovery} columns={[
            { title: 'HRMS table', dataIndex: 'source_table' }, { title: 'Source field', dataIndex: 'source_column', render: (v) => <Text code>{v}</Text> },
            { title: 'Data type', dataIndex: 'data_type' }, { title: 'Candidate', dataIndex: 'numeric_candidate', render: (v) => v ? <Tag color="blue">Numeric</Tag> : <Tag>Non-numeric</Tag> },
            { title: 'Registration', dataIndex: 'registered', render: (v) => v ? <Tag color="success">Registered</Tag> : <Tag color="warning">Needs review</Tag> },
            { title: 'Action', render: (_, r) => !r.registered && r.numeric_candidate ? <Button size="small" type="link" onClick={() => setRegisterField(r)}>Register component</Button> : r.registered ? <Tag color="success">Available</Tag> : <Text type="secondary">Not eligible</Text> },
          ]} />
          <Card size="small" title="Registered payroll components" style={{ marginTop: 16 }}><Table rowKey="id" size="small" pagination={{ pageSize: 8 }} dataSource={components} columns={componentColumns} /></Card>
        </> },
        { key: 'mappings', label: `Mappings (${mappings.length})`, children: <Table rowKey="id" size="middle" pagination={{ pageSize: 10 }} dataSource={mappings} columns={mappingColumns} /> },
        { key: 'approvals', label: 'Pending approvals', children: <Table rowKey="id" size="middle" pagination={{ pageSize: 10 }} dataSource={mappings.filter(m=>m.status==='PENDING_APPROVAL')} columns={mappingColumns} /> },
      ]} />
    </Spin>

    <Modal title="Register payroll component" open={!!registerField} onCancel={() => setRegisterField(null)} footer={null} destroyOnClose>
      {registerField && <Form layout="vertical" onFinish={register} initialValues={{ component_code: registerField.source_column.toUpperCase(), component_name: registerField.source_column.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase()), component_category: 'EARNING', calculation_type: 'DIRECT', employee_level: ['loan_recovery','scholarship_recovery','education_loan_recovery'].includes(registerField.source_column) }}>
        <Alert type="info" message={`${registerField.source_table}.${registerField.source_column} · ${registerField.data_type}`} style={{ marginBottom: 12 }} />
        <Form.Item name="component_code" label="Component code" rules={[{required:true}]}><Input /></Form.Item>
        <Form.Item name="component_name" label="Display name" rules={[{required:true}]}><Input /></Form.Item>
        <Form.Item name="component_category" label="Category" rules={[{required:true}]}><Select options={['EARNING','DEDUCTION','RECOVERY','EMPLOYER_CONTRIBUTION','CALCULATED'].map(v=>({value:v,label:v.replace('_',' ')}))} /></Form.Item>
        <Form.Item name="calculation_type" label="Calculation type"><Select options={[{value:'DIRECT',label:'Direct source amount'},{value:'DERIVED',label:'Derived amount'},{value:'FORMULA',label:'Formula'}]} /></Form.Item>
        <Form.Item name="employee_level" label="Requires employee-level ledger resolution"><Select options={[{value:true,label:'Yes'},{value:false,label:'No'}]} /></Form.Item>
        <Button type="primary" htmlType="submit" block>Register component</Button>
      </Form>}
    </Modal>

    <Modal title="Create payroll accounting mapping" open={mappingOpen} onCancel={() => setMappingOpen(false)} onOk={() => void createMapping()} okText="Save draft" width={980} destroyOnClose>
      <Form layout="vertical"><Space style={{ width:'100%' }} align="start" wrap>
        <Form.Item label="Mapping name" required><Input value={mappingName} onChange={e=>setMappingName(e.target.value)} style={{ width:320 }} /></Form.Item>
        <Form.Item label="Effective from" required><DatePicker value={effectiveFrom} onChange={d=>d&&setEffectiveFrom(d)} /></Form.Item>
      </Space>
      <Alert type="warning" showIcon message="Each component may have multiple posting lines. Ensure the overall payroll journal balances before approval." style={{ marginBottom: 12 }} />
      {lines.map((line,index)=><Card size="small" key={index} title={`Mapping line ${index+1}`} style={{ marginBottom:8 }} extra={<Button danger type="text" disabled={lines.length<=1} onClick={()=>setLines(prev=>prev.filter((_,i)=>i!==index))}>Remove</Button>}>
        <Space wrap style={{ width:'100%' }} align="start">
          <Form.Item label="Component"><Select showSearch optionFilterProp="label" value={line.component_id} onChange={v=>setLines(prev=>prev.map((x,i)=>i===index?{...x,component_id:v}:x))} style={{width:210}} options={components.map(c=>({value:c.id,label:`${c.component_name} (${c.source_column})`}))} /></Form.Item>
          <Form.Item label="Ledger"><Select showSearch optionFilterProp="label" value={line.ledger_id} onChange={v=>setLines(prev=>prev.map((x,i)=>i===index?{...x,ledger_id:v}:x))} style={{width:260}} options={ledgers.map(l=>({value:l.id,label:`${l.code} - ${l.name}`}))} /></Form.Item>
          <Form.Item label="Posting side"><Select value={line.posting_side} onChange={v=>setLines(prev=>prev.map((x,i)=>i===index?{...x,posting_side:v}:x))} style={{width:120}} options={[{value:'DEBIT',label:'Debit'},{value:'CREDIT',label:'Credit'}]} /></Form.Item>
          <Form.Item label="Employee subledger"><Select value={!!line.employee_ledger_required} onChange={v=>setLines(prev=>prev.map((x,i)=>i===index?{...x,employee_ledger_required:v}:x))} style={{width:130}} options={[{value:false,label:'No'},{value:true,label:'Yes'}]} /></Form.Item>
        </Space>
      </Card>)}
      <Button type="dashed" block icon={<PlusOutlined />} onClick={()=>setLines(prev=>[...prev,{posting_side:'CREDIT',amount_rule:'DIRECT'}])}>Add mapping line</Button>
      </Form>
    </Modal>

    <Drawer title={detail ? `${detail.mapping_name} · Version ${detail.mapping_version}` : 'Mapping details'} open={detailOpen} onClose={()=>setDetailOpen(false)} width={760}>
      {detail && <><Descriptions size="small" bordered column={2}><Descriptions.Item label="Status"><Tag color={statusColor[detail.status]}>{detail.status}</Tag></Descriptions.Item><Descriptions.Item label="Effective from">{detail.effective_from}</Descriptions.Item><Descriptions.Item label="Created by">{detail.created_by ?? '—'}</Descriptions.Item><Descriptions.Item label="Approved by">{detail.approved_by ?? '—'}</Descriptions.Item></Descriptions><Table rowKey="id" size="small" style={{marginTop:16}} dataSource={detail.lines || []} pagination={false} columns={[
        {title:'Component',dataIndex:'component_name'}, {title:'Source',render:(_,r)=><Text code>{r.source_table}.{r.source_column}</Text>}, {title:'Ledger',render:(_,r)=><>{r.ledger_code} - {r.ledger_name}</>}, {title:'Side',dataIndex:'posting_side',render:v=><Tag color={v==='DEBIT'?'blue':'green'}>{v}</Tag>}, {title:'Employee',dataIndex:'employee_ledger_required',render:v=>v?'Yes':'No'},
      ]}/></>}
    </Drawer>
  </div>;
}
