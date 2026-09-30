import React, { useEffect, useState } from 'react';
import { Card, Row, Col, Select, Button, Typography, Space, message, Spin, Tag, Alert } from 'antd';
import { SwapOutlined, SaveOutlined } from '@ant-design/icons';
import api from '@/lib/api';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';

const { Title, Text } = Typography;

type Module = 'AR' | 'AP';
type Field = 'gain_account_id' | 'loss_account_id';

interface Mapping {
  module: Module;
  gain_account_id: number;
  loss_account_id: number;
}

interface COA {
  id: number;
  code: string;
  name: string;
  is_group?: boolean;
  isGroup?: boolean;
}

const empty = (module: Module): Mapping => ({ module, gain_account_id: 0, loss_account_id: 0 });

const FXMapping: React.FC = () => {
  const { companyKey } = useFiscalPeriod();
  const [coaList, setCoaList] = useState<COA[]>([]);
  const [mapping, setMapping] = useState<Record<Module, Mapping>>({ AR: empty('AR'), AP: empty('AP') });
  const [loading, setLoading] = useState(false);
  const [savingModule, setSavingModule] = useState<Module | null>(null);

  useEffect(() => {
    if (companyKey != null) loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyKey]);

  const fetchMapping = async (module: Module): Promise<Mapping> => {
    try {
      const res = await api.get('/fx/mapping', { params: { company_key: companyKey, module } });
      const d = res.data?.data ?? res.data ?? {};
      return {
        module,
        gain_account_id: Number(d.gain_account_id) || 0,
        loss_account_id: Number(d.loss_account_id) || 0,
      };
    } catch {
      return empty(module); // not configured yet
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const coaRes = await api.get('/accounting/chart-of-accounts');
      const coaData = coaRes.data;
      const arr: COA[] = Array.isArray(coaData) ? coaData : coaData?.data || [];
      setCoaList(arr.filter((c) => !c.is_group && !c.isGroup));

      const [ar, ap] = await Promise.all([fetchMapping('AR'), fetchMapping('AP')]);
      setMapping({ AR: ar, AP: ap });
    } catch (err) {
      message.error('Failed to load FX mapping data');
      console.error('FX Mapping Load Error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (module: Module, field: Field, value?: number) => {
    setMapping((prev) => ({ ...prev, [module]: { ...prev[module], [field]: value ?? 0 } }));
  };

  const saveMapping = async (module: Module) => {
    const m = mapping[module];
    if (!m.gain_account_id || !m.loss_account_id) {
      message.warning('Select both a gain account and a loss account.');
      return;
    }
    setSavingModule(module);
    try {
      await api.post('/fx/mapping', {
        company_key: companyKey,
        module,
        gain_account_id: m.gain_account_id,
        loss_account_id: m.loss_account_id,
      });
      message.success(`${module} mapping saved`);
    } catch (err: any) {
      message.error(err.response?.data?.message || err.response?.data?.detail || 'Failed to save mapping');
    } finally {
      setSavingModule(null);
    }
  };

  const options = coaList.map((c) => ({ value: c.id, label: `${c.code} - ${c.name}` }));

  const renderModuleCard = (module: Module) => {
    const m = mapping[module];
    const same = !!m.gain_account_id && m.gain_account_id === m.loss_account_id;
    return (
      <Card
        key={module}
        title={
          <Space wrap>
            <Tag color={module === 'AR' ? 'blue' : 'purple'}>{module}</Tag>
            {module === 'AR' ? 'Accounts Receivable' : 'Accounts Payable'}
          </Space>
        }
        className="mb-4"
      >
        <Row gutter={[16, 16]} align="bottom">
          <Col xs={24} md={10}>
            <div className="text-xs font-medium text-slate-500 mb-1">Gain Account</div>
            <Select
              value={m.gain_account_id || undefined}
              onChange={(v) => handleChange(module, 'gain_account_id', v)}
              placeholder="Select Gain Account"
              showSearch
              allowClear
              optionFilterProp="label"
              options={options}
              style={{ width: '100%' }}
            />
          </Col>
          <Col xs={24} md={10}>
            <div className="text-xs font-medium text-slate-500 mb-1">Loss Account</div>
            <Select
              value={m.loss_account_id || undefined}
              onChange={(v) => handleChange(module, 'loss_account_id', v)}
              placeholder="Select Loss Account"
              showSearch
              allowClear
              optionFilterProp="label"
              options={options}
              style={{ width: '100%' }}
            />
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
        {same && (
          <Alert
            className="mt-3"
            type="warning"
            showIcon
            message="Gain and loss are mapped to the same account."
          />
        )}
      </Card>
    );
  };

  return (
    <div className="p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-6">
        <Title level={4} style={{ margin: 0 }}>
          <SwapOutlined className="mr-2" />
          FX Gain / Loss Mapping
        </Title>
        <Text type="secondary">Map foreign exchange gain/loss ledgers for AR and AP</Text>
      </div>

      <Spin spinning={loading}>
        {renderModuleCard('AR')}
        {renderModuleCard('AP')}
      </Spin>
    </div>
  );
};

export default FXMapping;