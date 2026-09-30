import React from 'react';
import { Tooltip, Typography } from 'antd';

const { Text } = Typography;

type StepState = 'pending' | 'active' | 'done';

type ProgressStep = {
  label: string;
  state: StepState;
};

const stepColor = (state: StepState) =>
  state === 'done'
    ? '#52c41a'
    : state === 'active'
      ? '#1677FF'
      : '#d9d9d9';

const StepDot: React.FC<{ state: StepState }> = ({ state }) => (
  <span
    style={{
      width: 7,
      height: 7,
      borderRadius: '50%',
      display: 'inline-block',
      flexShrink: 0,
      background: stepColor(state),
    }}
  />
);

const stateLabel = (state: StepState) =>
  state === 'done'
    ? 'Done'
    : state === 'active'
      ? 'In progress'
      : 'Not started';

function ProgressSteps({ steps }: { steps: ProgressStep[] }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 4,
        marginTop: 4,
      }}
    >
      {steps.map((step, index) => (
        <React.Fragment key={step.label}>
          {index > 0 && (
            <span
              style={{
                width: 10,
                height: 1,
                background: '#d9d9d9',
              }}
            />
          )}

          <Tooltip title={`${step.label}: ${stateLabel(step.state)}`}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <StepDot state={step.state} />
              <Text
                type="secondary"
                style={{
                  fontSize: 10,
                  whiteSpace: 'nowrap',
                }}
              >
                {step.label}
              </Text>
            </span>
          </Tooltip>
        </React.Fragment>
      ))}
    </div>
  );
}

export interface PurchaseExpenseProgressProps {
  mode: 'bank' | 'cash';
  expenseBooked?: boolean;
  expenseJournalPosted?: boolean;
  paymentCreated?: boolean;
  paymentPosted?: boolean;
  cashPaid?: boolean;
  cashAllocated?: boolean;
  cancelled?: boolean;
}

/**
 * Payroll-style progress indicator for Purchase Expense workflows.
 *
 * Bank / Cheque:
 *   Expense booked -> Payment created -> Payment posted
 *
 * Cash Allocation:
 *   Expense booked -> Cash paid -> Cash allocated
 */
export function PurchaseExpenseProgress({
  mode,
  expenseBooked = false,
  expenseJournalPosted = false,
  paymentCreated = false,
  paymentPosted = false,
  cashPaid = false,
  cashAllocated = false,
  cancelled = false,
}: PurchaseExpenseProgressProps) {
  if (cancelled) {
    return (
      <div style={{ marginTop: 4 }}>
        <Tooltip title="Cancelled">
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <StepDot state="pending" />
            <Text type="danger" style={{ fontSize: 10 }}>
              Cancelled
            </Text>
          </span>
        </Tooltip>
      </div>
    );
  }

  // IMPORTANT: "expense booked" is DONE only when the backend explicitly
  // says the expense has been booked. A false value means the booking step
  // is still in progress; it must never be treated as booked.
  const bookedState: StepState = expenseBooked
    ? 'done'
    : 'active';

  if (mode === 'bank') {
    const paymentCreatedState: StepState = !paymentCreated
      ? expenseBooked
        ? 'active'
        : 'pending'
      : 'done';

    const paymentPostedState: StepState = paymentPosted
      ? 'done'
      : paymentCreated
        ? 'active'
        : 'pending';

    return (
      <ProgressSteps
        steps={[
          { label: 'Expense booked', state: bookedState },
          { label: 'Payment created', state: paymentCreatedState },
          { label: 'Payment posted', state: paymentPostedState },
        ]}
      />
    );
  }

  const cashPaidState: StepState = cashPaid
    ? 'done'
    : expenseBooked
      ? 'active'
      : 'pending';

  const cashAllocatedState: StepState = cashAllocated
    ? 'done'
    : cashPaid
      ? 'active'
      : 'pending';

  return (
    <ProgressSteps
      steps={[
        { label: 'Expense booked', state: bookedState },
        { label: 'Cash paid', state: cashPaidState },
        { label: 'Cash allocated', state: cashAllocatedState },
      ]}
    />
  );
}
