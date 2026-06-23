// frontend/src/features/fx-revaluation/components/DailyRatesBulkModal.tsx
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import dayjs, { Dayjs } from 'dayjs';

import {
  Modal,
  Button,
  DatePicker,
  Table,
  InputNumber,
  Tag,
  Space,
  Typography,
  Alert,
  Spin,
  message,
} from 'antd';

import {
  CloudDownloadOutlined,
  CopyOutlined,
} from '@ant-design/icons';

const { Text } = Typography;

interface CurrencyRateRow {
  currency: string;
  currency_name?: string;
  previous_rate?: number | null;
  live_rate?: number | null;
  rate: number | null;
}

interface DailyRatesBulkModalProps {
  open: boolean;
  companyKey: number;
  onClose: () => void;
  onSuccess: () => void;
}

const DailyRatesBulkModal: React.FC<DailyRatesBulkModalProps> = ({
  open,
  companyKey,
  onClose,
  onSuccess,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [rateDate, setRateDate] = useState<Dayjs>(dayjs());

  const [rows, setRows] = useState<CurrencyRateRow[]>([]);

  const [liveLoading, setLiveLoading] = useState(false);

  const [liveInfo, setLiveInfo] = useState<{
    provider?: string;
    updated_at?: string;
    base_currency?: string;
  } | null>(null);

  const loadCurrencies = async (selectedDate?: Dayjs) => {
    setLoading(true);

    try {
      const dateToUse = selectedDate || rateDate;

      const { data } = await axios.get(
        '/api/v1/fx/daily-rates/setup',
        {
          params: {
            company_key: companyKey,
            rate_date: dateToUse.format('YYYY-MM-DD'),
          },
        }
      );

      setRows(data?.currencies || []);
    } catch (error) {
      console.error(error);
      message.error('Failed to load currencies');
    } finally {
      setLoading(false);
    }
  };

  const loadLiveRates = async () => {
    try {
        const { data } = await axios.get(
        '/api/v1/fx/daily-rates/live',
        {
            params: {
            company_key: companyKey,
            },
        }
        );

        setLiveInfo({
        provider: data.provider,
        updated_at: data.updated_at,
        base_currency: data.base_currency,
        });

        setRows((prev) =>
        prev.map((row) => {
            const liveRate = data.currencies.find(
            (c: any) =>
                c.currency === row.currency
            );

            return {
            ...row,
            live_rate:
                liveRate?.live_rate ?? null,

            rate:
                row.rate ??
                liveRate?.live_rate ??
                null,
            };
        })
        );
    } catch (error) {
        console.error(error);
    }
    };

  const copyPreviousRates = () => {
    setRows((prev) =>
      prev.map((row) => ({
        ...row,
        rate: row.previous_rate ?? row.rate,
      }))
    );

    message.success('Previous rates copied');
  };

  useEffect(() => {
    if (!open) return;
    const load = async () => {
        await loadCurrencies();
        await loadLiveRates();
    };
    load();
  }, [open]);

  const updateRate = (currency: string, value: number | null) => {
    setRows((prev) =>
      prev.map((row) =>
        row.currency === currency ? { ...row, rate: value } : row
      )
    );
  };

  const validate = () => {
    const missing = rows.filter(
      (x) => x.rate === null || x.rate === undefined || x.rate <= 0
    );

    if (missing.length > 0) {
      message.error(
        `${missing.length} currencies have missing exchange rates`
      );

      return false;
    }

    return true;
  };

  const handleSave = async () => {
    if (!validate()) return;

    setSaving(true);

    try {
      await axios.post('/api/v1/fx/daily-rates/bulk', {
        company_key: companyKey,
        rate_date: rateDate.format('YYYY-MM-DD'),
        rates: rows.map((row) => ({
          currency: row.currency,
          rate: row.rate,
        })),
      });

      message.success('Daily exchange rates saved successfully');

      onSuccess();
      onClose();
    } catch (error: any) {
      console.error(error);

      message.error(
        error?.response?.data?.detail || 'Failed to save exchange rates'
      );
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      title: 'Currency',
      dataIndex: 'currency',
      width: 120,
      render: (value: string) => (
        <Tag
          color="blue"
          style={{
            fontFamily: 'monospace',
            fontWeight: 700,
          }}
        >
          {value}
        </Tag>
      ),
    },
    {
      title: 'Currency Name',
      dataIndex: 'currency_name',
    },
    {
      title: 'Previous Rate',
      dataIndex: 'previous_rate',
      align: 'right' as const,
      render: (value: number) =>
        value ? (
          <Text style={{ fontFamily: 'monospace' }}>
            {Number(value).toLocaleString('en-US', {
              minimumFractionDigits: 6,
              maximumFractionDigits: 6,
            })}
          </Text>
        ) : (
          <Text type="secondary">No Previous Rate</Text>
        ),
    },
    {
      title: `Live Market Rate (1 Currency = ${liveInfo?.base_currency || 'BIF'})`,
      dataIndex: 'live_rate',
      align: 'right' as const,

      render: (
        value: number,
        row: CurrencyRateRow
      ) => {

        if (row.currency === 'BIF') {
          return (
            <Tag color="blue">
              Local Currency
            </Tag>
          );
        }

        if (!value) {
          return (
            <Tag color="default">
              Not Available
            </Tag>
          );
        }

        return (
          <Tag color="green">
            {Number(value).toLocaleString(
              'en-US',
              {
                minimumFractionDigits: 6,
                maximumFractionDigits: 6,
              }
            )}
          </Tag>
        );
      },
    },
    {
      title: 'Today Rate',
      dataIndex: 'rate',
      align: 'right' as const,
      render: (value: number, row: CurrencyRateRow) => (
        <InputNumber
          value={value}
          min={0}
          precision={6}
          style={{ width: 180 }}
          onChange={(v) => updateRate(row.currency, v as number | null)}
        />
      ),
    },
  ];

  return (
    <Modal
      open={open}
      width={1000}
      title="Daily Exchange Rates"
      onCancel={onClose}
      confirmLoading={saving}
      onOk={handleSave}
      okText="Save Rates"
      destroyOnClose
    >
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <div>
          <Text strong style={{ display: 'block', marginBottom: 8 }}>
            Rate Date
          </Text>

          <DatePicker
            value={rateDate}
            format="DD-MMM-YYYY"
            style={{ width: 250 }}
            onChange={(d) => {
              if (!d) return;

              setRateDate(d);
              loadCurrencies(d);
            }}
          />
        </div>

        <Spin spinning={loading}>
          <Table
            rowKey="currency"
            columns={columns}
            dataSource={rows}
            pagination={false}
            size="small"
            scroll={{ y: 450 }}
          />
        </Spin>
      </Space>
    </Modal>
  );
};

export default DailyRatesBulkModal;