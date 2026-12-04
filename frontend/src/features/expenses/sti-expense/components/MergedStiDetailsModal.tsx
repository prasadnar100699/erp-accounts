import React, { useEffect, useState } from 'react';
import {
  Button, Descriptions, Divider, Empty, InputNumber, message, Modal,
  Space, Spin, Table, Tag, Typography,
} from 'antd';
import { SaveOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  useMergedStiGroupDetail,
  useUpdateStiGroupItemAmount,
  type MergedStiGroupDetail,
} from '../api/expenseApi';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text, Title } = Typography;

interface Props {
  open: boolean;
  groupId: number | null;
  onClose: () => void;
}

const MergedStiDetailsModal: React.FC<Props> = ({ open, groupId, onClose }) => {
  const { data: detail, isLoading, refetch } = useMergedStiGroupDetail(open ? groupId : null);
  const updateAmount = useUpdateStiGroupItemAmount();
  const [draftAmounts, setDraftAmounts] = useState<Record<number, number>>({});

  useEffect(() => {
    if (!detail) return;
    const next: Record<number, number> = {};
    detail.items.forEach((item) => { next[item.id] = Number(item.amount); });
    setDraftAmounts(next);
  }, [detail]);

  const saveAmount = async (item: MergedStiGroupDetail['items'][number]) => {
    if (!groupId) return;
    const amount = Number(draftAmounts[item.id] ?? item.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      message.error('Merged amount must be greater than zero.');
      return;
    }
    try {
      await updateAmount.mutateAsync({ groupId, itemId: item.id, amount });
      message.success(`Updated ${item.expenseNo} merged amount.`);
      await refetch();
    } catch (error: any) {
      message.error(error?.response?.data?.message ?? 'Could not update merged amount.');
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={1120}
      centered
      destroyOnHidden
      title={detail ? `Merged STI Group — ${detail.groupNo}` : 'Merged STI Group'}
      footer={<Button type="primary" onClick={onClose}>Close</Button>}
    >
      <Spin spinning={isLoading}>
        {!detail && !isLoading ? (
          <Empty description="Merged STI group not found." />
        ) : detail ? (
          <>
            <Descriptions size="small" bordered column={3} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="Group No.">{detail.groupNo}</Descriptions.Item>
              <Descriptions.Item label="Client">{detail.clientName}</Descriptions.Item>
              <Descriptions.Item label="Created">{detail.paymentDate ? dayjs(detail.paymentDate).format('DD-MMM-YYYY') : '—'}</Descriptions.Item>
              <Descriptions.Item label="Invoices">{detail.count}</Descriptions.Item>
              <Descriptions.Item label="Group Total"><Text strong>{formatCurrency(detail.totalAmount)}</Text></Descriptions.Item>
              <Descriptions.Item label="Group JV Total">{formatCurrency(detail.postedAmount)}</Descriptions.Item>
              <Descriptions.Item label="Group JV Remaining">{formatCurrency(detail.remainingAmount)}</Descriptions.Item>
              <Descriptions.Item label="Accounting Status">
                <Tag color={detail.accountingStatus === 'POSTED' ? 'green' : detail.accountingStatus === 'PARTIAL' ? 'blue' : 'orange'}>
                  {detail.accountingStatus}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Group Status"><Tag color="green">{detail.status ?? 'ACTIVE'}</Tag></Descriptions.Item>
            </Descriptions>

            <Title level={5}>Group invoices and editable amounts</Title>
            <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
              Original STI amounts remain unchanged. These amounts form the group total; JVs are recorded against the group, not allocated to individual invoices.
            </Text>
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={detail.items}
              scroll={{ x: 900 }}
              columns={[
                { title: 'STI No.', dataIndex: 'expenseNo', width: 140 },
                { title: 'Sales Invoice', dataIndex: 'salesInvoiceNo', width: 145 },
                { title: 'Contact', dataIndex: 'contactPerson', width: 150, render: (v: string) => v || '—' },
                {
                  title: 'Merged Amount',
                  width: 180,
                  align: 'right' as const,
                  render: (_: unknown, item: MergedStiGroupDetail['items'][number]) => (
                    <InputNumber
                      min={0.01}
                      precision={2}
                      value={draftAmounts[item.id] ?? item.amount}
                      onChange={(value) => setDraftAmounts((prev) => ({ ...prev, [item.id]: Number(value ?? 0) }))}
                      style={{ width: 150 }}
                    />
                  ),
                },
                {
                  title: 'Save',
                  width: 80,
                  align: 'center' as const,
                  render: (_: unknown, item: MergedStiGroupDetail['items'][number]) => (
                    <Button
                      size="small"
                      icon={<SaveOutlined />}
                      loading={updateAmount.isPending}
                      disabled={Number(draftAmounts[item.id] ?? item.amount) === Number(item.amount)}
                      onClick={() => saveAmount(item)}
                    />
                  ),
                },
              ]}
            />

            <Divider />
            <Title level={5}>Group JV history</Title>
            {detail.auditEntries.length ? (
              <Table
                rowKey="id"
                size="small"
                pagination={{ pageSize: 10, size: 'small' }}
                dataSource={detail.auditEntries}
                scroll={{ x: 850 }}
                columns={[
                  { title: 'Voucher No.', dataIndex: 'voucherNumber', width: 150 },
                  { title: 'JV Date', dataIndex: 'voucherDate', width: 115, render: (v: string) => v ? dayjs(v).format('DD-MMM-YYYY') : '—' },
                  { title: 'JV Amount', dataIndex: 'bookedAmount', width: 130, align: 'right' as const, render: (v: number) => <Text strong>{formatCurrency(v)}</Text> },
                  { title: 'Entry Status', dataIndex: 'entryStatus', width: 110, render: (v: string) => <Tag color={v === 'POSTED' ? 'green' : 'default'}>{v}</Tag> },
                  { title: 'Posted By', dataIndex: 'postedByName', width: 140, render: (v: string | null) => v || '—' },
                  { title: 'Narration', dataIndex: 'narration', ellipsis: true, render: (v: string | null) => v || '—' },
                ]}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No JVs created for this group yet." />
            )}
          </>
        ) : null}
      </Spin>
    </Modal>
  );
};

export default MergedStiDetailsModal;
