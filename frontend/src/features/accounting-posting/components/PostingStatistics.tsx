import React from 'react';
import { Col, Row, Tag, Tooltip } from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  FileTextOutlined,
  ShoppingCartOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import PostingStatusCard from './PostingStatusCard';
import type { PostingStatusSummary } from '../types/posting.types';

interface PostingStatisticsProps {
  summary: PostingStatusSummary | null;
  loading?: boolean;
}

const PostingStatistics: React.FC<PostingStatisticsProps> = ({ summary, loading }) => {
  const cards = [
    {
      label: 'Pending Purchase Invoices',
      value: <span style={{ color: '#fa8c16' }}>{summary?.pending_purchase_count ?? '—'}</span>,
      icon: <ShoppingCartOutlined style={{ color: '#fa8c16' }} />,
      highlight: (summary?.pending_purchase_count ?? 0) > 0,
      highlightVariant: 'warning' as const,
    },
    {
      label: 'Pending Sales Invoices',
      value: <span style={{ color: '#1677ff' }}>{summary?.pending_sales_count ?? '—'}</span>,
      icon: <FileTextOutlined style={{ color: '#1677ff' }} />,
      highlight: (summary?.pending_sales_count ?? 0) > 0,
      highlightVariant: 'info' as const,
    },
    {
      label: 'Successfully Posted Today',
      value: <span style={{ color: '#52c41a' }}>{summary?.posted_today ?? '—'}</span>,
      icon: <CheckCircleOutlined style={{ color: '#52c41a' }} />,
      highlight: (summary?.posted_today ?? 0) > 0,
      highlightVariant: 'success' as const,
    },
    {
      label: 'Failed Postings',
      value: <span style={{ color: '#cf1322' }}>{summary?.failed_count ?? '—'}</span>,
      icon: <CloseCircleOutlined style={{ color: '#cf1322' }} />,
      highlight: (summary?.failed_count ?? 0) > 0,
      highlightVariant: 'danger' as const,
    },
    {
      label: 'Total Pending',
      value: (
        <span style={{ color: (summary?.total_pending ?? 0) > 0 ? '#fa8c16' : '#8c8c8c' }}>
          {summary?.total_pending ?? '—'}
        </span>
      ),
      icon: <ClockCircleOutlined style={{ color: '#fa8c16' }} />,
      highlight: (summary?.total_pending ?? 0) > 0,
      highlightVariant: 'warning' as const,
    },
    {
      label: 'Last Posting Time',
      value: (
        <span style={{ fontSize: 14, fontWeight: 700, color: '#595959' }}>
          {summary?.last_posting_time
            ? dayjs(summary.last_posting_time).format('HH:mm')
            : '—'}
        </span>
      ),
      badge: summary?.last_posting_time ? (
        <Tooltip title={dayjs(summary.last_posting_time).format('DD-MMM-YYYY HH:mm:ss')}>
          <Tag color="default" style={{ fontSize: 10, cursor: 'default' }}>
            {dayjs(summary.last_posting_time).format('DD-MMM-YYYY')}
          </Tag>
        </Tooltip>
      ) : undefined,
      icon: <ThunderboltOutlined style={{ color: '#8c8c8c' }} />,
    },
  ];

  return (
    <Row gutter={12}>
      {cards.map((c) => (
        <Col flex="1" key={c.label}>
          <PostingStatusCard {...c} />
        </Col>
      ))}
    </Row>
  );
};

export default PostingStatistics;