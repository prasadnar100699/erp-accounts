import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Badge, Button, Card, Col, Descriptions, Drawer, Empty, Input, Row,
  Select, Space, Statistic, Table, Tag, Tooltip, Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CheckCircleOutlined, ClockCircleOutlined, DatabaseOutlined, ReloadOutlined,
  SearchOutlined, SafetyCertificateOutlined, WarningOutlined,
} from '@ant-design/icons';
import api from '@/lib/api';
import { useCompany } from '@/context/CompanyContext';

const { Title, Text, Paragraph } = Typography;

type SourceColumn = {
  source_schema: string;
  source_table: string;
  source_field: string;
  data_type: string;
  column_type: string;
  is_nullable: string;
  ordinal_position: number;
  is_numeric_candidate: boolean;
  status: string;
  component_name: string | null;
  component_type: string | null;
  requires_review: boolean;
  posting_enabled: boolean;
};

type DiscoveryResponse = {
  company_key: number;
  source_schema: string;
  source_tables: string[];
  discovered_column_count: number;
  numeric_candidate_count: number;
  note: string;
  columns: SourceColumn[];
};

const statusTag = (row: SourceColumn) => {
  if (row.posting_enabled) return <Tag color="success" icon={<CheckCircleOutlined />}>Approved</Tag>;
  if (row.status === 'PENDING') return <Tag color="processing" icon={<ClockCircleOutlined />}>Pending review</Tag>;
  return <Tag color="warning" icon={<WarningOutlined />}>Unregistered</Tag>;
};

const PayrollSourceDiscovery: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ?? null;
  const [data, setData] = useState<DiscoveryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [search, setSearch] = useState('');
  const [tableFilter, setTableFilter] = useState<string>();
  const [kindFilter, setKindFilter] = useState<'ALL' | 'NUMERIC' | 'NON_NUMERIC'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNREGISTERED' | 'PENDING' | 'APPROVED'>('ALL');
  const [selected, setSelected] = useState<SourceColumn | null>(null);

  useEffect(() => {
    let active = true;

    if (!companyKey) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }

    const loadDiscovery = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await api.get<DiscoveryResponse>(
          '/payroll/source-discovery',
          { params: { companyKey } },
        );

        if (active) setData(response.data);
      } catch (error: any) {
        if (active) {
          setError(
            error?.response?.data?.message ||
              'Failed to load payroll source fields.',
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    setData(null);
    void loadDiscovery();

    return () => {
      active = false;
    };
  }, [companyKey, refreshKey]);

  const tables = useMemo(() => (data?.source_tables || []).map((t) => ({ value: t, label: t })), [data]);
  const rows = useMemo(() => (data?.columns || []).filter((row) => {
    const text = `${row.source_table} ${row.source_field} ${row.data_type} ${row.component_name || ''}`.toLowerCase();
    if (search && !text.includes(search.toLowerCase())) return false;
    if (tableFilter && row.source_table !== tableFilter) return false;
    if (kindFilter === 'NUMERIC' && !row.is_numeric_candidate) return false;
    if (kindFilter === 'NON_NUMERIC' && row.is_numeric_candidate) return false;
    if (statusFilter === 'UNREGISTERED' && row.status !== 'UNREGISTERED') return false;
    if (statusFilter === 'PENDING' && row.status !== 'PENDING') return false;
    if (statusFilter === 'APPROVED' && !row.posting_enabled) return false;
    return true;
  }), [data, search, tableFilter, kindFilter, statusFilter]);

  const unregistered = data?.columns.filter((c) => c.status === 'UNREGISTERED').length || 0;
  const approved = data?.columns.filter((c) => c.posting_enabled).length || 0;
  const columns: ColumnsType<SourceColumn> = [
    { title: 'HRMS table', dataIndex: 'source_table', width: 190, sorter: (a, b) => a.source_table.localeCompare(b.source_table), render: (v) => <Text strong>{v}</Text> },
    { title: 'Source field', dataIndex: 'source_field', width: 230, render: (v) => <Text code>{v}</Text> },
    { title: 'Data type', dataIndex: 'column_type', width: 150, render: (v) => <Tag>{v}</Tag> },
    { title: 'Candidate', dataIndex: 'is_numeric_candidate', width: 125, render: (v) => v ? <Tag color="blue">Numeric</Tag> : <Tag>Metadata</Tag> },
    { title: 'Component', dataIndex: 'component_name', width: 180, render: (v) => v || <Text type="secondary">Not registered</Text> },
    { title: 'Status', width: 150, render: (_, row) => statusTag(row) },
    { title: 'Action', width: 100, fixed: 'right', render: (_, row) => <Button type="link" size="small" onClick={() => setSelected(row)}>Details</Button> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Space align="center"><DatabaseOutlined className="text-blue-600 text-xl" /><Title level={3} className="!mb-1">HRMS Payroll Source Discovery</Title></Space>
          <Text type="secondary">Inspect payroll source fields from the connected HRMS database and identify fields that need accounting configuration.</Text>
        </div>
        <Button icon={<ReloadOutlined />} onClick={() => setRefreshKey((key) => key + 1)} loading={loading}>Refresh schema</Button>
      </div>

      {!companyKey && (
        <Alert
          type="error"
          showIcon
          message="Company context is unavailable. Please sign in again or select a company."
        />
      )}

      {error && <Alert type="error" showIcon message={error} />}

      <Alert
        type="info" showIcon icon={<SafetyCertificateOutlined />}
        message="Discovery is read-only"
        description="Numeric columns are candidates only. Discovery does not create ledger mappings or enable journal posting. A field must be reviewed, classified, mapped and approved before it can affect accounting."
      />

      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}><Card><Statistic title="Discovered fields" value={data?.discovered_column_count || 0} /></Card></Col>
        <Col xs={12} md={6}><Card><Statistic title="Numeric candidates" value={data?.numeric_candidate_count || 0} /></Card></Col>
        <Col xs={12} md={6}><Card><Statistic title="Need review" value={unregistered} valueStyle={{ color: unregistered ? '#d97706' : '#16a34a' }} /></Card></Col>
        <Col xs={12} md={6}><Card><Statistic title="Approved fields" value={approved} valueStyle={{ color: '#16a34a' }} /></Card></Col>
      </Row>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div><Title level={5} className="!mb-0">Source field registry</Title><Text type="secondary" className="text-xs">Schema: {data?.source_schema || '—'} · Company: {company?.company_name || '—'}</Text></div>
          <Badge status="processing" text={`${rows.length} fields shown`} />
        </div>
        <Row gutter={[8, 8]} className="mb-3">
          <Col xs={24} md={8}><Input allowClear prefix={<SearchOutlined />} placeholder="Search table, field or type" value={search} onChange={(e) => setSearch(e.target.value)} /></Col>
          <Col xs={12} md={6}><Select allowClear className="w-full" placeholder="All HRMS tables" value={tableFilter} options={tables} onChange={setTableFilter} /></Col>
          <Col xs={12} md={5}><Select className="w-full" value={kindFilter} onChange={setKindFilter} options={[{ value: 'ALL', label: 'All field types' }, { value: 'NUMERIC', label: 'Numeric candidates' }, { value: 'NON_NUMERIC', label: 'Non-numeric fields' }]} /></Col>
          <Col xs={24} md={5}><Select className="w-full" value={statusFilter} onChange={setStatusFilter} options={[{ value: 'ALL', label: 'All statuses' }, { value: 'UNREGISTERED', label: 'Unregistered' }, { value: 'PENDING', label: 'Pending review' }, { value: 'APPROVED', label: 'Approved' }]} /></Col>
        </Row>
        <Table<SourceColumn>
          rowKey={(r) => `${r.source_table}.${r.source_field}`}
          columns={columns}
          dataSource={rows}
          loading={loading}
          size="middle"
          scroll={{ x: 1050 }}
          pagination={{ pageSize: 20, showSizeChanger: true, showTotal: (total) => `${total} source fields` }}
          locale={{ emptyText: <Empty description="No source fields match these filters" /> }}
        />
      </Card>

      <Card size="small" className="bg-slate-50">
        <Title level={5} className="!mb-2">Next configuration stages</Title>
        <Row gutter={[16, 12]}>
          <Col xs={24} md={8}><Tag color="processing">Stage 1</Tag><Paragraph className="!mb-0 mt-1">Review discovered fields and register eligible payroll components.</Paragraph></Col>
          <Col xs={24} md={8}><Tag>Stage 2</Tag><Paragraph className="!mb-0 mt-1">Configure company-level debit and credit ledger mappings, including employee asset subledgers.</Paragraph></Col>
          <Col xs={24} md={8}><Tag>Stage 3</Tag><Paragraph className="!mb-0 mt-1">Submit mappings for maker-checker approval and activate them by effective date.</Paragraph></Col>
        </Row>
      </Card>

      <Drawer title="HRMS source field details" width={520} open={!!selected} onClose={() => setSelected(null)}>
        {selected && <>
          <Space className="mb-3">{statusTag(selected)}{selected.is_numeric_candidate ? <Tag color="blue">Numeric candidate</Tag> : <Tag>Non-numeric</Tag>}</Space>
          <Descriptions bordered size="small" column={1}>
            <Descriptions.Item label="Schema">{selected.source_schema}</Descriptions.Item>
            <Descriptions.Item label="Table">{selected.source_table}</Descriptions.Item>
            <Descriptions.Item label="Field"><Text code>{selected.source_field}</Text></Descriptions.Item>
            <Descriptions.Item label="Data type">{selected.column_type}</Descriptions.Item>
            <Descriptions.Item label="Nullable">{selected.is_nullable}</Descriptions.Item>
            <Descriptions.Item label="Column position">{selected.ordinal_position}</Descriptions.Item>
            <Descriptions.Item label="Component name">{selected.component_name || 'Not registered'}</Descriptions.Item>
            <Descriptions.Item label="Component type">{selected.component_type || 'Not classified'}</Descriptions.Item>
            <Descriptions.Item label="Posting enabled">{selected.posting_enabled ? 'Yes' : 'No'}</Descriptions.Item>
          </Descriptions>
          <Alert className="mt-4" type="warning" showIcon message="No accounting action is available yet" description="The current backend exposes schema discovery only. Component registration, ledger mapping and approval endpoints must be implemented before these actions can safely be saved from the UI." />
        </>}
      </Drawer>
    </div>
  );
};

export default PayrollSourceDiscovery;
