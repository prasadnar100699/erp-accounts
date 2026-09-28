import React, { useEffect, useState } from 'react';
import { Card, Row, Col, Select, Button, Typography, Space, message, Spin, Tag } from 'antd';
import { SwapOutlined, SaveOutlined } from '@ant-design/icons';

const { Title, Text } = Typography;
const { Option } = Select;

interface Mapping {
  module: 'AR' | 'AP';
  gain_account_id: number;
  loss_account_id: number;
}

interface COA {
  id: number;
  code: string;
  name: string;
}

const FXMapping: React.FC = () => {
  const [coaList, setCoaList] = useState<COA[]>([]);
  const [mapping, setMapping] = useState<Record<string, Mapping>>({
    AR: { module: 'AR', gain_account_id: 0, loss_account_id: 0 },
    AP: { module: 'AP', gain_account_id: 0, loss_account_id: 0 },
  });
  const [loading, setLoading] = useState(false);
  const [savingModule, setSavingModule] = useState<'AR' | 'AP' | null>(null);

  const companyKey = 1; // TODO: dynamic later

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('access_token');

      const coaRes = await fetch('/api/v1/accounting/chart-of-accounts', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const coaData = await coaRes.json();
      const coaArray = Array.isArray(coaData) ? coaData : coaData?.data || [];
      setCoaList(coaArray);

      const [arRes, apRes] = await Promise.all([
        fetch(`/api/v1/fx/mapping?company_key=${companyKey}&module=AR`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`/api/v1/fx/mapping?company_key=${companyKey}&module=AP`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      const ar = await arRes.json();
      const ap = await apRes.json();

      setMapping({
        AR: ar || { module: 'AR', gain_account_id: 0, loss_account_id: 0 },
        AP: ap || { module: 'AP', gain_account_id: 0, loss_account_id: 0 },
      });
    } catch (err) {
      message.error('Failed to load FX mapping data');
      console.error('FX Mapping Load Error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (module: 'AR' | 'AP', field: 'gain_account_id' | 'loss_account_id', value: number) => {
    setMapping((prev) => ({
      ...prev,
      [module]: { ...prev[module], [field]: value },
    }));
  };

  const saveMapping = async (module: 'AR' | 'AP') => {
    setSavingModule(module);
    try {
      const token = localStorage.getItem('access_token');
      await fetch('/api/v1/fx/mapping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          company_key: companyKey,
          module,
          gain_account_id: mapping[module]?.gain_account_id,
          loss_account_id: mapping[module]?.loss_account_id,
        }),
      });
      message.success(`${module} mapping saved`);
    } catch (err) {
      message.error('Failed to save mapping');
      console.error('Save error:', err);
    } finally {
      setSavingModule(null);
    }
  };

  const renderModuleCard = (module: 'AR' | 'AP') => (
    <Card
      key={module}
      title={
        <Space>
          <Tag color={module === 'AR' ? 'blue' : 'purple'}>{module}</Tag>
          {module === 'AR' ? 'Accounts Receivable' : 'Accounts Payable'}
        </Space>
      }
      className="mb-4"
    >
      <Row gutter={16} align="bottom">
        <Col xs={24} md={10}>
          <div className="text-xs font-medium text-slate-500 mb-1">Gain Account</div>
          <Select
            value={mapping[module]?.gain_account_id || undefined}
            onChange={(v) => handleChange(module, 'gain_account_id', v)}
            placeholder="Select Gain Account"
            showSearch
            optionFilterProp="children"
            style={{ width: '100%' }}
          >
            {coaList.map((c) => (
              <Option key={c.id} value={c.id}>
                {c.code} - {c.name}
              </Option>
            ))}
          </Select>
        </Col>
        <Col xs={24} md={10}>
          <div className="text-xs font-medium text-slate-500 mb-1">Loss Account</div>
          <Select
            value={mapping[module]?.loss_account_id || undefined}
            onChange={(v) => handleChange(module, 'loss_account_id', v)}
            placeholder="Select Loss Account"
            showSearch
            optionFilterProp="children"
            style={{ width: '100%' }}
          >
            {coaList.map((c) => (
              <Option key={c.id} value={c.id}>
                {c.code} - {c.name}
              </Option>
            ))}
          </Select>
        </Col>
        <Col xs={24} md={4}>
          <Button
            type="primary"
            icon={<SaveOutlined />}
            loading={savingModule === module}
            onClick={() => saveMapping(module)}
            block
          >
            Save
          </Button>
        </Col>
      </Row>
    </Card>
  );

  return (
    <div className="p-6">
      <Row justify="space-between" align="middle" className="mb-6">
        <Title level={4} style={{ margin: 0 }}>
          <SwapOutlined className="mr-2" />
          FX Gain / Loss Mapping
        </Title>
        <Text type="secondary">Map foreign exchange gain/loss ledgers for AR and AP</Text>
      </Row>

      <Spin spinning={loading}>
        {renderModuleCard('AR')}
        {renderModuleCard('AP')}
      </Spin>
    </div>
  );
};

export default FXMapping;
