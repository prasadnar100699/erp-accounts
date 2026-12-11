import { useState } from 'react';
import { Button, Popover, Space, Typography, message } from 'antd';
import { DownloadOutlined, EyeOutlined, PaperClipOutlined } from '@ant-design/icons';
import { fetchEmployeeAttachment } from '../api/employeeExpenseApi';
import type { EmployeeAttachment } from '../types/employeeExpense.types';

const { Text } = Typography;

export function AttachmentList({ items }: { items: EmployeeAttachment[] }) {
  const [busy, setBusy] = useState<number | null>(null);

  const open = async (attachment: EmployeeAttachment, download: boolean) => {
    setBusy(attachment.documentKey);
    try {
      const blob = await fetchEmployeeAttachment(attachment.documentKey);
      const url = URL.createObjectURL(blob);
      if (download) {
        const link = document.createElement('a');
        link.href = url;
        link.download = attachment.fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      message.error('Attachment not found on server');
    } finally {
      setBusy(null);
    }
  };

  if (!items.length) return <Text type="secondary">No attachments</Text>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxWidth: 320 }}>
      {items.map((attachment) => (
        <Space key={attachment.documentKey} size={4} style={{ justifyContent: 'space-between' }}>
          <Text ellipsis style={{ maxWidth: 190, fontSize: 12 }} title={attachment.fileName}>
            {attachment.fileName}
          </Text>
          <Space size={0}>
            <Button
              size="small"
              type="link"
              icon={<EyeOutlined />}
              loading={busy === attachment.documentKey}
              onClick={() => open(attachment, false)}
            />
            <Button
              size="small"
              type="link"
              icon={<DownloadOutlined />}
              disabled={busy === attachment.documentKey}
              onClick={() => open(attachment, true)}
            />
          </Space>
        </Space>
      ))}
    </div>
  );
}

export function AttachmentCell({ items }: { items?: EmployeeAttachment[] }) {
  const list = items ?? [];
  if (!list.length) return <span className="text-slate-400">—</span>;
  return (
    <Popover title="Attachments" trigger="click" content={<AttachmentList items={list} />}>
      <Button size="small" type="text" icon={<PaperClipOutlined />}>
        {list.length}
      </Button>
    </Popover>
  );
}
