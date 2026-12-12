// frontend/src/features/fx-revaluation/components/DailyRatesBulkModal.tsx
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import dayjs, { Dayjs } from 'dayjs';
import { getDefaultCurrencyCode } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';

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
  Tooltip,
} from 'antd';

import {
  CloudDownloadOutlined,
  CopyOutlined,
} from '@ant-design/icons';

const { Text } = Typography;

interface CurrencyRateRow {
  currency: string;
  currency_name?: string;
  /** AP / supplier (forex_rate_byr) */
  rate_byr: number | null;
  /** AR / client (forex_rate_slr) */
  rate_slr: number | null;
  previous_rate_byr?: number | null;
  previous_rate_slr?: number | null;
  previous_rate?: number | null;
  live_rate?: number | null;
  live_rate_byr?: number | null;
  live_rate_slr?: number | null;
  rate?: number | null;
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

  const [rateDate, setRateDate] = useState<Dayjs>(() => dayjs(todayYmd()));

  const [rows, setRows] = useState<CurrencyRateRow[]>([]);

  const [liveLoading, setLiveLoading] = useState(false);

  const [liveInfo, setLiveInfo] = useState<{
    provider?: string;
    updated_at?: string;
    base_currency?: string;
  } | null>(null);

  const [localCurrency, setLocalCurrency] = useState(getDefaultCurrencyCode());

  /** Match currency_master codes (EURO → EUR) */
  const normalizeCode = (code: string) => {
    const c = (code || '').trim().toUpperCase();
    return c === 'EURO' ? 'EUR' : c;
  };

  const loadCurrencies = async (selectedDate?: Dayjs) => {
    setLoading(true);

    try {
      const dateToUse = selectedDate || rateDate;

      const { data } = await axios.get('/api/v1/fx/daily-rates/setup', {
        params: {
          company_key: companyKey,
          rate_date: dateToUse.format('YYYY-MM-DD'),
        },
      });

      if (data?.local_currency) {
        setLocalCurrency(normalizeCode(data.local_currency));
      }

      setRows(
        (data?.currencies || []).map((c: any) => {
          const code = normalizeCode(c.currency);
          return {
            currency: code,
            currency_name: c.currency_name,
            rate_byr: c.rate_byr ?? c.rate ?? null,
            rate_slr: c.rate_slr ?? c.rate ?? null,
            previous_rate_byr: c.previous_rate_byr ?? c.previous_rate ?? null,
            previous_rate_slr: c.previous_rate_slr ?? c.previous_rate ?? null,
            previous_rate: c.previous_rate ?? null,
            rate: c.rate ?? null,
          };
        }),
      );
    } catch (error) {
      console.error(error);
      message.error('Failed to load currencies');
    } finally {
      setLoading(false);
    }
  };

  const loadLiveRates = async () => {
    setLiveLoading(true);
    try {
      const { data } = await axios.get('/api/v1/fx/daily-rates/live', {
        params: {
          company_key: companyKey,
        },
      });

      setLiveInfo({
        provider: data.provider,
        updated_at: data.updated_at,
        base_currency: data.base_currency,
      });

      setRows((prev) =>
        prev.map((row) => {
          const live = data.currencies?.find(
            (c: any) => normalizeCode(c.currency) === normalizeCode(row.currency),
          );
          const liveByr = live?.live_rate_byr ?? live?.live_rate ?? null;
          const liveSlr = live?.live_rate_slr ?? live?.live_rate ?? null;

          return {
            ...row,
            live_rate: live?.live_rate ?? null,
            live_rate_byr: liveByr,
            live_rate_slr: liveSlr,
            // Prefill empty cells with live rates
            rate_byr: row.rate_byr ?? liveByr ?? null,
            rate_slr: row.rate_slr ?? liveSlr ?? null,
          };
        }),
      );
    } catch (error) {
      console.error(error);
    } finally {
      setLiveLoading(false);
    }
  };

  const copyPreviousRates = () => {
    setRows((prev) =>
      prev.map((row) => ({
        ...row,
        rate_byr: row.previous_rate_byr ?? row.rate_byr,
        rate_slr: row.previous_rate_slr ?? row.rate_slr,
      })),
    );

    message.success('Previous BYR & SLR rates copied');
  };

  useEffect(() => {
    if (!open) return;
    const load = async () => {
      await loadCurrencies();
      await loadLiveRates();
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const updateRate = (
    currency: string,
    field: 'rate_byr' | 'rate_slr',
    value: number | null,
  ) => {
    setRows((prev) =>
      prev.map((row) => (row.currency === currency ? { ...row, [field]: value } : row)),
    );
  };

  const validate = () => {
    const missing = rows.filter((x) => {
      if (x.currency === localCurrency) return false;
      const byrOk = x.rate_byr != null && x.rate_byr > 0;
      const slrOk = x.rate_slr != null && x.rate_slr > 0;
      return !byrOk && !slrOk;
    });

    if (missing.length > 0) {
      message.error(
        `${missing.length} currencies need at least one of BYR (AP) or SLR (AR) rate`,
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
          rate_byr: row.rate_byr,
          rate_slr: row.rate_slr,
        })),
      });

      message.success('Daily exchange rates (BYR + SLR) saved successfully');

      onSuccess();
      onClose();
    } catch (error: any) {
      console.error(error);

      message.error(
        error?.response?.data?.message ||
          error?.response?.data?.detail ||
          'Failed to save exchange rates',
      );
    } finally {
      setSaving(false);
    }
  };

  const fmtRate = (value: number | null | undefined) =>
    value != null
      ? Number(value).toLocaleString('en-US', {
          minimumFractionDigits: 6,
          maximumFractionDigits: 6,
        })
      : null;

  const columns = [
    {
      title: 'Currency',
      dataIndex: 'currency',
      width: 100,
      fixed: 'left' as const,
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
      width: 140,
      ellipsis: true,
    },
    {
      title: (
        <Tooltip title="Previous AP / Supplier rate (forex_rate_byr)">
          Prev BYR (AP)
        </Tooltip>
      ),
      dataIndex: 'previous_rate_byr',
      align: 'right' as const,
      width: 130,
      render: (value: number) =>
        value ? (
          <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>{fmtRate(value)}</Text>
        ) : (
          <Text type="secondary" style={{ fontSize: 11 }}>
            —
          </Text>
        ),
    },
    {
      title: (
        <Tooltip title="Previous AR / Client rate (forex_rate_slr)">
          Prev SLR (AR)
        </Tooltip>
      ),
      dataIndex: 'previous_rate_slr',
      align: 'right' as const,
      width: 130,
      render: (value: number) =>
        value ? (
          <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>{fmtRate(value)}</Text>
        ) : (
          <Text type="secondary" style={{ fontSize: 11 }}>
            —
          </Text>
        ),
    },
    {
      title: (
        <Tooltip title={`Live mid market rate (1 CCY = ${liveInfo?.base_currency || getDefaultCurrencyCode()})`}>
          Live Market
        </Tooltip>
      ),
      dataIndex: 'live_rate',
      align: 'right' as const,
      width: 130,
      render: (value: number, row: CurrencyRateRow) => {
        if (row.currency === localCurrency) {
          return <Tag color="blue">Local</Tag>;
        }
        if (!value) {
          return <Tag color="default">N/A</Tag>;
        }
        return (
          <Tag color="green" style={{ fontFamily: 'monospace' }}>
            {fmtRate(value)}
          </Tag>
        );
      },
    },
    {
      title: (
        <Tooltip title="AP / Supplier rate → forex_rate_byr">
          Today BYR (AP) *
        </Tooltip>
      ),
      dataIndex: 'rate_byr',
      align: 'right' as const,
      width: 160,
      render: (value: number, row: CurrencyRateRow) =>
        row.currency === localCurrency ? (
          <Tag color="blue">1.000000</Tag>
        ) : (
          <InputNumber
            value={value}
            min={0}
            precision={6}
            style={{ width: 140 }}
            placeholder="AP rate"
            onChange={(v) => updateRate(row.currency, 'rate_byr', v as number | null)}
          />
        ),
    },
    {
      title: (
        <Tooltip title="AR / Client rate → forex_rate_slr">
          Today SLR (AR) *
        </Tooltip>
      ),
      dataIndex: 'rate_slr',
      align: 'right' as const,
      width: 160,
      render: (value: number, row: CurrencyRateRow) =>
        row.currency === localCurrency ? (
          <Tag color="blue">1.000000</Tag>
        ) : (
          <InputNumber
            value={value}
            min={0}
            precision={6}
            style={{ width: 140 }}
            placeholder="AR rate"
            onChange={(v) => updateRate(row.currency, 'rate_slr', v as number | null)}
          />
        ),
    },
  ];

  return (
    <Modal
      open={open}
      width={1100}
      title="Daily Exchange Rates (BYR + SLR)"
      onCancel={onClose}
      confirmLoading={saving}
      onOk={handleSave}
      okText="Save Rates"
      destroyOnClose
    >
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          message={
            <span>
              <strong>BYR</strong> = AP / Supplier rate (<code>forex_rate_byr</code>)
              &nbsp;·&nbsp;
              <strong>SLR</strong> = AR / Client rate (<code>forex_rate_slr</code>).
              Both are stored on the same <code>forex_rate_master</code> row for the date.
            </span>
          }
        />

        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <Text strong style={{ display: 'block', marginBottom: 8 }}>
              Rate Date
            </Text>
            <DatePicker
              value={rateDate}
              format="DD/MM/YYYY"
              style={{ width: 220 }}
              onChange={(d) => {
                if (!d) return;
                setRateDate(d);
                loadCurrencies(d);
              }}
            />
          </div>

          <Button icon={<CopyOutlined />} onClick={copyPreviousRates}>
            Copy Previous BYR & SLR
          </Button>

          <Button
            icon={<CloudDownloadOutlined />}
            loading={liveLoading}
            onClick={loadLiveRates}
          >
            Load Live Rates
          </Button>

          {liveInfo?.provider && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              Live: {liveInfo.provider}
              {liveInfo.updated_at ? ` · ${liveInfo.updated_at}` : ''}
            </Text>
          )}
        </div>

        <Spin spinning={loading}>
          <Table
            rowKey="currency"
            columns={columns}
            dataSource={rows}
            pagination={false}
            size="small"
            scroll={{ y: 420, x: 1000 }}
          />
        </Spin>
      </Space>
    </Modal>
  );
};

export default DailyRatesBulkModal;