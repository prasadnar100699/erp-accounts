import type { ReactNode } from 'react';
import { Tag, Typography } from 'antd';
import { EyeOutlined, FileTextOutlined, PlusOutlined } from '@ant-design/icons';

const { Text } = Typography;

const actions = [
  { icon: <EyeOutlined />, label: 'View details', color: '#64748B' },
  { icon: <FileTextOutlined />, label: 'Book expense (purple until booked)', color: '#722ED1' },
  { icon: <PlusOutlined />, label: 'Create payment voucher, directly or after booking', color: '#1677FF' },
];

// Keep these in step with onRow() in AdvanceExpenseTable and ExpenseClaimTable.
const rowColors = [
  { color: '#dcfce7', label: 'Cash paid by Cashier, payment voucher created' },
  { color: '#fef9c3', label: 'Cash paid by Cashier, payment voucher pending' },
  { color: '#ffffff', label: 'All other entries' },
];

// Keep these in step with the table columns and employeeExpense.utils.
const tagGroups: Array<{ title: string; tags: Array<[string | undefined, string, string]> }> = [
  {
    title: 'Approval / Status',
    tags: [
      ['green', 'Approved', 'Approved, closed or completed'],
      ['blue', 'Paid', 'Paid, disbursed or settled'],
      ['orange', 'Pending', 'Pending, submitted or draft'],
      ['red', 'Rejected', 'Rejected or cancelled'],
      [undefined, 'Open', 'Open, overdue or other'],
    ],
  },
  {
    title: 'Payment',
    tags: [
      ['green', 'Cash Paid', 'Cashier has paid the cash'],
      ['green', 'Paid', 'Payment voucher posted'],
      ['orange', 'Pending', 'Cash mode, waiting for Cashier'],
      [undefined, 'Not paid', 'No payment yet'],
    ],
  },
  {
    title: 'Accounting',
    tags: [
      ['purple', 'Journal Voucher', 'Expense booked'],
      ['blue', 'Payment Voucher', 'Payment recorded'],
      [undefined, 'Not booked', 'No voucher yet'],
    ],
  },
  {
    title: 'Nature',
    tags: [
      ['geekblue', 'Fixed', 'From expense master'],
      ['cyan', 'Variable', 'Free-text expense'],
      ['purple', 'Mixed', 'Both fixed and variable lines'],
    ],
  },
  {
    title: 'Payment mode',
    tags: [
      ['green', 'Cash', 'Paid in cash'],
      ['blue', 'IBB M Plus', 'Paid through IBB M Plus'],
      ['purple', 'Mixed', 'More than one mode'],
    ],
  },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <Text strong style={{ fontSize: 12 }}>{title}</Text>
      {children}
    </div>
  );
}

const rowStyle = { display: 'flex', alignItems: 'center', gap: 8 } as const;

export function EmployeeExpenseActionLegend() {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        width: 340,
        maxHeight: '65vh',
        overflowY: 'auto',
      }}
    >
      <Section title="Actions">
        {actions.map((a) => (
          <span key={a.label} style={rowStyle}>
            <span style={{ color: a.color, width: 16 }}>{a.icon}</span>
            <Text style={{ fontSize: 12 }}>{a.label}</Text>
          </span>
        ))}
      </Section>

      <Section title="Row colours">
        {rowColors.map((r) => (
          <span key={r.label} style={rowStyle}>
            <span
              style={{
                width: 16,
                height: 16,
                flexShrink: 0,
                borderRadius: 3,
                border: '1px solid #d9d9d9',
                background: r.color,
              }}
            />
            <Text style={{ fontSize: 12 }}>{r.label}</Text>
          </span>
        ))}
      </Section>

      {tagGroups.map((group) => (
        <Section key={group.title} title={group.title}>
          {group.tags.map(([color, tag, meaning]) => (
            <span key={tag} style={rowStyle}>
              <span style={{ width: 112, flexShrink: 0 }}>
                <Tag color={color} style={{ margin: 0, fontSize: 11 }}>{tag}</Tag>
              </span>
              <Text style={{ fontSize: 12 }}>{meaning}</Text>
            </span>
          ))}
        </Section>
      ))}
    </div>
  );
}