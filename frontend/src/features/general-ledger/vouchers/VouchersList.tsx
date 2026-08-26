
import React, { useState } from 'react';
import { Button, Modal, Table } from 'antd';
import ContraVoucher from './ContraVoucher';
import VoucherViewDialog from './VoucherViewDialog';

const VouchersList: React.FC = () => {
  const [contraOpen, setContraOpen] = useState(false);
  const [viewVoucher, setViewVoucher] = useState<string | null>(null);

  return (
    <div>
      <h2>Vouchers List</h2>
      <Button type="primary" onClick={() => setContraOpen(true)}>
        New Contra Voucher
      </Button>
      <Modal
        open={contraOpen}
        onCancel={() => setContraOpen(false)}
        footer={null}
        destroyOnClose
        width={900}
      >
        <ContraVoucher open={contraOpen} onClose={() => setContraOpen(false)} />
      </Modal>

      {/* Vouchers Table */}
      <Table
        dataSource={vouchers}
        rowKey="voucher_number"
        columns={[
          { title: 'Voucher No', dataIndex: 'voucher_number' },
          { title: 'Type', dataIndex: 'voucher_type' },
          { title: 'Date', dataIndex: 'date' },
          { title: 'Status', dataIndex: 'status' },
          // { title: 'Source', dataIndex: 'source' },
          { title: 'Reference', dataIndex: 'reference_number' },
          { title: 'Description', dataIndex: 'description' },
          {
            title: 'Actions',
            render: (_, record) => (
              <Button icon={<span role="img" aria-label="view">👁</span>} onClick={() => setViewVoucher(record.voucher_number)} />
            ),
          },
        ]}
        style={{ marginTop: 24 }}
      />

      {/* View Voucher Dialog */}
      <VoucherViewDialog
        voucherNumber={viewVoucher}
        open={!!viewVoucher}
        onClose={() => setViewVoucher(null)}
      />
    </div>
  );
};

export default VouchersList;
