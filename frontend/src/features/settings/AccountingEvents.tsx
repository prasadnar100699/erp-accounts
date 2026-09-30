import { useState, useEffect } from "react";
import {
  Table, Button, Drawer, Form, Input, Checkbox, Space, Badge, Tag, Popconfirm, InputNumber,
  message, Spin, Tooltip, Row, Col, Typography, Card, Select,
} from "antd";
import {
  PlusOutlined, EditOutlined, SettingOutlined, DeleteOutlined, ReloadOutlined, ExclamationCircleOutlined,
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

const DRAWER_WIDTH = "min(100vw, 736px)";
const EVENT_DRAWER_WIDTH = "min(100vw, 420px)";

export const AccountingEvents: React.FC = () => {
  const [form] = Form.useForm<AccountingEvent>();
  const [mappingForm] = Form.useForm<Partial<MappingLine>>();
  const isDynamic = Form.useWatch("isDynamic", mappingForm);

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
        api.get("/accounting/events").catch((err) => {
          throw new Error(`Failed to load accounting events: ${err.response?.data?.message || err.message}`);
        }),
        api.get("/accounting/chart-of-accounts?is_active=true").catch((err) => {
          throw new Error(`Failed to load chart of accounts: ${err.response?.data?.message || err.message}`);
        }),
      ]);
      setEvents(eventsRes.data?.data || eventsRes.data || []);
      setAccounts(accountsRes.data?.data || accountsRes.data || []);
    } catch (err: any) {
      message.error(err.message || "Failed to load data");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  /* ───────── Event drawer ───────── */

  const openEventDrawer = (event?: AccountingEvent) => {
    setSelectedEvent(event || null);
    setEventDrawerVisible(true);
  };

  const saveEvent = async () => {
    try {
      const v = await form.validateFields();
      setLoading(true);
      const payload = {
        eventCode: v.eventCode,
        eventName: v.eventName,
        description: v.description || null,
        isActive: !!v.isActive,
      };
      if (selectedEvent) {
        await api.put(`/accounting/events/${selectedEvent.id}`, payload);
        message.success("Event updated");
      } else {
        await api.post("/accounting/events", payload);
        message.success("Event created");
      }
      setEventDrawerVisible(false);
      loadData();
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(err.response?.data?.message || "Failed to save event");
    } finally {
      setLoading(false);
    }
  };

  /* ───────── Mapping drawer ───────── */

  const suggestNextSequence = (ev: AccountingEvent | null = selectedEvent) => {
    if (!ev?.mappingLines?.length) return 10;
    return Math.max(...ev.mappingLines.map((l) => l.sequence || 0)) + 10;
  };

  const resetMappingForm = (ev: AccountingEvent | null = selectedEvent) => {
    setEditingMapping(null);
    mappingForm.resetFields();
    mappingForm.setFieldsValue({ sequence: suggestNextSequence(ev), entryType: "DEBIT", isDynamic: false });
  };

  const openMappingDrawer = async (event: AccountingEvent) => {
    setLoading(true);
    try {
      const res = await api.get(`/accounting/events/${event.id}`);
      setSelectedEvent(res.data);
      setMappingDrawerVisible(true);
    } catch (err) {
      message.error("Failed to load event details");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const editMappingLine = (line: MappingLine) => {
    // Guard: dynamic lines are not editable
    if (line.isDynamic || line.dynamicSource) {
      message.warning("Dynamic mapping lines cannot be edited.");
      return;
    }
    setEditingMapping(line);
    mappingForm.setFieldsValue({
      sequence: line.sequence,
      accountId: line.accountId || undefined,
      entryType: line.entryType,
      sourceField: line.sourceField || undefined,
      isDynamic: !!line.isDynamic,
      dynamicSource: line.dynamicSource || undefined,
      description: line.description || undefined,
    });
  };

  const saveMappingLine = async () => {
    if (!selectedEvent) return;
    try {
      const v = await mappingForm.validateFields();
      const dynamic = !!v.isDynamic;
      if (!dynamic && !v.accountId) {
        message.error("Select a GL account, or mark the line as Dynamic.");
        return;
      }
      if (dynamic && !v.dynamicSource) {
        message.error("Choose a dynamic source for a dynamic line.");
        return;
      }
      const payload = {
        sequence: v.sequence,
        entryType: v.entryType,
        accountId: dynamic ? null : v.accountId,
        sourceField: v.sourceField || null,
        isDynamic: dynamic,
        dynamicSource: dynamic ? v.dynamicSource : null,
        description: v.description || null,
      };

      setLoading(true);
      if (editingMapping) {
        await api.put(`/accounting/mapping-lines/${editingMapping.id}`, payload);
        message.success("Mapping line updated");
      } else {
        await api.post(`/accounting/events/${selectedEvent.id}/mapping-lines`, payload);
        message.success("Mapping line added");
      }
      const res = await api.get(`/accounting/events/${selectedEvent.id}`);
      setSelectedEvent(res.data);
      resetMappingForm(res.data);
    } catch (err: any) {
      if (err?.errorFields) return;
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
        if (editingMapping?.id === lineId) resetMappingForm(res.data);
      }
    } catch (err) {
      message.error("Failed to delete mapping line");
    } finally {
      setLoading(false);
    }
  };

  const closeMappingDrawer = () => {
    setMappingDrawerVisible(false);
    loadData(); // refresh mapping counts in the list
  };

  /* ───────── Columns ───────── */

  const eventColumns: ColumnsType<AccountingEvent> = [
    {
      title: "Event Code",
      dataIndex: "eventCode",
      key: "eventCode",
      render: (text) => <Tag color="blue">{text}</Tag>,
    },
    { title: "Event Name", dataIndex: "eventName", key: "eventName" },
    {
      title: "Description",
      dataIndex: "description",
      key: "description",
      ellipsis: true,
      responsive: ["lg"],
    },
    {
      title: "Mappings",
      key: "mappingCount",
      width: 100,
      render: (_, record) => {
        const n = record.mappingLines?.length ?? record.mappingCount ?? 0;
        return <Badge count={n} showZero color={n > 0 ? "green" : "default"} />;
      },
    },
    {
      title: "Status",
      dataIndex: "isActive",
      key: "isActive",
      width: 100,
      render: (active: boolean) => <Tag color={active ? "success" : "default"}>{active ? "Active" : "Inactive"}</Tag>,
    },
    {
      title: "Actions",
      key: "actions",
      width: 100,
      fixed: "right",
      render: (_, record) => (
        <Space size="small">
          <Tooltip title="Edit Event">
            <Button icon={<EditOutlined />} size="small" onClick={() => openEventDrawer(record)} aria-label="Edit event" />
          </Tooltip>
          <Tooltip title="Configure Mappings">
            <Button icon={<SettingOutlined />} size="small" type="primary" onClick={() => openMappingDrawer(record)} aria-label="Configure mappings" />
          </Tooltip>
        </Space>
      ),
    },
  ];

  const mappingColumns: ColumnsType<MappingLine> = [
    { title: "Seq", dataIndex: "sequence", key: "sequence", width: 60, sorter: (a, b) => a.sequence - b.sequence, defaultSortOrder: "ascend" },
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
      render: (type: string) => <Tag color={type === "DEBIT" ? "error" : "success"}>{type}</Tag>,
    },
    {
      title: "Source Field",
      dataIndex: "sourceField",
      key: "sourceField",
      width: 140,
      render: (text) => text || <Text type="secondary">-</Text>,
    },
    { title: "Description", dataIndex: "description", key: "description", width: 180, ellipsis: true },
    {
      title: "Actions",
      key: "actions",
      width: 100,
      fixed: "right",
      render: (_, record) => {
        const isDynamicLine = !!(record.isDynamic || record.dynamicSource);
        return (
          <Space size="small">
            <Tooltip title={isDynamicLine ? "Dynamic lines cannot be edited" : "Edit line"}>
              <Button
                icon={<EditOutlined />}
                size="small"
                disabled={isDynamicLine}
                onClick={() => editMappingLine(record)}
                aria-label="Edit line"
              />
            </Tooltip>
            <Popconfirm
              title="Delete this mapping line?"
              icon={<ExclamationCircleOutlined style={{ color: "red" }} />}
              onConfirm={() => deleteMappingLine(record.id)}
              okText="Yes"
              cancelText="No"
            >
              <Button icon={<DeleteOutlined />} size="small" danger aria-label="Delete line" />
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  const postingAccounts = accounts.filter((a) => !a.isGroup);

  return (
    <div className="p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-6">
        <Title level={4} style={{ margin: 0 }}>
          Accounting Events Configuration
        </Title>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={loadData}>Refresh</Button>
          {/* New Event button removed */}
        </Space>
      </div>

      <Spin spinning={loading}>
        <Table
          columns={eventColumns}
          dataSource={events}
          rowKey="id"
          pagination={{ pageSize: 12, showSizeChanger: false }}
          scroll={{ x: "max-content" }}
          locale={{ emptyText: "No accounting events found" }}
        />
      </Spin>

      {/* Event drawer */}
      <Drawer
        title={selectedEvent ? `Edit Event: ${selectedEvent.eventName}` : "Create New Accounting Event"}
        width={EVENT_DRAWER_WIDTH}
        open={eventDrawerVisible}
        onClose={() => setEventDrawerVisible(false)}
        destroyOnHidden
        afterOpenChange={(open) => {
          if (!open) return;
          form.resetFields();
          if (selectedEvent) form.setFieldsValue(selectedEvent);
          else form.setFieldsValue({ isActive: true });
        }}
        footer={
          <Space className="w-full justify-end">
            <Button onClick={() => setEventDrawerVisible(false)}>Cancel</Button>
            <Button type="primary" onClick={saveEvent} loading={loading}>Save Event</Button>
          </Space>
        }
      >
        <Form form={form} layout="vertical">
          <Form.Item
            label="Event Code"
            name="eventCode"
            normalize={(v) => (v ? String(v).toUpperCase().replace(/\s+/g, "_") : v)}
            rules={[{ required: !selectedEvent, message: "Event code is required" }]}
          >
            <Input disabled={!!selectedEvent} placeholder="e.g. SALES_INVOICE" />
          </Form.Item>
          <Form.Item label="Event Name" name="eventName" rules={[{ required: true, message: "Event name is required" }]}>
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

      {/* Mapping drawer */}
      <Drawer
        title={`Mappings for: ${selectedEvent?.eventName || "Event"}`}
        width={DRAWER_WIDTH}
        open={mappingDrawerVisible}
        onClose={closeMappingDrawer}
        afterOpenChange={(open) => open && resetMappingForm()}
        footer={
          <Space className="w-full justify-end">
            <Button onClick={closeMappingDrawer}>Close</Button>
          </Space>
        }
      >
        <Spin spinning={loading}>
          {selectedEvent ? (
            <>
              <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
                <Title level={5} style={{ margin: 0 }}>Mapping Lines</Title>
                <Button type="primary" icon={<PlusOutlined />} onClick={() => resetMappingForm()}>
                  Add New Mapping Line
                </Button>
              </div>

              <Card size="small" className="mb-4" title={editingMapping ? `Editing line #${editingMapping.sequence}` : "New line"}>
                <Form form={mappingForm} layout="vertical">
                  <Row gutter={16}>
                    <Col xs={24} sm={8} md={4}>
                      <Form.Item label="Seq" name="sequence" rules={[{ required: true, message: "Required" }]}>
                        <InputNumber min={1} style={{ width: "100%" }} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={16} md={10}>
                      <Form.Item label="Account" name="accountId">
                        <Select
                          placeholder="Select GL account"
                          showSearch
                          allowClear
                          optionFilterProp="label"
                          disabled={!!isDynamic}
                          options={postingAccounts.map((acc) => ({
                            value: acc.id,
                            label: `${acc.code} - ${acc.name} (${acc.accountType})`,
                          }))}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={12} md={5}>
                      <Form.Item label="Type" name="entryType" rules={[{ required: true, message: "Required" }]}>
                        <Select
                          options={[
                            { value: "DEBIT", label: "Debit" },
                            { value: "CREDIT", label: "Credit" },
                          ]}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={12} md={5}>
                      <Form.Item label="Source Field" name="sourceField">
                        <Input placeholder="e.g. total_amount" />
                      </Form.Item>
                    </Col>
                  </Row>

                  <Row gutter={16}>
                    <Col xs={24} md={8}>
                      <Form.Item name="isDynamic" valuePropName="checked" label="Resolution">
                        <Checkbox>Dynamic (resolved at posting)</Checkbox>
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={12} md={8}>
                      <Form.Item label="Dynamic Source" name="dynamicSource">
                        <Select
                          allowClear
                          disabled={!isDynamic}
                          placeholder="None (static)"
                          options={[
                            { value: "payment_mode_ledger", label: "Payment Mode Ledger" },
                            { value: "customer_ledger", label: "Customer Ledger" },
                            { value: "supplier_ledger", label: "Supplier Ledger" },
                            { value: "bank_ledger", label: "Bank Ledger" },
                          ]}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={12} md={8}>
                      <Form.Item label="Description" name="description">
                        <Input placeholder="What this line represents" />
                      </Form.Item>
                    </Col>
                  </Row>

                  <Space wrap>
                    <Button type="primary" onClick={saveMappingLine} loading={loading}>
                      {editingMapping ? "Update Line" : "Add Line"}
                    </Button>
                    {editingMapping && <Button onClick={() => resetMappingForm()}>Cancel Edit</Button>}
                  </Space>
                </Form>
              </Card>

              <Table
                columns={mappingColumns}
                dataSource={selectedEvent.mappingLines || []}
                rowKey="id"
                pagination={false}
                size="small"
                scroll={{ x: "max-content" }}
                locale={{ emptyText: "No mapping lines configured yet" }}
              />
            </>
          ) : (
            <div className="text-center py-10 text-gray-500">Loading event details...</div>
          )}
        </Spin>
      </Drawer>
    </div>
  );
};

export default AccountingEvents;