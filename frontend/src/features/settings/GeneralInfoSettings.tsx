import React, { useEffect, useState } from 'react';
import { Card, Descriptions, Spin, Alert, Typography, Avatar, Tag } from 'antd';
import { BankOutlined, BuildOutlined } from '@ant-design/icons';
import api from '@/lib/api';

const { Title, Text } = Typography;

interface CompanyProfile {
  company_key: number;
  company_name: string;
  contact_no: string;
  email: string;
  reg_no?: string;
  financial_year_start_month?: string;
  company_logo?: string;
  nif_no?: string;
}

const GeneralInfoSettings: React.FC = () => {
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchCompany = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get('/company/profile');
        setCompany(res.data);
      } catch (err: any) {
        setError(err.response?.data?.message || err.message || 'Failed to load company profile');
      } finally {
        setLoading(false);
      }
    };
    fetchCompany();
  }, []);

  if (loading) {
    return (
      <div className="p-3 sm:p-6 flex justify-center py-16">
        <Spin size="large" tip="Loading company profile..." />
      </div>
    );
  }
  if (error) {
    return (
      <div className="p-3 sm:p-6">
        <Alert type="error" showIcon message={error} />
      </div>
    );
  }
  if (!company) {
    return (
      <div className="p-3 sm:p-6">
        <Alert type="warning" showIcon message="No company profile found." />
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-6">
        <Title level={4} style={{ margin: 0 }}>
          <BuildOutlined className="mr-2" />
          Company Profile
        </Title>
        <Tag color="blue">Read-only</Tag>
      </div>

      <Card styles={{ body: { padding: 16 } }}>
        <div className="flex items-center gap-4 mb-4 sm:mb-6 min-w-0">
          {company.company_logo ? (
            <Avatar shape="square" size={72} src={company.company_logo} className="flex-shrink-0" />
          ) : (
            <Avatar shape="square" size={72} icon={<BankOutlined />} className="flex-shrink-0" />
          )}
          <div className="min-w-0">
            <Title level={5} style={{ margin: 0 }} ellipsis>
              {company.company_name}
            </Title>
            <Text type="secondary" className="break-all">
              {company.email}
            </Text>
          </div>
        </div>

        <Descriptions
          column={{ xs: 1, sm: 1, md: 2 }}
          bordered
          size="middle"
          styles={{ label: { minWidth: 130, fontWeight: 500, color: '#64748b' }, content: { wordBreak: 'break-word' } }}
        >
          <Descriptions.Item label="Company Name">{company.company_name || '—'}</Descriptions.Item>
          <Descriptions.Item label="Contact No">{company.contact_no || '—'}</Descriptions.Item>
          <Descriptions.Item label="Email">{company.email || '—'}</Descriptions.Item>
          <Descriptions.Item label="Registration No">{company.reg_no || '—'}</Descriptions.Item>
          <Descriptions.Item label="Financial Year Start Month">
            {company.financial_year_start_month || '—'}
          </Descriptions.Item>
          <Descriptions.Item label="NIF No">{company.nif_no || '—'}</Descriptions.Item>
        </Descriptions>
      </Card>
    </div>
  );
};

export default GeneralInfoSettings;