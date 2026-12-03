import { Button, Empty } from 'antd';
import { PlusOutlined, FilterOutlined } from '@ant-design/icons';

interface Props {
  hasFilters: boolean;
  onReset: () => void;
  onCreate: () => void;
}

export function PurchaseExpenseEmptyState({ hasFilters, onReset, onCreate }: Props) {
  return (
    <div className="flex flex-1 items-center justify-center py-20">
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          hasFilters
            ? 'No purchase expenses match the current filters'
            : 'No purchase expenses dated today'
        }
      >
        {hasFilters ? (
          <Button icon={<FilterOutlined />} onClick={onReset}>
            Clear filters
          </Button>
        ) : (
          <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>
            Create Purchase Expense
          </Button>
        )}
      </Empty>
    </div>
  );
}