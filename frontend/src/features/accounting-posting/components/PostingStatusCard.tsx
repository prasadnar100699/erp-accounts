import React from 'react';
import { Card, Typography } from 'antd';

const { Text } = Typography;

interface PostingStatusCardProps {
  label: string;
  value: React.ReactNode;
  valueColor?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  highlight?: boolean;
  highlightVariant?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  size?: 'small' | 'default';
}

const bgMap = {
  success: '#f6ffed',
  warning: '#fffbe6',
  danger: '#fff1f0',
  info: '#e6f4ff',
  neutral: '#fafafa',
};

const borderMap = {
  success: '#b7eb8f',
  warning: '#ffe58f',
  danger: '#ffa39e',
  info: '#91caff',
  neutral: '#f0f0f0',
};

const PostingStatusCard: React.FC<PostingStatusCardProps> = ({
  label,
  value,
  valueColor,
  icon,
  badge,
  highlight,
  highlightVariant = 'neutral',
  size = 'default',
}) => {
  return (
    <Card
      size="small"
      bordered
      style={{
        height: '100%',
        background: highlight ? bgMap[highlightVariant] : '#fafafa',
        borderColor: highlight ? borderMap[highlightVariant] : undefined,
      }}
      bodyStyle={{ padding: size === 'small' ? '8px 12px' : '12px 16px' }}
    >
      <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>
        {icon && <span style={{ marginRight: 6 }}>{icon}</span>}
        {label}
      </Text>
      <div
        style={{
          fontSize: size === 'small' ? 18 : 22,
          fontWeight: 800,
          fontFamily: 'monospace',
          color: valueColor || '#1f1f1f',
          lineHeight: 1.2,
        }}
      >
        {value}
      </div>
      {badge && <div style={{ marginTop: 4 }}>{badge}</div>}
    </Card>
  );
};

export default PostingStatusCard;