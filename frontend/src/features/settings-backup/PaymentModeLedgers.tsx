import { useState, useEffect } from "react";
import {
  Table,
  Button,
  Modal,
  Form,
  Input,
  Select,
  Space,
  Tag,
  message,
  Spin,
  Row,
  Col,
  Typography,
  Tooltip,
} from "antd";
import {
  PlusOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import api from "@/lib/api";

const { Title, Text } = Typography;

interface ChartOfAccount {
  id: number;
  code: string;
  name: string;
  account_type: string;
  allow_posting?: boolean;
  is_group?: boolean;
}

interface PaymentMode {
  id: number;
  name: string;
  ledger_account_id?: number;
  ledger_account?: ChartOfAccount;
  is_active: boolean;
}

export const PaymentModeLedgers: React.FC = () => {
  const [paymentModeForm] = Form.useForm();

  const [paymentModes, setPaymentModes] = useState<PaymentMode[]>([]);
  const [accounts, setAccounts] = useState<ChartOfAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [modesRes, accountsRes] = await Promise.all([
        api.get("/accounting/payment-modes").catch(err => {
          throw new Error(`Failed to load payment modes: ${err.response?.data?.detail || err.message}`);
        }),
        api.get("/accounting/chart-of-accounts?is_active=true").catch(err => {
          throw new Error(`Failed to load chart of accounts: ${err.response?.data?.detail || err.message}`);
        }),
      ]);

      setPaymentModes(modesRes.data || []);
      setAccounts(accountsRes.data.data || accountsRes.data || []);
    } catch (err: any) {
      message.error(err.message || "Failed to load data");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const updatePaymentModeLedger = async (mode: PaymentMode, accountId?: number) => {
    try {
      await api.put(`/accounting/payment-modes/${mode.id}/ledger`, {
        ledger_account_id: accountId || null,
      });
      message.success(`Ledger updated for ${mode.name}`);
      loadData();
    } catch (err) {
      message.error("Failed to update ledger mapping");
    }
  };

  const handleAddPaymentMode = async () => {
    try {
      const values = await paymentModeForm.validateFields();
      setLoading(true);

      await api.post("/accounting/payment-modes", {
        name: values.name,
        description: values.description || null,
        ledger_account_id: values.ledger_account_id || null,
      });

      message.success("Payment mode created successfully");
      setModalVisible(false);
      paymentModeForm.resetFields();
      loadData();
    } catch (err: any) {
      let errorMsg = "Failed to create payment mode";
      if (err.response?.data?.detail) {
        const detail = err.response.data.detail;
        if (Array.isArray(detail)) {
          errorMsg = detail.map((e: any) => e.msg || e.message).join(", ");
        } else if (typeof detail === "string") {
          errorMsg = detail;
        } else if (typeof detail === "object" && detail.message) {
          errorMsg = detail.message;
        }
      }
      message.error(errorMsg);
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const columns: ColumnsType<PaymentMode> = [
    {
      title: "Payment Mode",
      dataIndex: "name",
      key: "name",
      width: 200,
      render: (text) => <strong>{text}</strong>,
    },
    {
      title: "Ledger Account",
      key: "ledger_account",
      width: 300,
      render: (_, record) =>
        record.ledger_account ? (
          `${record.ledger_account.code} - ${record.ledger_account.name}`
        ) : (
          <Text type="secondary">Not Mapped</Text>
        ),
    },
    {
      title: "Status",
      dataIndex: "is_active",
      key: "is_active",
      width: 100,
      render: (active: boolean) => (
        <Tag color={active ? "success" : "default"}>{active ? "Active" : "Inactive"}</Tag>
      ),
    },
    {
      title: "Actions",
      key: "actions",
      width: 220,
      render: (_, record) => (
        <Tooltip title="Select a ledger account for this payment mode">
          <Select
            placeholder="Select ledger account"
            value={record.ledger_account_id}
            style={{ width: 200 }}
            onChange={(val) => updatePaymentModeLedger(record, val)}
            allowClear
            showSearch
            optionFilterProp="children"
          >
            {accounts.map((acc) => (
              <Select.Option key={acc.id} value={acc.id}>
                {acc.code} - {acc.name} ({acc.account_type})
              </Select.Option>
            ))}
          </Select>
        </Tooltip>
      ),
    },
  ];

  return (
    <div className="p-6">
      <Row justify="space-between" align="middle" className="mb-6">
        <Title level={4} style={{ margin: 0 }}>
          Payment Mode Ledger Mapping
        </Title>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={loadData}>
            Refresh
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              paymentModeForm.resetFields();
              setModalVisible(true);
            }}
          >
            New Payment Mode
          </Button>
        </Space>
      </Row>

      <Spin spinning={loading}>
        <Table
          columns={columns}
          dataSource={paymentModes}
          rowKey="id"
          pagination={{ pageSize: 12 }}
          scroll={{ y: 500 }}
          locale={{ emptyText: "No payment modes configured" }}
        />
      </Spin>

      <Modal
        title="Add New Payment Mode"
        open={modalVisible}
        onCancel={() => setModalVisible(false)}
        footer={[
          <Button key="cancel" onClick={() => setModalVisible(false)}>
            Cancel
          </Button>,
          <Button
            key="submit"
            type="primary"
            loading={loading}
            onClick={handleAddPaymentMode}
          >
            Create Payment Mode
          </Button>,
        ]}
        width={500}
      >
        <Form
          form={paymentModeForm}
          layout="vertical"
          autoComplete="off"
        >
          <Form.Item
            label="Payment Mode Name"
            name="name"
            rules={[{ required: true, message: "Please enter payment mode name" }]}
          >
            <Input placeholder="e.g. Cash, Bank Transfer, Credit Card" />
          </Form.Item>

          <Form.Item
            label="Description"
            name="description"
          >
            <Input.TextArea rows={3} placeholder="Optional description" />
          </Form.Item>

          <Form.Item
            label="Ledger Account"
            name="ledger_account_id"
          >
            <Select
              placeholder="Select a ledger account (optional)"
              showSearch
              optionFilterProp="children"
              allowClear
            >
              {accounts.map((acc) => (
                <Select.Option key={acc.id} value={acc.id}>
                  {acc.code} - {acc.name} ({acc.account_type})
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default PaymentModeLedgers;
