import { useState, useEffect } from "react";
import {
  Table,
  Button,
  Drawer,
  Form,
  Input,
  Checkbox,
  Space,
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
  Card,
  Select,
} from "antd";
import {
  PlusOutlined,
  EditOutlined,
  SettingOutlined,
  DeleteOutlined,
  ReloadOutlined,
  ExclamationCircleOutlined,
} from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import api from "@/lib/api";

const { Title, Text } = Typography;

interface ChartOfAccount {
  id: number;
  code: string;
  name: string;
  accountType: string;
  allowPosting?: boolean;
  isGroup?: boolean;
}

interface MappingLine {
  id: number;
  eventId: number;
  accountId?: number | null;
  entryType: "DEBIT" | "CREDIT";
  sequence: number;
  sourceField?: string | null;
  isDynamic?: boolean;
  dynamicSource?: string | null;
  description?: string | null;
  account?: ChartOfAccount | null;
}

interface AccountingEvent {
  id: number;
  eventCode: string;
  eventName: string;
  description?: string | null;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
  mappingLines?: MappingLine[];
  mappingCount?: number;
}

export const AccountingEvents: React.FC = () => {
  const [form] = Form.useForm<AccountingEvent>();
  const [mappingForm] = Form.useForm<Partial<MappingLine>>();

  const [events, setEvents] = useState<AccountingEvent[]>([]);
  const [accounts, setAccounts] = useState<ChartOfAccount[]>([]);
  const [loading, setLoading] = useState(false);

  const [eventDrawerVisible, setEventDrawerVisible] = useState(false);
  const [mappingDrawerVisible, setMappingDrawerVisible] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<AccountingEvent | null>(null);
  const [editingMapping, setEditingMapping] = useState<MappingLine | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [eventsRes, accountsRes] = await Promise.all([
        api.get("/accounting/events").catch(err => {
          throw new Error(`Failed to load accounting events: ${err.response?.data?.message || err.message}`);
        }),
        api.get("/accounting/chart-of-accounts?is_active=true").catch(err => {
          throw new Error(`Failed to load chart of accounts: ${err.response?.data?.message || err.message}`);
        }),
      ]);

      setEvents(eventsRes.data || []);
      setAccounts(accountsRes.data.data || accountsRes.data || []);
    } catch (err: any) {
      message.error(err.message || "Failed to load data");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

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
      loadData();
    } catch (err: any) {
      message.error(err.response?.data?.message || "Failed to save event");
    } finally {
      setLoading(false);
    }
  };

  const openMappingDrawer = async (event: AccountingEvent) => {
    setLoading(true);
    try {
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
      accountId: line.accountId || undefined,
    });
  };

  const saveMappingLine = async () => {
    if (!selectedEvent) return;

    try {
      const values = await mappingForm.validateFields();
      setLoading(true);

      if (editingMapping) {
        await api.put(`/accounting/mapping-lines/${editingMapping.id}`, values);
        message.success("Mapping line updated");
      } else {
        await api.post(`/accounting/events/${selectedEvent.id}/mapping-lines`, values);
        message.success("Mapping line added");
      }

      const res = await api.get(`/accounting/events/${selectedEvent.id}`);
      setSelectedEvent(res.data);

      setEditingMapping(null);
      mappingForm.resetFields();
      mappingForm.setFieldsValue({ sequence: suggestNextSequence() });
    } catch (err: any) {
      message.error(err.response?.data?.message || "Failed to save mapping line");
    } finally {
      setLoading(false);
    }
  };

  const deleteMappingLine = async (lineId: number) => {
    try {
      setLoading(true);
      await api.delete(`/accounting/mapping-lines/${lineId}`);
      message.success("Mapping line deleted");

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
    if (!selectedEvent?.mappingLines?.length) return 10;
    const maxSeq = Math.max(...selectedEvent.mappingLines.map(l => l.sequence || 0));
    return maxSeq + 10;
  };

  const eventColumns: ColumnsType<AccountingEvent> = [
    {
      title: "Event Code",
      dataIndex: "eventCode",
      key: "eventCode",
      width: 160,
      render: (text) => <Tag color="blue">{text}</Tag>,
    },
    {
      title: "Event Name",
      dataIndex: "eventName",
      key: "eventName",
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
      key: "mappingCount",
      width: 100,
      render: (_, record) => (
        <Badge
          count={record.mappingLines?.length ?? record.mappingCount ?? 0}
          showZero
          color={(record.mappingLines?.length ?? record.mappingCount ?? 0) > 0 ? "green" : "default"}
        />
      ),
    },
    {
      title: "Status",
      dataIndex: "isActive",
      key: "isActive",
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
        record.isDynamic ? (
          <Tag color="purple">{record.dynamicSource?.replace(/_/g, " ") || "Dynamic"}</Tag>
        ) : record.account ? (
          `${record.account.code} - ${record.account.name}`
        ) : (
          <Text type="secondary">Not set</Text>
        ),
    },
    {
      title: "Type",
      dataIndex: "entryType",
      key: "entryType",
      width: 90,
      render: (type: string) => (
        <Tag color={type === "DEBIT" ? "error" : "success"}>{type}</Tag>
      ),
    },
    {
      title: "Source Field",
      dataIndex: "sourceField",
      key: "sourceField",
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

  return (
    <div className="p-6">
      <Row justify="space-between" align="middle" className="mb-6">
        <Title level={4} style={{ margin: 0 }}>
          Accounting Events Configuration
        </Title>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={loadData}>
            Refresh
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => openEventDrawer()}
          >
            New Event
          </Button>
        </Space>
      </Row>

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

      <Drawer
        title={selectedEvent ? `Edit Event: ${selectedEvent.eventName}` : "Create New Accounting Event"}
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
            name="eventCode"
            rules={[{ required: !selectedEvent, message: "Event code is required" }]}
          >
            <Input disabled={!!selectedEvent} placeholder="e.g. SALES_INVOICE" />
          </Form.Item>

          <Form.Item label="Event Name" name="eventName" rules={[{ required: true }]}>
            <Input placeholder="e.g. Sales Invoice" />
          </Form.Item>

          <Form.Item label="Description" name="description">
            <Input.TextArea rows={3} placeholder="When this event triggers..." />
          </Form.Item>

          <Form.Item name="isActive" valuePropName="checked">
            <Checkbox>Active / Enabled</Checkbox>
          </Form.Item>
        </Form>
      </Drawer>

      <Drawer
        title={`Mappings for: ${selectedEvent?.eventName || "Event"}`}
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
                        <Form.Item label="Account" name="accountId">
                          <Select
                            placeholder="Select GL account"
                            showSearch
                            optionFilterProp="children"
                            disabled={mappingForm.getFieldValue("isDynamic")}
                          >
                            {accounts.map((acc) => (
                              <Select.Option key={acc.id} value={acc.id}>
                                {acc.code} - {acc.name} ({acc.accountType})
                              </Select.Option>
                            ))}
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col span={5}>
                        <Form.Item label="Type" name="entryType" rules={[{ required: true }]}>
                          <Select>
                            <Select.Option value="DEBIT">Debit</Select.Option>
                            <Select.Option value="CREDIT">Credit</Select.Option>
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col span={5}>
                        <Form.Item label="Source Field" name="sourceField">
                          <Input placeholder="e.g. total_amount" />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      <Col span={4}>
                        <Form.Item name="isDynamic" valuePropName="checked" label=" ">
                          <Checkbox>Dynamic (resolved at posting time)</Checkbox>
                        </Form.Item>
                      </Col>
                      <Col span={8}>
                        <Form.Item label="Dynamic Source" name="dynamicSource">
                          <Select allowClear placeholder="None (static)">
                            <Select.Option value="payment_mode_ledger">Payment Mode Ledger</Select.Option>
                            <Select.Option value="customer_ledger">Customer Ledger</Select.Option>
                            <Select.Option value="supplier_ledger">Supplier Ledger</Select.Option>
                            <Select.Option value="bank_ledger">Bank Ledger</Select.Option>
                          </Select>
                        </Form.Item>
                      </Col>
                      <Col span={12}>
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

              <Table
                columns={mappingColumns}
                dataSource={selectedEvent.mappingLines || []}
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
    </div>
  );
};

export default AccountingEvents;