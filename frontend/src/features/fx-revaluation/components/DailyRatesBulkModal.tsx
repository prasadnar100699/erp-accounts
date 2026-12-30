// frontend/src/features/fx-revaluation/components/DailyRatesBulkModal.tsx
import React, { useEffect, useState } from 'react';
import api from '@/lib/api';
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
  /** Invoice FX conversion (forex_rate_avg) */
  rate_avg: number | null;
  previous_rate_avg?: number | null;
  previous_rate_byr?: number | null;
  previous_rate_slr?: number | null;
  previous_rate?: number | null;
  live_rate?: number | null;
  live_rate_byr?: number | null;
  live_rate_slr?: number | null;
  live_rate_date?: string | null;
  rate?: number | null;
}

interface DailyRatesBulkModalProps {
  open: boolean;
  companyKey: number;
  initialRateDate?: string;
  onClose: () => void;
  onSuccess: () => void;
  /** Show, require and save only this currency. */
  requiredCurrency?: string;
}

const DailyRatesBulkModal: React.FC<DailyRatesBulkModalProps> = ({
  open,
  companyKey,
  initialRateDate,
  onClose,
  onSuccess,
  requiredCurrency,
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

      const { data } = await api.get('/fx/daily-rates/setup', {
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
            rate_avg: c.rate_avg ?? null,
            previous_rate_avg: c.previous_rate_avg ?? null,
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

  // Ignores a slow response for a date that is no longer selected.
  const latestLiveDate = React.useRef('');

  const loadLiveRates = async (date: Dayjs = rateDate) => {
    const asked = date.format('YYYY-MM-DD');
    latestLiveDate.current = asked;
    setLiveLoading(true);
    try {
      const { data } = await api.get('/fx/daily-rates/live', {
        params: { company_key: companyKey, rate_date: asked },
      });
      if (latestLiveDate.current !== asked) return;
      setLiveInfo({ provider: data.provider, base_currency: data.base_currency });
      setRows((prev) =>
        prev.map((row) => {
          const live = data.currencies?.find(
            (c: any) => normalizeCode(c.currency) === row.currency,
          );
          return {
            ...row,
            live_rate: live?.live_rate ?? null,
            live_rate_date: live?.live_rate_date ?? null,
            // Fill the average only when BRB published a rate for this exact date.
            rate_avg: row.rate_avg ?? (live?.live_rate_date === asked ? live.live_rate : null),
          };
        }),
      );
    } catch (error: any) {
      message.warning(error?.response?.data?.message || 'Could not load BRB rates');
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
        rate_avg: row.previous_rate_avg ?? row.rate_avg,
      })),
    );

    message.success('Previous BYR & SLR rates copied');
  };

  useEffect(() => {
    if (!open) return;
    const selectedDate = initialRateDate ? dayjs(initialRateDate) : rateDate;
    setRateDate(selectedDate);
    const load = async () => {
      await loadCurrencies(selectedDate);
      await loadLiveRates(selectedDate);
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialRateDate]);

  const updateRate = (
    currency: string,
    field: 'rate_avg' | 'rate_byr' | 'rate_slr',
    value: number | null,
  ) => {
    setRows((prev) =>
      prev.map((row) => (row.currency === currency ? { ...row, [field]: value } : row)),
    );
  };

  const requiredCode = requiredCurrency ? normalizeCode(requiredCurrency) : null;
  const shownRows = requiredCode ? rows.filter((r) => r.currency === requiredCode) : rows;

  const validate = () => {
    if (requiredCode) {
      // Invoice FX conversion uses the average rate.
      if (Number(shownRows[0]?.rate_avg) > 0) return true;
      message.error(`Enter the average rate for ${requiredCode}`);
      return false;
    }

    const missing = rows.filter((x) => {
      if (x.currency === localCurrency) return false;
      const byrOk = x.rate_byr != null && x.rate_byr > 0;
      const slrOk = x.rate_slr != null && x.rate_slr > 0;
      return !byrOk && !slrOk && !(Number(x.rate_avg) > 0);
    });

    if (missing.length > 0) {
      message.error(
        `${missing.length} currencies need a rate (Average, BYR or SLR)`,
      );
      return false;
    }

    return true;
  };

  const handleSave = async () => {
    if (!validate()) return;

    setSaving(true);

    try {
      await api.post('/fx/daily-rates/bulk', {
        company_key: companyKey,
        rate_date: rateDate.format('YYYY-MM-DD'),
        rates: shownRows.map((row) => ({
          currency: row.currency,
          rate_avg: row.rate_avg ?? undefined,
          ...(requiredCode ? {} : { rate_byr: row.rate_byr, rate_slr: row.rate_slr }),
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
        <Tooltip title={`BRB average rate (1 CCY = ${liveInfo?.base_currency || getDefaultCurrencyCode()})`}>
          BRB rate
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
            {row.live_rate_date !== rateDate.format('YYYY-MM-DD') &&
              ` (${dayjs(row.live_rate_date).format('DD/MM')})`}
          </Tag>
        );
      },
    },
    {
      title: <Tooltip title="Used for invoice FX conversion (forex_rate_avg)">Average</Tooltip>,
      dataIndex: 'rate_avg',
      align: 'right' as const,
      width: 160,
      render: (value: number, row: CurrencyRateRow) =>
        row.currency === localCurrency ? (
          <Tag color="blue">1.000000</Tag>
        ) : (
          <InputNumber value={value} min={0} precision={6} style={{ width: 140 }} placeholder="Average rate"
            onChange={(v) => updateRate(row.currency, 'rate_avg', v as number | null)} />
        ),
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
                loadCurrencies(d).then(() => loadLiveRates(d));
              }}
            />
          </div>

          <Button icon={<CopyOutlined />} onClick={copyPreviousRates}>
            Copy Previous BYR & SLR
          </Button>

          <Button
            icon={<CloudDownloadOutlined />}
            loading={liveLoading}
            onClick={() => loadLiveRates()}
          >
            Load BRB rates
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
            columns={requiredCode ? columns.filter((c) => !/byr|slr/.test(c.dataIndex)) : columns}
            dataSource={shownRows}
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