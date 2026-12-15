import { DateRangeFilter } from '../../../components/common/DateRangeFilter';
import React from 'react';
import { Button, Col, DatePicker, Form, Input, Row, Select, Space } from 'antd';
import { SearchOutlined, ReloadOutlined, DownOutlined, UpOutlined } from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';

import { AUDIT_FILTER_OPTIONS } from '../api/auditApi';
import type { AuditFilterState } from '../types/audit.types';
import { DEFAULT_AUDIT_FILTERS } from '../types/audit.types';
import { ACTION_TAG_COLOR, MODULE_LABEL, MODULE_TAG_COLOR, STATUS_CONFIG } from './auditDisplay';

const { RangePicker } = DatePicker;

interface Props {
  value: AuditFilterState;
  onChange: (next: AuditFilterState) => void;
  onSearch: () => void;
  onReset: () => void;
}

const AuditFilters: React.FC<Props> = ({ value, onChange, onSearch, onReset }) => {
  const [expanded, setExpanded] = React.useState(false);

  const set = <K extends keyof AuditFilterState>(key: K, v: AuditFilterState[K]) => {
    onChange({ ...value, [key]: v });
  };

  const dateRangeValue: [Dayjs, Dayjs] | null = value.dateRange
    ? [dayjs(value.dateRange[0]), dayjs(value.dateRange[1])]
    : null;

  return (
    <div
      style={{
        background: '#fafafa',
        border: '1px solid #f0f0f0',
        borderRadius: 8,
        padding: '12px 16px',
        marginBottom: 12,
      }}
    >
      <Form layout="vertical" size="small">
        <Row gutter={12} align="bottom">
          <Col flex="auto">
            <Form.Item label="Search" style={{ marginBottom: expanded ? 12 : 0 }}>
              <Input
                allowClear
                placeholder="Search by user, voucher no., invoice no., receipt no., journal no., reference no., entity ID, IP address..."
                prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
                value={value.search}
                onChange={(e) => set('search', e.target.value)}
                onPressEnter={onSearch}
              />
            </Form.Item>
          </Col>
          <Col>
            <Form.Item style={{ marginBottom: expanded ? 12 : 0 }}>
              <Space>
                <Button type="primary" icon={<SearchOutlined />} onClick={onSearch}>
                  Search
                </Button>
                <Button icon={<ReloadOutlined />} onClick={onReset}>
                  Reset
                </Button>
                <Button
                  type="link"
                  size="small"
                  onClick={() => setExpanded((e) => !e)}
                  icon={expanded ? <UpOutlined /> : <DownOutlined />}
                >
                  {expanded ? 'Fewer Filters' : 'More Filters'}
                </Button>
              </Space>
            </Form.Item>
          </Col>
        </Row>

        {expanded && (
          <Row gutter={12}>
            <Col xs={12} sm={8} md={6} lg={4}>
              <Form.Item label="Date Range">
                <DateRangeFilter
                  style={{ width: '100%' }}
                  value={dateRangeValue}
                  onChange={(range) =>
                    set(
                      'dateRange',
                      range && range[0] && range[1]
                        ? [range[0].startOf('day').toISOString(), range[1].endOf('day').toISOString()]
                        : null,
                    )
                  }
                />
              </Form.Item>
            </Col>
            <Col xs={12} sm={8} md={6} lg={4}>
              <Form.Item label="Module">
                <Select
                  allowClear
                  placeholder="All Modules"
                  value={value.module ?? undefined}
                  onChange={(v) => set('module', v ?? null)}
                  options={AUDIT_FILTER_OPTIONS.modules.map((m) => ({
                    value: m,
                    label: MODULE_LABEL[m],
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={12} sm={8} md={6} lg={4}>
              <Form.Item label="Entity Type">
                <Select
                  allowClear
                  placeholder="All Entity Types"
                  value={value.entityType ?? undefined}
                  onChange={(v) => set('entityType', v ?? null)}
                  options={AUDIT_FILTER_OPTIONS.entityTypes.map((e) => ({ value: e, label: e }))}
                />
              </Form.Item>
            </Col>
            <Col xs={12} sm={8} md={6} lg={4}>
              <Form.Item label="Action">
                <Select
                  allowClear
                  placeholder="All Actions"
                  value={value.action ?? undefined}
                  onChange={(v) => set('action', v ?? null)}
                  options={AUDIT_FILTER_OPTIONS.actions.map((a) => ({ value: a, label: a }))}
                />
              </Form.Item>
            </Col>
            <Col xs={12} sm={8} md={6} lg={4}>
              <Form.Item label="User">
                <Select
                  allowClear
                  placeholder="All Users"
                  value={value.user ?? undefined}
                  onChange={(v) => set('user', v ?? null)}
                  options={AUDIT_FILTER_OPTIONS.users.map((u) => ({ value: u, label: u }))}
                />
              </Form.Item>
            </Col>
            <Col xs={12} sm={8} md={6} lg={4}>
              <Form.Item label="Company">
                <Select
                  allowClear
                  placeholder="All Companies"
                  value={value.company ?? undefined}
                  onChange={(v) => set('company', v ?? null)}
                  options={AUDIT_FILTER_OPTIONS.companies.map((c) => ({ value: c, label: c }))}
                />
              </Form.Item>
            </Col>
            <Col xs={12} sm={8} md={6} lg={4}>
              <Form.Item label="Fiscal Period">
                <Select
                  allowClear
                  placeholder="All Periods"
                  value={value.fiscalPeriod ?? undefined}
                  onChange={(v) => set('fiscalPeriod', v ?? null)}
                  options={AUDIT_FILTER_OPTIONS.fiscalPeriods.map((p) => ({ value: p, label: p }))}
                />
              </Form.Item>
            </Col>
            <Col xs={12} sm={8} md={6} lg={4}>
              <Form.Item label="Status">
                <Select
                  allowClear
                  placeholder="All Statuses"
                  value={value.status ?? undefined}
                  onChange={(v) => set('status', v ?? null)}
                  options={AUDIT_FILTER_OPTIONS.statuses.map((s) => ({
                    value: s,
                    label: STATUS_CONFIG[s].label,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={12} sm={8} md={6} lg={4}>
              <Form.Item label="Event Category">
                <Select
                  allowClear
                  placeholder="All Categories"
                  value={value.eventCategory ?? undefined}
                  onChange={(v) => set('eventCategory', v ?? null)}
                  options={AUDIT_FILTER_OPTIONS.categories.map((c) => ({
                    value: c,
                    label: c.replace('_', ' '),
                  }))}
                />
              </Form.Item>
            </Col>
          </Row>
        )}
      </Form>
    </div>
  );
};

export { DEFAULT_AUDIT_FILTERS };
export default AuditFilters;
