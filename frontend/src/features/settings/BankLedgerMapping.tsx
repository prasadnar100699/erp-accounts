import { useState, useEffect } from "react";
import {
  Table,
  Button,
  Modal,
  Form,
  Select,
  Space,
  Tag,
  message,
  Spin,
  Card,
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

interface BankLedgerMapping {
  id: number;
  bank_id: number;
  bank_name: string;
  account_number?: string;
  account_holder?: string;
  branch?: string;
  ledger_account_id?: number;
  ledger_code?: string;
  ledger_name?: string;
  is_default: boolean;
}

interface Bank {
  bank_id: number;
  bank_name: string;
  account_number?: string;
  account_holder?: string;
  branch?: string;
}

export const BankLedgerMapping: React.FC = () => {
  const [bankMappingForm] = Form.useForm();

  const [bankLedgerMappings, setBankLedgerMappings] = useState<BankLedgerMapping[]>([]);
  const [accounts, setAccounts] = useState<ChartOfAccount[]>([]);
  const [availableBanks, setAvailableBanks] = useState<Bank[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [mappingsRes, accountsRes, banksRes] = await Promise.all([
        api.get("/banks/bank-ledger-mapping").catch(err => {
          throw new Error(`Failed to load bank ledger mappings: ${err.response?.data?.detail || err.message}`);
        }),
        api.get("/accounting/chart-of-accounts?is_active=true").catch(err => {
          throw new Error(`Failed to load chart of accounts: ${err.response?.data?.detail || err.message}`);
        }),
        api.get("/banks").catch(err => {
          throw new Error(`Failed to load banks: ${err.response?.data?.detail || err.message}`);
        }),
      ]);

      setBankLedgerMappings(mappingsRes.data || []);
      setAccounts(accountsRes.data.data || accountsRes.data || []);
      setAvailableBanks(banksRes.data || []);
    } catch (err: any) {
      message.error(err.message || "Failed to load data");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const updateBankLedgerMapping = async (mapping: BankLedgerMapping, accountId?: number) => {
    try {
      await api.post(`/banks/bank-ledger-mapping`, {
        bank_id: mapping.bank_id,
        ledger_account_id: accountId || null,
        is_default: true,
      });
      message.success(`Ledger account updated for ${mapping.bank_name}`);
      loadData();
    } catch (err) {
      message.error("Failed to update bank ledger mapping");
      console.error(err);
    }
  };

  const handleAddBankMapping = async () => {
    try {
      const values = await bankMappingForm.validateFields();
      setLoading(true);

      await api.post(`/banks/bank-ledger-mapping`, {
        bank_id: values.bank_id,
        ledger_account_id: values.ledger_account_id,
        is_default: true,
      });

      message.success("Bank ledger mapping created successfully");
      setModalVisible(false);
      bankMappingForm.resetFields();
      loadData();
    } catch (err: any) {
      let errorMsg = "Failed to create bank ledger mapping";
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

  const columns: ColumnsType<BankLedgerMapping> = [
    {
      title: "Bank Name",
      dataIndex: "bank_name",
      key: "bank_name",
      width: 200,
      render: (text) => <strong>{text}</strong>,
    },
    {
      title: "Account Number",
      dataIndex: "account_number",
      key: "account_number",
      width: 150,
      render: (text) => text || <Text type="secondary">-</Text>,
    },
    {
      title: "Account Holder",
      dataIndex: "account_holder",
      key: "account_holder",
      width: 180,
      render: (text) => text || <Text type="secondary">-</Text>,
    },
    {
      title: "Branch",
      dataIndex: "branch",
      key: "branch",
      width: 150,
      render: (text) => text || <Text type="secondary">-</Text>,
    },
    {
      title: "Mapped COA Account",
      key: "ledger_account",
      width: 300,
      render: (_, record) =>
        record.ledger_code ? (
          <Tag color="green">
            {record.ledger_code} - {record.ledger_name}
          </Tag>
        ) : (
          <Tag color="orange">Not Mapped</Tag>
        ),
    },
    {
      title: "Actions",
      key: "actions",
      width: 250,
      render: (_, record) => (
        <Tooltip title="Select a bank/cash account from Chart of Accounts">
          <Select
            placeholder="Select COA account"
            value={record.ledger_account_id}
            style={{ width: 230 }}
            onChange={(val) => updateBankLedgerMapping(record, val)}
            allowClear
            showSearch
            optionFilterProp="children"
          >
            {accounts
              .filter((acc) => acc.account_type === "ASSET" && acc.allow_posting === true)
              .map((acc) => (
                <Select.Option key={acc.id} value={acc.id}>
                  {acc.code} - {acc.name}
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
          Bank Ledger Mapping Configuration
        </Title>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={loadData}>
            Refresh
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              bankMappingForm.resetFields();
              setModalVisible(true);
            }}
          >
            Add Mapping
          </Button>
        </Space>
      </Row>

      <Spin spinning={loading}>
        <div style={{ marginBottom: 20 }}>
          <Card type="inner" style={{ backgroundColor: "#f0f5ff", borderColor: "#1890ff" }}>
            <Row gutter={16}>
              <Col span={24}>
                <Text strong>Bank to COA Account Mapping</Text>
                <br />
                <Text type="secondary" style={{ fontSize: "12px" }}>
                  Configure which Chart of Accounts (bank/cash account) each company bank account should deposit to.
                  This mapping is used during payment receipt to automatically select the deposit account.
                </Text>
              </Col>
            </Row>
          </Card>
        </div>

        <Table
          columns={columns}
          dataSource={bankLedgerMappings}
          rowKey="bank_id"
          pagination={{ pageSize: 12 }}
          scroll={{ y: 500 }}
          locale={{ emptyText: "No bank ledger mappings found" }}
        />
      </Spin>

      <Modal
        title="Add Bank Ledger Mapping"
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
            onClick={handleAddBankMapping}
          >
            Create Mapping
          </Button>,
        ]}
        width={500}
      >
        <Form
          form={bankMappingForm}
          layout="vertical"
          autoComplete="off"
        >
          <Form.Item
            label="Select Bank"
            name="bank_id"
            rules={[{ required: true, message: "Please select a bank" }]}
          >
            <Select
              placeholder="Choose a company bank account"
              showSearch
              optionFilterProp="children"
            >
              {availableBanks.map((bank) => (
                <Select.Option key={bank.bank_id} value={bank.bank_id}>
                  {bank.bank_name} {bank.account_number ? `(${bank.account_number})` : ""}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item
            label="Select COA Account"
            name="ledger_account_id"
            rules={[{ required: true, message: "Please select a chart of accounts" }]}
          >
            <Select
              placeholder="Choose a bank/cash account from COA"
              showSearch
              optionFilterProp="children"
            >
              {accounts
                .filter((acc) => acc.account_type === "ASSET" && acc.allow_posting === true)
                .map((acc) => (
                  <Select.Option key={acc.id} value={acc.id}>
                    {acc.code} - {acc.name}
                  </Select.Option>
                ))}
            </Select>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default BankLedgerMapping;
