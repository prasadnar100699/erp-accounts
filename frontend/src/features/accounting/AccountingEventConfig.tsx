/**
 * Accounting Configuration - Single Screen (Fixed & Complete)
 * 
 * Unified ERP-style page:
 * - Accounting Events list
 * - Event Mapping configuration (drawer with full lines)
 * - Payment Mode Ledger mapping (inline select)
 */

import { useState, useEffect } from "react";
import {
  Table,
  Tabs,
  Button,
  Drawer,
  Form,
  Input,
  Select,
  Checkbox,
  Space,
  Card,
  Badge,
  Tag,
  Popconfirm,
  InputNumber,
  message,
  Spin,
  Tooltip,
  Row,
  Col,
  Typography,
  Modal,
} from "antd";
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  ReloadOutlined,
  SettingOutlined,
  ExclamationCircleOutlined,
} from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import api from "@/lib/api";

const { Title, Text } = Typography;

// ─────────────────────────────────────────────────────────────────────
// Types (matching your backend schemas)
// ─────────────────────────────────────────────────────────────────────

interface ChartOfAccount {
  id: number;
  code: string;
  name: string;
  account_type: string;
  allow_posting?: boolean;
  is_group?: boolean;
}

interface AccountingEvent {
  id: number;
  event_code: string;
  event_name: string;
  description?: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  mapping_lines?: MappingLine[];
  mapping_count?: number; // computed in frontend
}

interface MappingLine {
  id: number;
  event_id: number;
  account_id?: number;
  entry_type: "DEBIT" | "CREDIT";
  sequence: number;
  source_field?: string;
  is_dynamic?: boolean;
  dynamic_source?: string;
  description?: string;
  account?: ChartOfAccount;
}

interface PaymentMode {
  id: number;
  name: string;
  ledger_account_id?: number;
  ledger_account?: ChartOfAccount;
  is_active: boolean;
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

// ─────────────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────────────

export default function AccountingEventConfig() {
  const [form] = Form.useForm<AccountingEvent>();
  const [mappingForm] = Form.useForm<Partial<MappingLine>>();

  // Data
  const [events, setEvents] = useState<AccountingEvent[]>([]);
  const [accounts, setAccounts] = useState<ChartOfAccount[]>([]);
  const [paymentModes, setPaymentModes] = useState<PaymentMode[]>([]);
  const [bankLedgerMappings, setBankLedgerMappings] = useState<BankLedgerMapping[]>([]);
  const [availableBanks, setAvailableBanks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // UI State
  const [activeTab, setActiveTab] = useState("events");
  const [eventDrawerVisible, setEventDrawerVisible] = useState(false);
  const [mappingDrawerVisible, setMappingDrawerVisible] = useState(false);
  const [bankMappingModalVisible, setBankMappingModalVisible] = useState(false);
  const [paymentModeModalVisible, setPaymentModeModalVisible] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<AccountingEvent | null>(null);
  const [editingMapping, setEditingMapping] = useState<MappingLine | null>(null);
  const [bankMappingForm] = Form.useForm();
  const [paymentModeForm] = Form.useForm();

  // Load all base data once
  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [eventsRes, accountsRes, modesRes, banksRes, mappingsRes] = await Promise.all([
        api.get("/accounting/events").catch(err => {
          console.error("[ERROR] /accounting/events failed:", err.response?.status, err.response?.data);
          throw new Error(`Failed to load accounting events: ${err.response?.data?.detail || err.message}`);
        }),
        api.get("/accounting/chart-of-accounts?is_active=true").catch(err => {
          console.error("[ERROR] /accounting/chart-of-accounts failed:", err.response?.status, err.response?.data);
          throw new Error(`Failed to load chart of accounts: ${err.response?.data?.detail || err.message}`);
        }),
        api.get("/accounting/payment-modes").catch(err => {
          console.error("[ERROR] /accounting/payment-modes failed:", err.response?.status, err.response?.data);
          throw new Error(`Failed to load payment modes: ${err.response?.data?.detail || err.message}`);
        }),
        api.get("/banks").catch(err => {
          console.error("[ERROR] /banks failed:", err.response?.status, err.response?.data);
          throw new Error(`Failed to load banks: ${err.response?.data?.detail || err.message}`);
        }),
        api.get("/banks/bank-ledger-mapping").catch(err => {
          console.error("[ERROR] /banks/bank-ledger-mapping failed:", err.response?.status, err.response?.data);
          throw new Error(`Failed to load bank ledger mappings: ${err.response?.data?.detail || err.message}`);
        }),
      ]);

      // Enrich with mapping count (safe even if mapping_lines missing in list)
      const enriched = eventsRes.data.map((ev: AccountingEvent) => ({
        ...ev,
        mapping_count: ev.mapping_lines?.length || 0,
      }));

      setEvents(enriched);
      setAccounts(accountsRes.data.data || accountsRes.data || []);
      setPaymentModes(modesRes.data || []);
      setAvailableBanks(banksRes.data || []);
      setBankLedgerMappings(mappingsRes.data || []);
    } catch (err: any) {
      const errorMsg = err.message || "Failed to load configuration data";
      message.error(errorMsg);
      console.error("[FINAL ERROR]", errorMsg);
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────
  // Event CRUD
  // ─────────────────────────────────────────────────────────────────────

  const openEventDrawer = (event?: AccountingEvent) => {
    setSelectedEvent(event || null);
    form.resetFields();
    if (event) form.setFieldsValue(event);
    setEventDrawerVisible(true);
  };

  const saveEvent = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);

      if (selectedEvent) {
        await api.put(`/accounting/events/${selectedEvent.id}`, values);
        message.success("Event updated");
      } else {
        await api.post("/accounting/events", values);
        message.success("Event created");
      }

      setEventDrawerVisible(false);
      loadAllData();
    } catch (err: any) {
      message.error(err.response?.data?.detail || "Failed to save event");
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────
  // Mapping Drawer + CRUD
  // ─────────────────────────────────────────────────────────────────────

  const openMappingDrawer = async (event: AccountingEvent) => {
    setLoading(true);
    try {
      // Fetch FULL event with mapping_lines
      const res = await api.get(`/accounting/events/${event.id}`);
      setSelectedEvent(res.data);
      setEditingMapping(null);
      mappingForm.resetFields();
      setMappingDrawerVisible(true);
    } catch (err) {
      message.error("Failed to load event details");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const editMappingLine = (line: MappingLine) => {
    setEditingMapping(line);
    mappingForm.setFieldsValue({
      ...line,
      account_id: line.account_id || undefined,
    });
  };

  const saveMappingLine = async () => {
    if (!selectedEvent) return;

    try {
      const values = await mappingForm.validateFields();
      setLoading(true);

      const payload = {
        ...values,
        event_id: selectedEvent.id,
      };

      if (editingMapping) {
        await api.put(`/accounting/mapping-lines/${editingMapping.id}`, payload);
        message.success("Mapping line updated");
      } else {
        await api.post(`/accounting/events/${selectedEvent.id}/mapping-lines`, payload);
        message.success("Mapping line added");
      }

      // Refresh drawer content
      const res = await api.get(`/accounting/events/${selectedEvent.id}`);
      setSelectedEvent(res.data);
      
      setEditingMapping(null);
      mappingForm.resetFields();
      mappingForm.setFieldsValue({ sequence: suggestNextSequence() });
    } catch (err: any) {
      message.error(err.response?.data?.detail || "Failed to save mapping line");
    } finally {
      setLoading(false);
    }
  };

  const deleteMappingLine = async (lineId: number) => {
    try {
      setLoading(true);
      await api.delete(`/accounting/mapping-lines/${lineId}`);
      message.success("Mapping line deleted");

      // Refresh drawer
      if (selectedEvent) {
        const res = await api.get(`/accounting/events/${selectedEvent.id}`);
        setSelectedEvent(res.data);
      }
    } catch (err) {
      message.error("Failed to delete mapping line");
    } finally {
      setLoading(false);
    }
  };

  const suggestNextSequence = () => {
    if (!selectedEvent?.mapping_lines?.length) return 10;
    const maxSeq = Math.max(...selectedEvent.mapping_lines.map(l => l.sequence || 0));
    return maxSeq + 10;
  };

  // ─────────────────────────────────────────────────────────────────────
  // Payment Mode Ledger Mapping
  // ─────────────────────────────────────────────────────────────────────

  const updatePaymentModeLedger = async (mode: PaymentMode, accountId?: number) => {
    try {
      await api.put(`/accounting/payment-modes/${mode.id}/ledger`, {
        ledger_account_id: accountId || null,
      });
      message.success(`Ledger updated for ${mode.name}`);
      loadAllData();
    } catch (err) {
      message.error("Failed to update ledger mapping");
    }
  };

  // ─────────────────────────────────────────────────────────────────────
  // Payment Mode Management
  // ─────────────────────────────────────────────────────────────────────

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
      setPaymentModeModalVisible(false);
      paymentModeForm.resetFields();
      loadAllData();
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

  // ─────────────────────────────────────────────────────────────────────
  // Bank Ledger Mapping
  // ─────────────────────────────────────────────────────────────────────

  const updateBankLedgerMapping = async (mapping: BankLedgerMapping, accountId?: number) => {
    try {
      await api.post(`/banks/bank-ledger-mapping`, {
        bank_id: mapping.bank_id,
        ledger_account_id: accountId || null,
        is_default: true,
      });
      message.success(`Ledger account updated for ${mapping.bank_name}`);
      loadAllData();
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
      setBankMappingModalVisible(false);
      bankMappingForm.resetFields();
      loadAllData();
    } catch (err: any) {
      let errorMsg = "Failed to create bank ledger mapping";
      if (err.response?.data?.detail) {
        const detail = err.response.data.detail;
        // Handle validation errors which come as array of objects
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

  // ─────────────────────────────────────────────────────────────────────
  // Table Columns
  // ─────────────────────────────────────────────────────────────────────

  const eventColumns: ColumnsType<AccountingEvent> = [
    {
      title: "Event Code",
      dataIndex: "event_code",
      key: "event_code",
      width: 160,
      render: (text) => <Tag color="blue">{text}</Tag>,
    },
    {
      title: "Event Name",
      dataIndex: "event_name",
      key: "event_name",
      width: 220,
    },
    {
      title: "Description",
      dataIndex: "description",
      key: "description",
      ellipsis: true,
    },
    {
      title: "Mappings",
      key: "mapping_count",
      width: 100,
      render: (_, record) => (
        <Badge
          count={record.mapping_lines?.length || record.mapping_count || 0}
          showZero
          color={(record.mapping_lines?.length || 0) > 0 ? "green" : "default"}
        />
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
      width: 180,
      render: (_, record) => (
        <Space size="small">
          <Tooltip title="Edit Event">
            <Button icon={<EditOutlined />} size="small" onClick={() => openEventDrawer(record)} />
          </Tooltip>
          <Tooltip title="Configure Mappings">
            <Button
              icon={<SettingOutlined />}
              size="small"
              type="primary"
              onClick={() => openMappingDrawer(record)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  const mappingColumns: ColumnsType<MappingLine> = [
    {
      title: "Seq",
      dataIndex: "sequence",
      key: "sequence",
      width: 60,
      sorter: (a, b) => a.sequence - b.sequence,
    },
    {
      title: "Account",
      key: "account",
      width: 220,
      render: (_, record) =>
        record.is_dynamic ? (
          <Tag color="purple">{record.dynamic_source?.replace(/_/g, " ") || "Dynamic"}</Tag>
        ) : record.account ? (
          `${record.account.code} - ${record.account.name}`
        ) : (
          <Text type="secondary">Not set</Text>
        ),
    },
    {
      title: "Type",
      dataIndex: "entry_type",
      key: "entry_type",
      width: 90,
      render: (type: string) => (
        <Tag color={type === "DEBIT" ? "error" : "success"}>{type}</Tag>
      ),
    },
    {
      title: "Source Field",
      dataIndex: "source_field",
      key: "source_field",
      width: 140,
      render: (text) => text || <Text type="secondary">-</Text>,
    },
    {
      title: "Description",
      dataIndex: "description",
      key: "description",
      ellipsis: true,
    },
    {
      title: "Actions",
      key: "actions",
      width: 140,
      render: (_, record) => (
        <Space size="small">
          <Button icon={<EditOutlined />} size="small" onClick={() => editMappingLine(record)} />
          <Popconfirm
            title="Delete this mapping line?"
            icon={<ExclamationCircleOutlined style={{ color: "red" }} />}
            onConfirm={() => deleteMappingLine(record.id)}
            okText="Yes"
            cancelText="No"
          >
            <Button icon={<DeleteOutlined />} size="small" danger />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const paymentModeColumns: ColumnsType<PaymentMode> = [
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
      ),
    },
  ];

  const bankLedgerMappingColumns: ColumnsType<BankLedgerMapping> = [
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
      ),
    },
  ];

  return (
    <div className="p-6 bg-gray-50 min-h-screen">
      <Card
        title={
          <Row justify="space-between" align="middle">
            <Title level={4} style={{ margin: 0 }}>
              Accounting Configuration
            </Title>
            <Space>
              <Button icon={<ReloadOutlined />} onClick={loadAllData}>
                Refresh All
              </Button>
            </Space>
          </Row>
        }
      >
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          size="large"
          tabBarExtraContent={
            activeTab === "events" ? (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => openEventDrawer()}
              >
                New Event
              </Button>
            ) : activeTab === "payment-modes" ? (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => {
                  paymentModeForm.resetFields();
                  setPaymentModeModalVisible(true);
                }}
              >
                New Payment Mode
              </Button>
            ) : activeTab === "bank-ledger-mapping" ? (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => {
                  bankMappingForm.resetFields();
                  setBankMappingModalVisible(true);
                }}
              >
                Add Mapping
              </Button>
            ) : null
          }
          items={[
            {
              key: "events",
              label: "Accounting Events",
              children: (
                <Spin spinning={loading}>
                  <Table
                    columns={eventColumns}
                    dataSource={events}
                    rowKey="id"
                    pagination={{ pageSize: 12 }}
                    scroll={{ y: 500 }}
                    locale={{ emptyText: "No accounting events found" }}
                  />
                </Spin>
              ),
            },
            {
              key: "payment-modes",
              label: "Payment Mode Ledgers",
              children: (
                <Spin spinning={loading}>
                  <Table
                    columns={paymentModeColumns}
                    dataSource={paymentModes}
                    rowKey="id"
                    pagination={{ pageSize: 12 }}
                    scroll={{ y: 500 }}
                    locale={{ emptyText: "No payment modes configured" }}
                  />
                </Spin>
              ),
            },
            {
              key: "bank-ledger-mapping",
              label: "Bank Ledger Mapping",
              children: (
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
                    columns={bankLedgerMappingColumns}
                    dataSource={bankLedgerMappings}
                    rowKey="bank_id"
                    pagination={{ pageSize: 12 }}
                    scroll={{ y: 500 }}
                    locale={{ emptyText: "No bank ledger mappings found" }}
                  />
                </Spin>
              ),
            },
          ]}
        />
      </Card>

      {/* Event Create/Edit Drawer */}
      <Drawer
        title={selectedEvent ? `Edit Event: ${selectedEvent.event_name}` : "Create New Accounting Event"}
        width="default"
        open={eventDrawerVisible}
        onClose={() => setEventDrawerVisible(false)}
        footer={
          <Space>
            <Button onClick={() => setEventDrawerVisible(false)}>Cancel</Button>
            <Button type="primary" onClick={saveEvent} loading={loading}>
              Save Event
            </Button>
          </Space>
        }
      >
        <Form form={form} layout="vertical">
          <Form.Item
            label="Event Code"
            name="event_code"
            rules={[{ required: !selectedEvent, message: "Event code is required" }]}
          >
            <Input disabled={!!selectedEvent} placeholder="e.g. SALES_INVOICE" />
          </Form.Item>

          <Form.Item label="Event Name" name="event_name" rules={[{ required: true }]}>
            <Input placeholder="e.g. Sales Invoice" />
          </Form.Item>

          <Form.Item label="Description" name="description">
            <Input.TextArea rows={3} placeholder="When this event triggers..." />
          </Form.Item>

          <Form.Item name="is_active" valuePropName="checked">
            <Checkbox>Active / Enabled</Checkbox>
          </Form.Item>
        </Form>
      </Drawer>

      {/* Mapping Lines Drawer */}
      <Drawer
        title={`Mappings for: ${selectedEvent?.event_name || "Event"}`}
        width="large"
        open={mappingDrawerVisible}
        onClose={() => setMappingDrawerVisible(false)}
        footer={
          <Space>
            <Button onClick={() => setMappingDrawerVisible(false)}>Close</Button>
          </Space>
        }
      >
        <Spin spinning={loading}>
          {selectedEvent ? (
            <>
              <div className="flex justify-between items-center mb-6">
                <Title level={5}>Mapping Lines</Title>
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => {
                    setEditingMapping(null);
                    mappingForm.resetFields();
                    mappingForm.setFieldsValue({ sequence: suggestNextSequence() });
                  }}
                >
                  Add New Mapping Line
                </Button>
              </div>

              {/* Inline Editor when adding/editing */}
              {(editingMapping || true) && (
                <Card size="small" className="mb-6">
                  <Form form={mappingForm} layout="vertical">
                    <Row gutter={16}>
                      <Col span={4}>
                        <Form.Item label="Seq" name="sequence" rules={[{ required: true }]}>
                          <InputNumber min={1} style={{ width: "100%" }} />
                        </Form.Item>
                      </Col>
                      <Col span={10}>
                        <Form.Item label="Account" name="account_id">
                          <Select
                            placeholder="Select GL account"
                            showSearch
                            optionFilterProp="children"
                            disabled={mappingForm.getFieldValue("is_dynamic")}
                          >
                            {accounts.map((acc) => (
                              <Select.Option key={acc.id} value={acc.id}>
                                {acc.code} - {acc.name} ({acc.account_type})
                              </Select.Option>
                            ))}
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col span={5}>
                        <Form.Item label="Type" name="entry_type" rules={[{ required: true }]}>
                          <Select>
                            <Select.Option value="DEBIT">Debit</Select.Option>
                            <Select.Option value="CREDIT">Credit</Select.Option>
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col span={5}>
                        <Form.Item label="Source Field" name="source_field">
                          <Input placeholder="e.g. total_amount" />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      <Col span={8}>
                        <Form.Item label="Dynamic Source" name="dynamic_source">
                          <Select allowClear placeholder="None (static)">
                            <Select.Option value="payment_mode_ledger">Payment Mode Ledger</Select.Option>
                            <Select.Option value="customer_ledger">Customer Ledger</Select.Option>
                            <Select.Option value="supplier_ledger">Supplier Ledger</Select.Option>
                            <Select.Option value="bank_ledger">Bank Ledger</Select.Option>
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col span={16}>
                        <Form.Item label="Description" name="description">
                          <Input placeholder="What this line represents" />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Form.Item>
                      <Space>
                        <Button type="primary" onClick={saveMappingLine} loading={loading}>
                          {editingMapping ? "Update Line" : "Add Line"}
                        </Button>
                        {editingMapping && (
                          <Button onClick={() => {
                            setEditingMapping(null);
                            mappingForm.resetFields();
                          }}>
                            Cancel Edit
                          </Button>
                        )}
                      </Space>
                    </Form.Item>
                  </Form>
                </Card>
              )}

              {/* Mapping Lines Table */}
              <Table
                columns={mappingColumns}
                dataSource={selectedEvent.mapping_lines || []}
                rowKey="id"
                pagination={false}
                size="small"
                scroll={{ y: 400 }}
                locale={{ emptyText: "No mapping lines configured yet" }}
              />
            </>
          ) : (
            <div className="text-center py-10 text-gray-500">
              Loading event details...
            </div>
          )}
        </Spin>
      </Drawer>

      {/* Add Bank Ledger Mapping Modal */}
      <Modal
        title="Add Bank Ledger Mapping"
        open={bankMappingModalVisible}
        onCancel={() => setBankMappingModalVisible(false)}
        footer={[
          <Button key="cancel" onClick={() => setBankMappingModalVisible(false)}>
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
              {availableBanks.map((bank: any) => (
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

      {/* Add Payment Mode Modal */}
      <Modal
        title="Create New Payment Mode"
        open={paymentModeModalVisible}
        onCancel={() => setPaymentModeModalVisible(false)}
        footer={[
          <Button key="cancel" onClick={() => setPaymentModeModalVisible(false)}>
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
            rules={[
              { required: true, message: "Payment mode name is required" },
              { min: 2, message: "Name must be at least 2 characters" },
            ]}
          >
            <Input
              placeholder="e.g., Cash, Bank Transfer, Cheque, UPI"
              maxLength={100}
            />
          </Form.Item>

          <Form.Item
            label="Description (Optional)"
            name="description"
          >
            <Input.TextArea
              placeholder="e.g., Payment via online bank transfer"
              rows={3}
              maxLength={500}
            />
          </Form.Item>

          <Form.Item
            label="Map to COA Account (Optional)"
            name="ledger_account_id"
          >
            <Select
              placeholder="Select a bank/cash account (optional, can be configured later)"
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
          </Form.Item>

          <Card
            type="inner"
            size="small"
            style={{ backgroundColor: "#f0f5ff", marginTop: 16 }}
          >
            <Text type="secondary" style={{ fontSize: "12px" }}>
              ℹ️ You can map this payment mode to a Chart of Accounts later from the Actions column.
            </Text>
          </Card>
        </Form>
      </Modal>
    </div>
  );
}
