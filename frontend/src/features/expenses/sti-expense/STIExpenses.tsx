import { Typography } from 'antd';
import MergedStiTab from './components/MergedStiTab';

export default function STIExpenses() {
  return (
    <div style={{ background: '#fff', minHeight: '100%' }}>
      <Typography.Title level={5} style={{ margin: 0, padding: '10px 20px' }}>
        SI Expenses
      </Typography.Title>
      <MergedStiTab />
    </div>
  );
}