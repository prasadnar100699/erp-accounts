import React, { useEffect, useState } from 'react';
import { Button, Card, ConfigProvider, Input, message, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { EyeOutlined, FileTextOutlined, PrinterOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';

import ExpenseJournalEntryModal from './ExpenseJournalEntryModal';
import MergedStiDetailsModal from './MergedStiDetailsModal';
import { printCashPaymentVoucherPdf } from '../../../cashier/api/cashierApi';
import {
  bookStiGroup,
  fetchMergedItems,
  useMergedStiGroups,
  type MergedStiGroup,
} from '../api/expenseApi';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;
const TAG_STYLE: React.CSSProperties = { margin: 0, fontSize: 11, lineHeight: '18px', padding: '0 6px', fontWeight: 500 };
const ACTION_BTN_STYLE: React.CSSProperties = { height: 22, padding: '0 6px', fontSize: 12 };

const ItemsTable: React.FC<{ groupId: number }> = ({ groupId }) => {
  const [rows, setRows] = useState<any[] | null>(null);

  useEffect(() => {
    fetchMergedItems(groupId).then(setRows).catch(() => setRows([]));
  }, [groupId]);

  return (
    <Table
      size="small"
      rowKey="id"
      pagination={false}
      loading={!rows}
      dataSource={rows ?? []}
      columns={[
        {
          title: 'STI No',
          dataIndex: 'expenseNo',
          render: (v: string) => <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{v}</Text>,
        },
        { title: 'Sales Invoice', dataIndex: 'salesInvoiceNo' },
        { title: 'Contact', dataIndex: 'contactPerson' },
        {
          title: 'Amount',
          dataIndex: 'amount',
          align: 'right',
          render: (value: number) => (
            <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
              {formatCurrency(value)}
            </Text>
          ),
        },
      ]}
    />
  );
};

const MergedStiTab: React.FC = () => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [book, setBook] = useState<MergedStiGroup | null>(null);
  const [viewGroupId, setViewGroupId] = useState<number | null>(null);
  const query = useMergedStiGroups({ search });

  return (
    <>
      <Card
        size="small"
        style={{ marginBottom: 4, borderRadius: 8 }}
        styles={{ body: { padding: '8px 10px' } }}
      >
        <Space size={6}>
          <Input
            size="small"
            placeholder="Payment no, client, STI no…"
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ width: 260 }}
          />
          <Button
            size="small"
            icon={<ReloadOutlined />}
            onClick={() => query.refetch()}
            loading={query.isFetching}
          >
            Refresh
          </Button>
        </Space>
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <ConfigProvider
          theme={{
            components: {
              Table: {
                cellPaddingBlockSM: 3,
                cellPaddingInlineSM: 8,
                cellFontSizeSM: 12,
                headerBg: '#fafafa',
              },
            },
          }}
        >
          <Table<MergedStiGroup>
            rowKey="id"
            size="small"
            loading={query.isLoading}
            dataSource={query.data ?? []}
            scroll={{ x: 1250 }}
            pagination={{ pageSize: 20, size: 'small', showSizeChanger: true }}
            expandable={{
              expandedRowRender: (record) => <ItemsTable groupId={record.id} />,
            }}
            columns={[
              {
                title: 'Payment No',
                dataIndex: 'groupNo',
                width: 150,
                fixed: 'left',
                render: (value) => (
                  <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
                    {value}
                  </Text>
                ),
              },
              {
                title: 'Date',
                dataIndex: 'paymentDate',
                width: 110,
                align: 'center',
                render: (value) => (value ? dayjs(value).format('DD MMM YYYY') : '—'),
              },
              {
                title: 'Client',
                dataIndex: 'clientName',
                width: 200,
                ellipsis: { showTitle: false },
                render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
              },
              { title: 'STIs', dataIndex: 'count', width: 70, align: 'center' },
              {
                title: 'Total',
                dataIndex: 'totalAmount',
                width: 140,
                align: 'right',
                render: (value) => (
                  <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
                    {formatCurrency(value)}
                  </Text>
                ),
              },
              {
                title: 'Posted',
                dataIndex: 'postedAmount',
                width: 135,
                align: 'right',
                render: (value: number) => (
                  <Text
                    style={{
                      fontFamily: 'monospace',
                      fontSize: 12,
                      color: value > 0 ? '#389e0d' : undefined,
                    }}
                  >
                    {formatCurrency(value)}
                  </Text>
                ),
              },
              {
                title: 'Remaining',
                dataIndex: 'remainingAmount',
                width: 140,
                align: 'right',
                render: (value) => (
                  <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>
                    {formatCurrency(value)}
                  </Text>
                ),
              },
              {
                title: 'Receiver',
                dataIndex: 'receiverName',
                width: 150,
                ellipsis: { showTitle: false },
                render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
              },
              {
                title: 'Paid By',
                dataIndex: 'paidByName',
                width: 140,
                ellipsis: { showTitle: false },
                render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
              },
              {
                title: 'STI Numbers',
                dataIndex: 'expenseNos',
                width: 240,
                ellipsis: { showTitle: false },
                render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
              },
              {
                title: 'Accounting',
                dataIndex: 'accountingStatus',
                width: 105,
                align: 'center',
                render: (status: MergedStiGroup['accountingStatus']) => (
                  <Tag
                    color={
                      status === 'POSTED'
                        ? 'green'
                        : status === 'PARTIAL'
                          ? 'blue'
                          : 'orange'
                    }
                    style={TAG_STYLE}
                  >
                    {status}
                  </Tag>
                ),
              },
              {
                title: 'Action',
                key: 'action',
                width: 115,
                align: 'center',
                fixed: 'right',
                render: (_, record) => (
                  <Space size={2}>
                    <Tooltip title="View merged STI details">
                      <Button
                        type="text"
                        size="small"
                        style={ACTION_BTN_STYLE}
                        icon={<EyeOutlined />}
                        onClick={() => setViewGroupId(record.id)}
                      />
                    </Tooltip>
                    <Tooltip
                      title={
                        record.accountingStatus === 'POSTED'
                          ? 'Already fully booked'
                          : record.accountingStatus === 'PARTIAL'
                            ? `Book remaining (${formatCurrency(record.remainingAmount)})`
                            : 'Book merged payment'
                      }
                    >
                      <Button
                        type="text"
                        size="small"
                        style={ACTION_BTN_STYLE}
                        icon={<FileTextOutlined />}
                        disabled={record.accountingStatus === 'POSTED'}
                        onClick={() => setBook(record)}
                      />
                    </Tooltip>
                    <Tooltip title="Print cash voucher">
                      <Button
                        type="text"
                        size="small"
                        style={ACTION_BTN_STYLE}
                        icon={<PrinterOutlined />}
                        onClick={() => {
                          void printCashPaymentVoucherPdf(record.cashTransactionId).catch((error: unknown) => {
                            message.error(
                              error instanceof Error ? error.message : 'Failed to print cash voucher.',
                            );
                          });
                        }}
                      />
                    </Tooltip>
                  </Space>
                ),
              },
            ]}
          />
        </ConfigProvider>
      </Card>

      <ExpenseJournalEntryModal
        open={!!book}
        expense={
          book
            ? {
                id: book.id,
                expenseNo: book.groupNo,
                expenseDate: book.paymentDate,
                client: book.clientName,
                amount: book.remainingAmount,
                status: 'Paid',
                narration: `Being cash paid towards ${book.count} STI expenses - ${book.clientName}`,
              }
            : null
        }
        bookFn={bookStiGroup}
        onClose={() => setBook(null)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['expense'] });
          setBook(null);
        }}
      />
      <MergedStiDetailsModal
        open={viewGroupId != null}
        groupId={viewGroupId}
        onClose={() => setViewGroupId(null)}
      />
    </>
  );
};

export default MergedStiTab;