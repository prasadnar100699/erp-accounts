import { Alert, Button } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import type { EmployeeLedger } from '../api/employeeExpenseApi';

interface Props {
  employeeName?: string | null;
  ledger: EmployeeLedger | null;
  loading: boolean;
  side: 'Cr' | 'Dr';
  onCreate: () => void;
}

export function EmployeeLedgerBanner({ employeeName, ledger, loading, side, onCreate }: Props) {
  if (loading) return null;

  if (ledger) {
    return (
      <Alert
        type="success"
        showIcon
        style={{ marginBottom: 12 }}
        message={`Employee ledger: ${ledger.code ? `${ledger.code} - ` : ''}${ledger.name}`}
        description={`Auto-selected as the ${side} line for ${employeeName || 'this employee'}.`}
      />
    );
  }

  return (
    <Alert
      type="warning"
      showIcon
      style={{ marginBottom: 12 }}
      message={`No ledger exists for ${employeeName || 'this employee'}`}
      description="Create the employee ledger first. It will be saved against the employee and reused for every future entry."
      action={
        <Button size="small" type="primary" icon={<PlusOutlined />} onClick={onCreate}>
          Create employee ledger
        </Button>
      }
    />
  );
}