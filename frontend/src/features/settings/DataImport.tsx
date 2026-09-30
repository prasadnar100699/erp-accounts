import React, { useState, useCallback, useEffect } from 'react';
import {
  Card, Button, Upload, Form, DatePicker, Select, Input, Switch, Table, Space, Typography,
  Row, Col, Statistic, Alert, Tag, message, Spin, Divider, Steps, Result, Tooltip, Tabs,
  InputNumber,
} from 'antd';
import {
  DownloadOutlined, UploadOutlined, CheckCircleOutlined, CloseCircleOutlined, FileExcelOutlined,
  ReloadOutlined, InfoCircleOutlined, ThunderboltOutlined, ApartmentOutlined, AccountBookOutlined,
  FolderOutlined, FileTextOutlined, ShopOutlined, TeamOutlined,
} from '@ant-design/icons';
import type { UploadFile, RcFile } from 'antd/es/upload/interface';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { Dayjs } from 'dayjs';
import api from '@/lib/api';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';

const { Text, Paragraph } = Typography;
const { Dragger } = Upload;
const { TextArea } = Input;

/* ═══════════════════════════════════════════════════════════════════════════
   Shared helpers
   ═══════════════════════════════════════════════════════════════════════════ */

type RowStatus = 'VALID' | 'ERROR' | 'WARNING';

const fmt = (n: number) =>
  n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const statusColor = (status: RowStatus) =>
  status === 'VALID' ? 'success' : status === 'WARNING' ? 'warning' : 'error';

const isExcelFile = (file: RcFile) =>
  file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
  file.type === 'application/vnd.ms-excel' ||
  file.name.endsWith('.xlsx') ||
  file.name.endsWith('.xls');

async function downloadBlob(url: string, filename: string) {
  const res = await api.get(url, { responseType: 'blob' });
  const blobUrl = window.URL.createObjectURL(new Blob([res.data]));
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(blobUrl);
}

/* ═══════════════════════════════════════════════════════════════════════════
   Shared types
   ═══════════════════════════════════════════════════════════════════════════ */

interface CoaRowResult {
  rowNumber: number;
  accountCode: string;
  accountName: string;
  accountType?: string;
  isGroup: boolean;
  parentCode?: string;
  normalBalance?: string;
  currency?: string;
  allowPosting?: boolean;
  description?: string;
  isActive?: boolean;
  status: RowStatus;
  errors: string[];
  alreadyExists?: boolean;
  existingAccountId?: number;
  partyKey?: number | null;
  openingDebit?: number;
  openingCredit?: number;
}

interface CoaPreview {
  rows: CoaRowResult[];
  totalRows: number;
  validRows: number;
  errorRows: number;
  groupCount: number;
  ledgerCount: number;
  canProceed: boolean;
}

interface CoaConfirmResult {
  success: boolean;
  created: number;
  updated: number;
  total: number;
  groupCount?: number;
  ledgerCount?: number;
  partiesLinked?: number;
  partiesSkipped?: number;
  journalEntryId?: number;
  voucherNumber?: string;
  openingLinesPosted?: number;
}

interface CoaFormValues {
  updateExisting: boolean;
  defaultCurrency: string;
}

interface PartyParentOption {
  id: number;
  code: string;
  name: string;
  accountType: string;
  parentId?: number | null;
  level: number;
  pathLabel: string;
}

interface PartySessionSummary {
  sessionId: string;
  type: string;
  status: string;
  parentAccountId: number;
  parentAccountCode?: string;
  parentAccountName?: string;
  voucherDate: string;
  fiscalPeriodId: number;
  offsetAccountId: number;
  offsetAccountCode?: string;
  offsetAccountName?: string;
  updateExisting: boolean;
  defaultCurrency?: string;
  preview: CoaPreview;
  totalOpeningDebit: number;
  totalOpeningCredit: number;
  openingLineCount: number;
  journalEntryId?: number;
  voucherNumber?: string;
  createdAt: string;
  expiresAt?: string;
}

interface ObRowResult {
  rowNumber: number;
  accountCode: string;
  accountId?: number;
  accountName?: string;
  currency?: string | null;
  normalBalance?: string | null;
  debit?: number;
  credit?: number;
  asOfDate?: string;
  narration?: string;
  referenceNumber?: string;
  foreignAmount?: number;
  exchangeRate?: number;
  status: RowStatus;
  errors: string[];
}

interface ObPreview {
  rows: ObRowResult[];
  totalRows: number;
  validRows: number;
  errorRows: number;
  totalDebit: number;
  totalCredit: number;
  difference: number;
  isBalanced: boolean;
  canProceed: boolean;
}

interface ObConfirmResult {
  success: boolean;
  journalId: number;
  voucherNumber: string;
  accountsPosted: number;
  totalDebit: number;
  totalCredit: number;
}

type VoucherNumberMode = 'AUTO' | 'CUSTOM';

interface ObFormValues {
  asOfDate: Dayjs;
  fiscalPeriodId?: number;
  voucherNumberMode: VoucherNumberMode;
  voucherNumber?: string;
  narration?: string;
  overwriteExisting: boolean;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Shared upload state hook
   ═══════════════════════════════════════════════════════════════════════════ */

function useExcelUpload() {
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [selectedFile, setSelectedFile] = useState<RcFile | null>(null);

  const clear = useCallback(() => {
    setFileList([]);
    setSelectedFile(null);
  }, []);

  const uploadProps = {
    accept: '.xlsx,.xls',
    maxCount: 1,
    fileList,
    beforeUpload: (file: RcFile) => {
      if (!isExcelFile(file)) {
        message.error('Only Excel files (.xlsx / .xls) are allowed');
        return Upload.LIST_IGNORE;
      }
      setSelectedFile(file);
      setFileList([{ uid: file.uid, name: file.name, status: 'done' as const, size: file.size }]);
      return false;
    },
    onRemove: () => {
      clear();
    },
  };

  return { fileList, selectedFile, clear, uploadProps };
}

/* ═══════════════════════════════════════════════════════════════════════════
   General COA import (validate → confirm, no parent picker)
   ═══════════════════════════════════════════════════════════════════════════ */

const CoaImportPanel: React.FC = () => {
  const [form] = Form.useForm<CoaFormValues>();
  const { selectedFile, clear, uploadProps } = useExcelUpload();

  const [preview, setPreview] = useState<CoaPreview | null>(null);
  const [confirmResult, setConfirmResult] = useState<CoaConfirmResult | null>(null);
  const [validating, setValidating] = useState(false);
  const [posting, setPosting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);

  const handleReset = () => {
    clear();
    setPreview(null);
    setConfirmResult(null);
    setCurrentStep(0);
    form.resetFields();
    form.setFieldsValue({ updateExisting: false, defaultCurrency: 'INR' });
  };

  useEffect(() => {
    setPreview(null);
    setConfirmResult(null);
    if (selectedFile) setCurrentStep(0);
  }, [selectedFile]);

  const handleDownloadTemplate = async () => {
    setDownloading(true);
    try {
      await downloadBlob('/accounting/coa/import/template', 'coa-import-template.xlsx');
      message.success('Template downloaded');
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Failed to download template');
    } finally {
      setDownloading(false);
    }
  };

  const buildFormData = (file: RcFile, values: CoaFormValues) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('updateExisting', String(!!values.updateExisting));
    if (values.defaultCurrency) fd.append('defaultCurrency', values.defaultCurrency);
    return fd;
  };

  const handleValidate = async () => {
    if (!selectedFile) {
      message.warning('Please upload an Excel file first');
      return;
    }
    try {
      const values = await form.validateFields();
      setValidating(true);
      setPreview(null);
      setConfirmResult(null);

      const res = await api.post<CoaPreview>(
        '/accounting/coa/import/validate',
        buildFormData(selectedFile, values),
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );

      setPreview(res.data);
      setCurrentStep(1);

      if (res.data.canProceed) {
        message.success(
          `Validation passed — ${res.data.validRows} accounts (${res.data.groupCount} groups, ${res.data.ledgerCount} ledgers)`,
        );
      } else {
        message.warning(`Found ${res.data.errorRows} error(s). Fix them before importing.`);
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || err.response?.data?.detail || 'Validation failed';
      message.error(typeof msg === 'string' ? msg : 'Validation failed');
    } finally {
      setValidating(false);
    }
  };

  const handleConfirm = async () => {
    if (!selectedFile || !preview?.canProceed) return;
    try {
      const values = await form.validateFields();
      setPosting(true);

      const res = await api.post<CoaConfirmResult>(
        '/accounting/coa/import/confirm',
        buildFormData(selectedFile, values),
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );

      setConfirmResult(res.data);
      setCurrentStep(2);
      message.success(`Imported ${res.data.created} new + ${res.data.updated} updated accounts`);
    } catch (err: any) {
      const data = err.response?.data;
      if (data?.preview) {
        setPreview(data.preview);
        message.error(data.message || 'Cannot import — sheet has errors');
      } else {
        const msg = data?.message || data?.detail || 'Failed to import accounts';
        message.error(typeof msg === 'string' ? msg : 'Failed to import accounts');
      }
    } finally {
      setPosting(false);
    }
  };

  const columns: ColumnsType<CoaRowResult> = [
    { title: '#', dataIndex: 'rowNumber', width: 50, fixed: 'left', render: (v) => <Text type="secondary">{v}</Text> },
    {
      title: 'Account',
      key: 'account',
      width: 260,
      fixed: 'left',
      render: (_, r) => (
        <div>
          <Text strong className="font-mono text-xs">{r.accountCode}</Text>
          <div className="text-xs text-slate-500 truncate max-w-[220px]">{r.accountName}</div>
        </div>
      ),
    },
    { title: 'Type', dataIndex: 'accountType', width: 100, render: (v) => <Tag>{v}</Tag> },
    {
      title: 'Kind',
      dataIndex: 'isGroup',
      width: 90,
      render: (isGroup: boolean) =>
        isGroup ? (
          <Tag icon={<FolderOutlined />} color="blue">Group</Tag>
        ) : (
          <Tag icon={<FileTextOutlined />} color="default">Ledger</Tag>
        ),
    },
    {
      title: 'Parent',
      dataIndex: 'parentCode',
      width: 100,
      render: (v) => (v ? <Text className="font-mono text-xs">{v}</Text> : <Text type="secondary">—</Text>),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 90,
      render: (s: RowStatus) => (
        <Tag color={statusColor(s)} icon={s === 'VALID' ? <CheckCircleOutlined /> : <CloseCircleOutlined />}>
          {s}
        </Tag>
      ),
    },
    {
      title: 'Errors',
      dataIndex: 'errors',
      width: 260,
      ellipsis: true,
      render: (errs: string[]) =>
        errs?.length ? (
          <Tooltip title={errs.join(' · ')}>
            <Text type="danger" className="text-xs">{errs.join(' · ')}</Text>
          </Tooltip>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
  ];

  return (
    <div>
      <Row justify="space-between" align="middle" gutter={[12, 12]} className="mb-4">
        <Col xs={24} lg={12}>
          <Text type="secondary">
            Bulk-create groups and ledgers from Excel. Parents must appear above children.
          </Text>
        </Col>
        <Col>
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={handleReset}>Reset</Button>
            <Button icon={<DownloadOutlined />} loading={downloading} onClick={handleDownloadTemplate}>
              Download Template
            </Button>
          </Space>
        </Col>
      </Row>

      <Card size="small" className="mb-4" styles={{ body: { padding: '12px 20px' } }}>
        <Steps
          current={currentStep}
          size="small"
          items={[{ title: 'Upload & Options' }, { title: 'Validate' }, { title: 'Imported' }]}
        />
      </Card>

      {confirmResult && (
        <Result
          status="success"
          title="Chart of Accounts imported successfully"
          subTitle={
            <div>
              {confirmResult.created} created · {confirmResult.updated} updated ·{' '}
              {confirmResult.groupCount ?? 0} groups · {confirmResult.ledgerCount ?? 0} ledgers
            </div>
          }
          extra={<Button type="primary" onClick={handleReset}>Import Another Batch</Button>}
          className="mb-4 bg-white rounded-lg border"
        />
      )}

      {!confirmResult && (
        <>
          <Card title={<Space><FileExcelOutlined /><span>Upload file & options</span></Space>} className="mb-4">
            <Form form={form} layout="vertical" initialValues={{ updateExisting: false, defaultCurrency: 'INR' }}>
              <Row gutter={24}>
                <Col xs={24} md={14} className="mb-4 md:mb-0">
                  <Dragger {...uploadProps}>
                    <p className="ant-upload-drag-icon"><UploadOutlined style={{ color: '#1677ff' }} /></p>
                    <p className="ant-upload-text">Click or drag COA Excel file here</p>
                    <p className="ant-upload-hint">Use the official template. Only .xlsx / .xls.</p>
                  </Dragger>
                </Col>
                <Col xs={24} md={10}>
                  <Form.Item
                    name="updateExisting"
                    valuePropName="checked"
                    label={
                      <Space size={4}>
                        Update existing codes
                        <Tooltip title="If an account code already exists, update its name/type/parent instead of erroring">
                          <InfoCircleOutlined className="text-slate-400" />
                        </Tooltip>
                      </Space>
                    }
                  >
                    <Switch checkedChildren="Yes" unCheckedChildren="No" />
                  </Form.Item>
                </Col>
              </Row>
              <Divider style={{ margin: '12px 0 16px' }} />
              <Button
                type="primary"
                icon={<ThunderboltOutlined />}
                loading={validating}
                disabled={!selectedFile}
                onClick={handleValidate}
                size="large"
              >
                Validate Sheet
              </Button>
            </Form>
          </Card>

          {preview && (
            <Card
              title={
                <Space>
                  <span>Validation Preview</span>
                  {preview.canProceed ? (
                    <Tag color="success" icon={<CheckCircleOutlined />}>Ready</Tag>
                  ) : (
                    <Tag color="error" icon={<CloseCircleOutlined />}>Fix errors</Tag>
                  )}
                </Space>
              }
              extra={
                <Button
                  type="primary"
                  size="large"
                  disabled={!preview.canProceed}
                  loading={posting}
                  onClick={handleConfirm}
                  icon={<CheckCircleOutlined />}
                >
                  Import Accounts
                </Button>
              }
            >
              <Row gutter={16} className="mb-4">
                <Col xs={12} sm={6} className="mb-3"><Statistic title="Total Rows" value={preview.totalRows} /></Col>
                <Col xs={12} sm={6} className="mb-3">
                  <Statistic title="Valid" value={preview.validRows} valueStyle={{ color: '#16a34a' }} />
                </Col>
                <Col xs={12} sm={6} className="mb-3">
                  <Statistic
                    title="Errors"
                    value={preview.errorRows}
                    valueStyle={{ color: preview.errorRows > 0 ? '#dc2626' : undefined }}
                  />
                </Col>
                <Col xs={12} sm={6} className="mb-3">
                  <Statistic title="Groups / Ledgers" value={`${preview.groupCount} / ${preview.ledgerCount}`} />
                </Col>
              </Row>

              {preview.errorRows > 0 && (
                <Alert
                  type="warning"
                  showIcon
                  className="mb-4"
                  message={`${preview.errorRows} row(s) have errors`}
                  description={
                    <ul className="list-disc pl-4 mt-1 space-y-1 text-sm max-h-36 overflow-y-auto">
                      {preview.rows
                        .filter((r) => r.status === 'ERROR')
                        .map((r) => (
                          <li key={r.rowNumber}>
                            <strong>Row {r.rowNumber}</strong>
                            {r.accountCode ? ` (${r.accountCode})` : ''}: {r.errors.join(' · ')}
                          </li>
                        ))}
                    </ul>
                  }
                />
              )}

              {preview.canProceed && (
                <Alert
                  type="success"
                  showIcon
                  className="mb-4"
                  message="Sheet is valid — ready to import"
                  description={`${preview.validRows} accounts · ${preview.groupCount} groups · ${preview.ledgerCount} ledgers`}
                />
              )}

              <Spin spinning={validating || posting}>
                <Table
                  columns={columns}
                  dataSource={preview.rows}
                  rowKey={(r) => `${r.rowNumber}-${r.accountCode}`}
                  size="small"
                  scroll={{ x: 1000, y: 400 }}
                  pagination={{ pageSize: 50, showSizeChanger: true, showTotal: (t) => `${t} rows` }}
                  rowClassName={(r) => (r.status === 'ERROR' ? 'bg-red-50' : '')}
                />
              </Spin>
            </Card>
          )}
        </>
      )}

      <Card size="small" className="mt-4 bg-slate-50 border-dashed">
        <Paragraph type="secondary" className="mb-1 text-xs"><strong>COA import rules</strong></Paragraph>
        <ul className="text-xs text-slate-500 m-0 pl-4 space-y-1">
          <li>Account Code + Name + Type are required. Type: ASSET, LIABILITY, EQUITY, INCOME, EXPENSE.</li>
          <li>Is Group = YES for folders, NO for postable ledgers.</li>
          <li>Parent Code must exist in the sheet above this row, or already in the COA.</li>
          <li>Enable &quot;Update existing&quot; to overwrite accounts that already have the same code.</li>
        </ul>
      </Card>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════════════
   Party import (Suppliers / Clients) — session flow with parent picker
   ═══════════════════════════════════════════════════════════════════════════ */

type PartyKind = 'SUPPLIER' | 'CLIENT';

interface PartyPanelProps {
  type: PartyKind;
  label: string;
  intro: string;
  dropText: string;
  templateFile: string;
  resultTitle: string;
}

const PartyImportPanel: React.FC<PartyPanelProps> = ({
  type,
  label,
  intro,
  dropText,
  templateFile,
  resultTitle,
}) => {
  const { currentFiscalPeriod, allFiscalPeriods } = useFiscalPeriod();
  const [form] = Form.useForm();
  const { selectedFile, clear, uploadProps } = useExcelUpload();

  const basePath =
    type === 'SUPPLIER'
      ? '/accounting/coa/import/suppliers'
      : '/accounting/coa/import/clients';

  const [parents, setParents] = useState<PartyParentOption[]>([]);
  const [parentsLoading, setParentsLoading] = useState(false);
  const [session, setSession] = useState<PartySessionSummary | null>(null);
  const [confirmResult, setConfirmResult] = useState<CoaConfirmResult | null>(null);
  const [creating, setCreating] = useState(false);
  const [posting, setPosting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [onlyMissing, setOnlyMissing] = useState(true);
  const [currentStep, setCurrentStep] = useState(0);
  const [editableRows, setEditableRows] = useState<CoaRowResult[]>([]);

  const loadParents = useCallback(async () => {
    setParentsLoading(true);
    try {
      const res = await api.get<PartyParentOption[]>(
        `/accounting/coa/import/${type === 'SUPPLIER' ? 'suppliers' : 'clients'}/parents`,
      );
      setParents(res.data || []);
    } catch {
      // Fallback: try generic path if party-specific parents route not wired yet
      try {
        const res = await api.get<PartyParentOption[]>(
          `/accounting/coa/import/parents?type=${type}`,
        );
        setParents(res.data || []);
      } catch {
        setParents([]);
      }
    } finally {
      setParentsLoading(false);
    }
  }, [type]);

  useEffect(() => {
    loadParents();
  }, [loadParents]);

  useEffect(() => {
    setSession(null);
    setConfirmResult(null);
    setEditableRows([]);
    if (selectedFile) setCurrentStep(0);
  }, [selectedFile]);

  const handleReset = () => {
    clear();
    setSession(null);
    setConfirmResult(null);
    setEditableRows([]);
    setCurrentStep(0);
    form.resetFields();
    form.setFieldsValue({
      updateExisting: false,
      defaultCurrency: 'INR',
      voucherDate: currentFiscalPeriod?.start_date
        ? dayjs(currentFiscalPeriod.start_date)
        : dayjs().startOf('year'),
      fiscalPeriodId: currentFiscalPeriod?.id,
    });
  };

  const handleDownloadTemplate = async () => {
    setDownloading(true);
    try {
      const qs = onlyMissing ? '?onlyMissing=true' : '';
      await downloadBlob(`${basePath}/template${qs}`, templateFile);
      message.success('Template downloaded');
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Failed to download template');
    } finally {
      setDownloading(false);
    }
  };

  /** Step 1: upload file + choose parent → create session */
  const handleCreateSession = async () => {
    if (!selectedFile) {
      message.warning('Please upload an Excel file first');
      return;
    }
    try {
      const values = await form.validateFields();
      if (!values.parentAccountId) {
        message.warning('Select a parent group / sub-group for the ledgers');
        return;
      }
      setCreating(true);
      setSession(null);
      setConfirmResult(null);

      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('parentAccountId', String(values.parentAccountId));
      fd.append('voucherDate', (values.voucherDate as Dayjs).format('YYYY-MM-DD'));
      fd.append('fiscalPeriodId', String(values.fiscalPeriodId));
      if (values.offsetAccountId) fd.append('offsetAccountId', String(values.offsetAccountId));
      fd.append('updateExisting', String(!!values.updateExisting));
      if (values.defaultCurrency) fd.append('defaultCurrency', values.defaultCurrency);

      const res = await api.post<PartySessionSummary>(
        `${basePath}/sessions`,
        fd,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );

      setSession(res.data);
      setEditableRows(res.data.preview?.rows || []);
      setCurrentStep(1);

      if (res.data.preview?.canProceed) {
        message.success(
          `Session ready — ${res.data.preview.validRows} ledgers under ${res.data.parentAccountCode || 'selected parent'}`,
        );
      } else {
        message.warning(
          `Session created with ${res.data.preview?.errorRows || 0} error(s). Fix rows before posting.`,
        );
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || err.response?.data?.detail || 'Failed to create import session';
      message.error(typeof msg === 'string' ? msg : 'Failed to create import session');
    } finally {
      setCreating(false);
    }
  };

  /** Optional: patch edited rows back to session */
  const handleSaveEdits = async () => {
    if (!session) return;
    try {
      setCreating(true);
      const payload = {
        rows: editableRows.map((r) => ({
          rowNumber: r.rowNumber,
          accountCode: r.accountCode,
          accountName: r.accountName,
          currency: r.currency,
          openingDebit: r.openingDebit ?? 0,
          openingCredit: r.openingCredit ?? 0,
          description: r.description,
          isActive: r.isActive !== false,
        })),
      };
      const res = await api.patch<PartySessionSummary>(
        `${basePath}/sessions/${session.sessionId}/rows`,
        payload,
      );
      setSession(res.data);
      setEditableRows(res.data.preview?.rows || []);
      message.success('Rows updated');
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Failed to update rows');
    } finally {
      setCreating(false);
    }
  };

  /** Step 2: confirm session (ledgers + opening journal) */
  const handleConfirmSession = async () => {
    if (!session?.preview?.canProceed) return;
    try {
      setPosting(true);
      const res = await api.post<CoaConfirmResult>(
        `${basePath}/sessions/${session.sessionId}/confirm`,
      );
      setConfirmResult(res.data);
      setCurrentStep(2);
      message.success(
        `Imported ${res.data.created} new + ${res.data.updated} updated` +
          (res.data.voucherNumber ? ` · Opening voucher ${res.data.voucherNumber}` : ''),
      );
    } catch (err: any) {
      const data = err.response?.data;
      if (data?.preview) {
        setSession((s) => (s ? { ...s, preview: data.preview } : s));
        setEditableRows(data.preview.rows || []);
        message.error(data.message || 'Cannot import — session has errors');
      } else {
        message.error(data?.message || data?.detail || 'Failed to confirm import');
      }
    } finally {
      setPosting(false);
    }
  };

  const updateRow = (rowNumber: number, field: string, value: any) => {
    setEditableRows((prev) =>
      prev.map((r) => (r.rowNumber === rowNumber ? { ...r, [field]: value } : r)),
    );
  };

  const columns: ColumnsType<CoaRowResult> = [
    { title: '#', dataIndex: 'rowNumber', width: 48, fixed: 'left', render: (v) => <Text type="secondary">{v}</Text> },
    {
      title: 'Code',
      dataIndex: 'accountCode',
      width: 120,
      fixed: 'left',
      render: (v, r) => (
        <Input
          size="small"
          className="font-mono text-xs"
          value={v}
          onChange={(e) => updateRow(r.rowNumber, 'accountCode', e.target.value)}
        />
      ),
    },
    {
      title: 'Account Name',
      dataIndex: 'accountName',
      width: 220,
      render: (v, r) => (
        <Input
          size="small"
          value={v}
          onChange={(e) => updateRow(r.rowNumber, 'accountName', e.target.value)}
        />
      ),
    },
    {
      title: `${label} Key`,
      dataIndex: 'partyKey',
      width: 100,
      render: (v) => (v ? <Text className="font-mono text-xs">{v}</Text> : '—'),
    },
    {
      title: 'Currency',
      dataIndex: 'currency',
      width: 90,
      render: (v, r) => (
        <Input
          size="small"
          value={v}
          onChange={(e) => updateRow(r.rowNumber, 'currency', e.target.value.toUpperCase())}
        />
      ),
    },
    {
      title: 'Opening Dr',
      dataIndex: 'openingDebit',
      width: 110,
      render: (v, r) => (
        <InputNumber
          size="small"
          min={0}
          className="w-full"
          value={v || undefined}
          onChange={(n) => updateRow(r.rowNumber, 'openingDebit', n ?? 0)}
        />
      ),
    },
    {
      title: 'Opening Cr',
      dataIndex: 'openingCredit',
      width: 110,
      render: (v, r) => (
        <InputNumber
          size="small"
          min={0}
          className="w-full"
          value={v || undefined}
          onChange={(n) => updateRow(r.rowNumber, 'openingCredit', n ?? 0)}
        />
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 90,
      render: (s: RowStatus) => (
        <Tag color={statusColor(s)} icon={s === 'VALID' ? <CheckCircleOutlined /> : <CloseCircleOutlined />}>
          {s}
        </Tag>
      ),
    },
    {
      title: 'Errors',
      dataIndex: 'errors',
      width: 200,
      ellipsis: true,
      render: (errs: string[]) =>
        errs?.length ? (
          <Tooltip title={errs.join(' · ')}>
            <Text type="danger" className="text-xs">{errs.join(' · ')}</Text>
          </Tooltip>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
  ];

  const parentOptions = parents.map((p) => ({
    value: p.id,
    label: (
      <span style={{ paddingLeft: p.level * 12 }}>
        <Text className="font-mono text-xs mr-2">{p.code}</Text>
        {p.name}
      </span>
    ),
    search: `${p.code} ${p.name} ${p.pathLabel}`,
  }));

  return (
    <div>
      <Row justify="space-between" align="middle" gutter={[12, 12]} className="mb-4">
        <Col xs={24} lg={14}>
          <Text type="secondary">{intro}</Text>
        </Col>
        <Col>
          <Space wrap>
            <Tooltip title="Leave out parties that already have a COA mapping">
              <Space size={6}>
                <Switch size="small" checked={onlyMissing} onChange={setOnlyMissing} />
                <Text className="text-xs">Only not yet imported</Text>
              </Space>
            </Tooltip>
            <Button icon={<ReloadOutlined />} onClick={handleReset}>Reset</Button>
            <Button icon={<DownloadOutlined />} loading={downloading} onClick={handleDownloadTemplate}>
              Download Template
            </Button>
          </Space>
        </Col>
      </Row>

      <Card size="small" className="mb-4" styles={{ body: { padding: '12px 20px' } }}>
        <Steps
          current={currentStep}
          size="small"
          items={[
            { title: 'Upload & Parent' },
            { title: 'Preview' },
            { title: 'Posted' },
          ]}
        />
      </Card>

      {confirmResult && (
        <Result
          status="success"
          title={resultTitle}
          subTitle={
            <div className="space-y-1">
              <div>
                {confirmResult.created} created · {confirmResult.updated} updated ·{' '}
                {confirmResult.partiesLinked ?? confirmResult.total} linked
              </div>
              {confirmResult.voucherNumber && (
                <div>
                  Opening voucher: <Text strong className="font-mono">{confirmResult.voucherNumber}</Text>
                  {confirmResult.openingLinesPosted != null && (
                    <> · {confirmResult.openingLinesPosted} opening line(s)</>
                  )}
                </div>
              )}
            </div>
          }
          extra={<Button type="primary" onClick={handleReset}>Import Another Batch</Button>}
          className="mb-4 bg-white rounded-lg border"
        />
      )}

      {!confirmResult && (
        <>
          {/* Step 0: file + parent + dates */}
          {!session && (
            <Card
              title={<Space><FileExcelOutlined /><span>Upload file, parent group & options</span></Space>}
              className="mb-4"
            >
              <Form
                form={form}
                layout="vertical"
                initialValues={{
                  updateExisting: false,
                  defaultCurrency: 'INR',
                  voucherDate: currentFiscalPeriod?.start_date
                    ? dayjs(currentFiscalPeriod.start_date)
                    : dayjs().startOf('year'),
                  fiscalPeriodId: currentFiscalPeriod?.id,
                }}
              >
                <Row gutter={24}>
                  <Col xs={24} md={12} className="mb-4 md:mb-0">
                    <Dragger {...uploadProps}>
                      <p className="ant-upload-drag-icon"><UploadOutlined style={{ color: '#1677ff' }} /></p>
                      <p className="ant-upload-text">{dropText}</p>
                      <p className="ant-upload-hint">Use the official template. Only .xlsx / .xls.</p>
                    </Dragger>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item
                      label={
                        <Space size={4}>
                          Parent group / sub-group
                          <Tooltip title="All ledgers in this import will be created under this COA group">
                            <InfoCircleOutlined className="text-slate-400" />
                          </Tooltip>
                        </Space>
                      }
                      name="parentAccountId"
                      rules={[{ required: true, message: 'Select a parent group' }]}
                    >
                      <Select
                        showSearch
                        loading={parentsLoading}
                        placeholder={
                          type === 'SUPPLIER'
                            ? 'e.g. Accounts Payable (Creditors)'
                            : 'e.g. Accounts Receivable (Debtors)'
                        }
                        optionFilterProp="search"
                        options={parentOptions}
                        filterOption={(input, option) =>
                          (option?.search as string)?.toLowerCase().includes(input.toLowerCase())
                        }
                        notFoundContent={
                          parentsLoading ? <Spin size="small" /> : 'No group accounts found'
                        }
                      />
                    </Form.Item>

                    <Form.Item
                      label="Opening voucher date"
                      name="voucherDate"
                      rules={[{ required: true, message: 'Required' }]}
                      tooltip="Date used for the single opening-balance journal (if any openings are filled)"
                    >
                      <DatePicker className="w-full" format="DD-MMM-YYYY" />
                    </Form.Item>

                    <Form.Item label="Fiscal period" name="fiscalPeriodId" rules={[{ required: true }]}>
                      <Select
                        options={(allFiscalPeriods || []).map((p: any) => ({
                          value: p.id,
                          label: p.period_name || `FY ${p.year}`,
                        }))}
                      />
                    </Form.Item>

                    <Form.Item
                      name="updateExisting"
                      valuePropName="checked"
                      label={
                        <Space size={4}>
                          Update existing codes
                          <Tooltip title="If Account Code already exists, update it and re-link the party">
                            <InfoCircleOutlined className="text-slate-400" />
                          </Tooltip>
                        </Space>
                      }
                    >
                      <Switch checkedChildren="Yes" unCheckedChildren="No" />
                    </Form.Item>
                  </Col>
                </Row>

                <Divider style={{ margin: '12px 0 16px' }} />

                <Alert
                  type="info"
                  showIcon
                  className="mb-4"
                  message="Parent is chosen here — not in the Excel sheet"
                  description={
                    type === 'SUPPLIER'
                      ? 'Ledgers will be created under the selected LIABILITY group (e.g. Accounts Payable). Opening credits post to Opening Balance Equity.'
                      : 'Ledgers will be created under the selected ASSET group (e.g. Accounts Receivable). Opening debits post to Opening Balance Equity.'
                  }
                />

                <Button
                  type="primary"
                  icon={<ThunderboltOutlined />}
                  loading={creating}
                  disabled={!selectedFile}
                  onClick={handleCreateSession}
                  size="large"
                >
                  Validate & create session
                </Button>
              </Form>
            </Card>
          )}

          {/* Step 1: session preview (editable) */}
          {session && (
            <Card
              title={
                <Space wrap>
                  <span>Import preview</span>
                  {session.preview?.canProceed ? (
                    <Tag color="success" icon={<CheckCircleOutlined />}>Ready</Tag>
                  ) : (
                    <Tag color="error" icon={<CloseCircleOutlined />}>Fix errors</Tag>
                  )}
                  <Tag color="blue">
                    Parent: {session.parentAccountCode} – {session.parentAccountName}
                  </Tag>
                  {session.offsetAccountCode && (
                    <Tag>
                      Offset: {session.offsetAccountCode} – {session.offsetAccountName}
                    </Tag>
                  )}
                </Space>
              }
              extra={
                <Space>
                  <Button onClick={handleSaveEdits} loading={creating}>
                    Save row edits
                  </Button>
                  <Button
                    type="primary"
                    size="large"
                    disabled={!session.preview?.canProceed}
                    loading={posting}
                    onClick={handleConfirmSession}
                    icon={<CheckCircleOutlined />}
                  >
                    Post ledgers & openings
                  </Button>
                </Space>
              }
            >
              <Row gutter={16} className="mb-4">
                <Col xs={12} sm={6} className="mb-3">
                  <Statistic title="Total rows" value={session.preview?.totalRows ?? 0} />
                </Col>
                <Col xs={12} sm={6} className="mb-3">
                  <Statistic
                    title="Valid"
                    value={session.preview?.validRows ?? 0}
                    valueStyle={{ color: '#16a34a' }}
                  />
                </Col>
                <Col xs={12} sm={6} className="mb-3">
                  <Statistic
                    title="Errors"
                    value={session.preview?.errorRows ?? 0}
                    valueStyle={{
                      color: (session.preview?.errorRows ?? 0) > 0 ? '#dc2626' : undefined,
                    }}
                  />
                </Col>
                <Col xs={12} sm={6} className="mb-3">
                  <Statistic
                    title="Openings (Dr / Cr)"
                    value={`${fmt(session.totalOpeningDebit)} / ${fmt(session.totalOpeningCredit)}`}
                  />
                </Col>
              </Row>

              {(session.preview?.errorRows ?? 0) > 0 && (
                <Alert
                  type="warning"
                  showIcon
                  className="mb-4"
                  message={`${session.preview.errorRows} row(s) have errors`}
                  description={
                    <ul className="list-disc pl-4 mt-1 space-y-1 text-sm max-h-36 overflow-y-auto">
                      {(session.preview?.rows || [])
                        .filter((r) => r.status === 'ERROR')
                        .map((r) => (
                          <li key={r.rowNumber}>
                            <strong>Row {r.rowNumber}</strong>
                            {r.accountCode ? ` (${r.accountCode})` : ''}: {r.errors.join(' · ')}
                          </li>
                        ))}
                    </ul>
                  }
                />
              )}

              {session.preview?.canProceed && (
                <Alert
                  type="success"
                  showIcon
                  className="mb-4"
                  message="Ready to post"
                  description={
                    <>
                      {session.preview.validRows} ledgers under{' '}
                      <strong>
                        {session.parentAccountCode} – {session.parentAccountName}
                      </strong>
                      {session.openingLineCount > 0 && (
                        <>
                          {' '}
                          · {session.openingLineCount} opening line(s) →{' '}
                          {session.offsetAccountName || 'Opening Balance Equity'}
                        </>
                      )}
                    </>
                  }
                />
              )}

              <Spin spinning={creating || posting}>
                <Table
                  columns={columns}
                  dataSource={editableRows}
                  rowKey={(r) => `${r.rowNumber}-${r.partyKey ?? r.accountCode}`}
                  size="small"
                  scroll={{ x: 1100, y: 420 }}
                  pagination={{ pageSize: 50, showSizeChanger: true, showTotal: (t) => `${t} rows` }}
                  rowClassName={(r) => (r.status === 'ERROR' ? 'bg-red-50' : '')}
                />
              </Spin>

              <div className="mt-3">
                <Button type="link" onClick={() => { setSession(null); setCurrentStep(0); }}>
                  ← Back to upload / change parent
                </Button>
              </div>
            </Card>
          )}
        </>
      )}

      <Card size="small" className="mt-4 bg-slate-50 border-dashed">
        <Paragraph type="secondary" className="mb-1 text-xs">
          <strong>{label} import rules</strong>
        </Paragraph>
        <ul className="text-xs text-slate-500 m-0 pl-4 space-y-1">
          <li>Download the template — it lists active {label.toLowerCase()}s from the master.</li>
          <li>
            Fill <strong>Account Code</strong> yourself. Do not change <strong>Party Key</strong>.
          </li>
          <li>
            <strong>Parent group is selected in this screen</strong> after upload — not in the Excel file.
          </li>
          <li>
            Opening Debit / Credit are optional. All non-zero openings post as one OPENING journal to
            Opening Balance Equity.
          </li>
          <li>This does not create purchase/sales invoices or change AP/AR operational outstanding.</li>
        </ul>
      </Card>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════════════
   Opening Balance Import Panel (unchanged logic)
   ═══════════════════════════════════════════════════════════════════════════ */

const OpeningBalancePanel: React.FC = () => {
  const { currentFiscalPeriod, allFiscalPeriods } = useFiscalPeriod();
  const [form] = Form.useForm<ObFormValues>();
  const { selectedFile, clear, uploadProps } = useExcelUpload();

  const [preview, setPreview] = useState<ObPreview | null>(null);
  const [confirmResult, setConfirmResult] = useState<ObConfirmResult | null>(null);
  const [validating, setValidating] = useState(false);
  const [posting, setPosting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);

  const voucherMode = Form.useWatch('voucherNumberMode', form);

  const handleReset = () => {
    clear();
    setPreview(null);
    setConfirmResult(null);
    setCurrentStep(0);
    form.resetFields();
    form.setFieldsValue({
      asOfDate: currentFiscalPeriod?.start_date ? dayjs(currentFiscalPeriod.start_date) : dayjs().startOf('year'),
      fiscalPeriodId: currentFiscalPeriod?.id,
      voucherNumberMode: 'AUTO',
      overwriteExisting: false,
    });
  };

  useEffect(() => {
    setPreview(null);
    setConfirmResult(null);
    if (selectedFile) setCurrentStep(0);
  }, [selectedFile]);

  const handleDownloadTemplate = async () => {
    setDownloading(true);
    try {
      await downloadBlob('/accounting/opening-balance/template', 'opening-balance-template.xlsx');
      message.success('Opening balance template downloaded');
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Failed to download template');
    } finally {
      setDownloading(false);
    }
  };

  const buildFormData = (file: RcFile, values: ObFormValues) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('asOfDate', values.asOfDate.format('YYYY-MM-DD'));
    if (values.fiscalPeriodId) fd.append('fiscalPeriodId', String(values.fiscalPeriodId));
    fd.append('voucherNumberMode', values.voucherNumberMode);
    if (values.voucherNumberMode === 'CUSTOM' && values.voucherNumber) {
      fd.append('voucherNumber', values.voucherNumber);
    }
    if (values.narration) fd.append('narration', values.narration);
    fd.append('overwriteExisting', String(!!values.overwriteExisting));
    return fd;
  };

  const handleValidate = async () => {
    if (!selectedFile) {
      message.warning('Please upload an Excel file first');
      return;
    }
    try {
      const values = await form.validateFields();
      setValidating(true);
      setPreview(null);
      setConfirmResult(null);

      const res = await api.post<ObPreview>(
        '/accounting/opening-balance/validate',
        buildFormData(selectedFile, values),
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );

      setPreview(res.data);
      setCurrentStep(1);

      if (res.data.canProceed) {
        message.success(`Validation passed — ${res.data.validRows} accounts ready to post`);
      } else {
        message.warning(
          res.data.errorRows > 0
            ? `Found ${res.data.errorRows} error(s). Fix them before posting.`
            : 'Debits and credits do not balance.',
        );
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || err.response?.data?.detail || 'Validation failed';
      message.error(typeof msg === 'string' ? msg : 'Validation failed');
    } finally {
      setValidating(false);
    }
  };

  const handleConfirm = async () => {
    if (!selectedFile || !preview?.canProceed) return;
    try {
      const values = await form.validateFields();
      setPosting(true);

      const res = await api.post<ObConfirmResult>(
        '/accounting/opening-balance/confirm',
        buildFormData(selectedFile, values),
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );

      setConfirmResult(res.data);
      setCurrentStep(2);
      message.success(`Opening balances posted as ${res.data.voucherNumber}`);
    } catch (err: any) {
      const data = err.response?.data;
      if (data?.preview) {
        setPreview(data.preview);
        message.error(data.message || 'Cannot post — sheet has errors');
      } else {
        message.error(data?.message || data?.detail || 'Failed to post opening balances');
      }
    } finally {
      setPosting(false);
    }
  };

  const columns: ColumnsType<ObRowResult> = [
    { title: '#', dataIndex: 'rowNumber', width: 50, fixed: 'left', render: (v) => <Text type="secondary">{v}</Text> },
    {
      title: 'Account',
      key: 'account',
      width: 240,
      fixed: 'left',
      render: (_, r) => (
        <div>
          <Text strong className="font-mono text-xs">{r.accountCode}</Text>
          {r.accountName && <div className="text-xs text-slate-500 truncate max-w-[200px]">{r.accountName}</div>}
        </div>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 90,
      render: (s: RowStatus) => (
        <Tag color={statusColor(s)} icon={s === 'VALID' ? <CheckCircleOutlined /> : <CloseCircleOutlined />}>
          {s}
        </Tag>
      ),
    },
    {
      title: 'Debit', dataIndex: 'debit', width: 110, align: 'right',
      render: (v) => (v != null && v > 0 ? <span className="font-mono">{fmt(v)}</span> : '—'),
    },
    {
      title: 'Credit', dataIndex: 'credit', width: 110, align: 'right',
      render: (v) => (v != null && v > 0 ? <span className="font-mono">{fmt(v)}</span> : '—'),
    },
    { title: 'Currency', dataIndex: 'currency', width: 80, render: (v) => v || 'INR' },
    { title: 'As Of', dataIndex: 'asOfDate', width: 110, render: (v) => (v ? dayjs(v).format('DD-MMM-YYYY') : '—') },
    {
      title: 'Errors',
      dataIndex: 'errors',
      width: 260,
      ellipsis: true,
      render: (errs: string[]) =>
        errs?.length ? (
          <Tooltip title={errs.join(' · ')}>
            <Text type="danger" className="text-xs">{errs.join(' · ')}</Text>
          </Tooltip>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
  ];

  const initialValues: Partial<ObFormValues> = {
    asOfDate: currentFiscalPeriod?.start_date ? dayjs(currentFiscalPeriod.start_date) : dayjs().startOf('year'),
    fiscalPeriodId: currentFiscalPeriod?.id,
    voucherNumberMode: 'AUTO',
    overwriteExisting: false,
  };

  return (
    <div>
      <Row justify="space-between" align="middle" gutter={[12, 12]} className="mb-4">
        <Col xs={24} lg={12}>
          <Text type="secondary">Import starting balances as one balanced OPENING_BALANCE voucher.</Text>
        </Col>
        <Col>
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={handleReset}>Reset</Button>
            <Button icon={<DownloadOutlined />} loading={downloading} onClick={handleDownloadTemplate}>
              Download Template
            </Button>
          </Space>
        </Col>
      </Row>

      <Card size="small" className="mb-4" styles={{ body: { padding: '12px 20px' } }}>
        <Steps
          current={currentStep}
          size="small"
          items={[{ title: 'Upload & Options' }, { title: 'Validate' }, { title: 'Posted' }]}
        />
      </Card>

      {confirmResult && (
        <Result
          status="success"
          title="Opening balances posted successfully"
          subTitle={
            <div className="space-y-1">
              <div>
                Voucher: <Text strong className="font-mono text-base">{confirmResult.voucherNumber}</Text>
              </div>
              <div>
                {confirmResult.accountsPosted} accounts · Debit {fmt(confirmResult.totalDebit)} · Credit{' '}
                {fmt(confirmResult.totalCredit)}
              </div>
            </div>
          }
          extra={<Button type="primary" onClick={handleReset}>Import Another Batch</Button>}
          className="mb-4 bg-white rounded-lg border"
        />
      )}

      {!confirmResult && (
        <>
          <Card title={<Space><FileExcelOutlined /><span>Upload file & options</span></Space>} className="mb-4">
            <Form form={form} layout="vertical" initialValues={initialValues} requiredMark="optional">
              <Row gutter={24}>
                <Col xs={24} md={14} className="mb-4 md:mb-0">
                  <Dragger {...uploadProps}>
                    <p className="ant-upload-drag-icon"><UploadOutlined style={{ color: '#1677ff' }} /></p>
                    <p className="ant-upload-text">Click or drag opening-balance Excel here</p>
                    <p className="ant-upload-hint">Use the official template. Only .xlsx / .xls.</p>
                  </Dragger>
                </Col>
                <Col xs={24} md={10}>
                  <Form.Item
                    label="As-of Date"
                    name="asOfDate"
                    rules={[{ required: true, message: 'Required' }]}
                    tooltip="Default posting date for rows that omit their own date"
                  >
                    <DatePicker
                      className="w-full"
                      format="DD-MMM-YYYY"
                      disabledDate={(d) => !!d && d.isAfter(dayjs(), 'day')}
                    />
                  </Form.Item>

                  <Form.Item label="Fiscal Period" name="fiscalPeriodId">
                    <Select
                      allowClear
                      placeholder="Current fiscal period"
                      options={(allFiscalPeriods || []).map((p: any) => ({
                        value: p.id,
                        label: p.period_name || `FY ${p.year}`,
                      }))}
                    />
                  </Form.Item>

                  <Form.Item label="Voucher Number" name="voucherNumberMode" rules={[{ required: true }]}>
                    <Select
                      options={[
                        { value: 'AUTO', label: 'Auto-generate (OB-YYYY-####)' },
                        { value: 'CUSTOM', label: 'Custom number' },
                      ]}
                    />
                  </Form.Item>

                  {voucherMode === 'CUSTOM' && (
                    <Form.Item
                      label="Custom Voucher No"
                      name="voucherNumber"
                      rules={[{ required: true, message: 'Enter a voucher number' }]}
                    >
                      <Input placeholder="e.g. OB-Migration-01" />
                    </Form.Item>
                  )}

                  <Form.Item label="Batch Narration" name="narration">
                    <TextArea rows={2} placeholder="Opening balance import from Tally…" maxLength={500} showCount />
                  </Form.Item>

                  <Form.Item
                    name="overwriteExisting"
                    valuePropName="checked"
                    label={
                      <Space size={4}>
                        Overwrite existing
                        <Tooltip title="If an account already has an OPENING_BALANCE entry, reverse it and replace">
                          <InfoCircleOutlined className="text-slate-400" />
                        </Tooltip>
                      </Space>
                    }
                  >
                    <Switch checkedChildren="Yes" unCheckedChildren="No" />
                  </Form.Item>
                </Col>
              </Row>

              <Divider style={{ margin: '12px 0 16px' }} />

              <Button
                type="primary"
                icon={<ThunderboltOutlined />}
                loading={validating}
                disabled={!selectedFile}
                onClick={handleValidate}
                size="large"
              >
                Validate Sheet
              </Button>
            </Form>
          </Card>

          {preview && (
            <Card
              title={
                <Space>
                  <span>Validation Preview</span>
                  {preview.canProceed ? (
                    <Tag color="success" icon={<CheckCircleOutlined />}>Ready</Tag>
                  ) : (
                    <Tag color="error" icon={<CloseCircleOutlined />}>Fix errors</Tag>
                  )}
                </Space>
              }
              extra={
                <Button
                  type="primary"
                  size="large"
                  disabled={!preview.canProceed}
                  loading={posting}
                  onClick={handleConfirm}
                  icon={<CheckCircleOutlined />}
                >
                  Post Opening Balances
                </Button>
              }
            >
              <Row gutter={16} className="mb-4">
                <Col xs={12} sm={8} lg={4} className="mb-3"><Statistic title="Total Rows" value={preview.totalRows} /></Col>
                <Col xs={12} sm={8} lg={4} className="mb-3">
                  <Statistic title="Valid" value={preview.validRows} valueStyle={{ color: '#16a34a' }} />
                </Col>
                <Col xs={12} sm={8} lg={4} className="mb-3">
                  <Statistic
                    title="Errors"
                    value={preview.errorRows}
                    valueStyle={{ color: preview.errorRows > 0 ? '#dc2626' : undefined }}
                  />
                </Col>
                <Col xs={12} sm={8} lg={4} className="mb-3">
                  <Statistic
                    title="Total Debit" value={preview.totalDebit} precision={2} prefix="₹"
                    valueStyle={{ fontFamily: 'monospace', fontSize: 15 }}
                  />
                </Col>
                <Col xs={12} sm={8} lg={4} className="mb-3">
                  <Statistic
                    title="Total Credit" value={preview.totalCredit} precision={2} prefix="₹"
                    valueStyle={{ fontFamily: 'monospace', fontSize: 15 }}
                  />
                </Col>
                <Col xs={12} sm={8} lg={4} className="mb-3">
                  <Statistic
                    title="Difference" value={preview.difference} precision={2} prefix="₹"
                    valueStyle={{
                      fontFamily: 'monospace', fontSize: 15,
                      color: preview.isBalanced ? '#16a34a' : '#dc2626',
                    }}
                  />
                </Col>
              </Row>

              {!preview.isBalanced && (
                <Alert
                  type="error"
                  showIcon
                  className="mb-4"
                  message="Debits and credits do not balance"
                  description={
                    <div className="space-y-1 text-sm">
                      <div>
                        Total Debit: <strong>₹{fmt(preview.totalDebit)}</strong>
                        {' · '}
                        Total Credit: <strong>₹{fmt(preview.totalCredit)}</strong>
                        {' · '}
                        Difference: <strong className="text-red-600">₹{fmt(Math.abs(preview.difference))}</strong>
                        {preview.difference > 0 ? ' (extra debit)' : ' (extra credit)'}
                      </div>
                      <div className="text-slate-600">
                        Add the missing side so totals match (e.g. put the difference on Capital / Opening Equity).
                      </div>
                    </div>
                  }
                />
              )}

              {preview.errorRows > 0 && (
                <Alert
                  type="warning"
                  showIcon
                  className="mb-4"
                  message={`${preview.errorRows} row(s) have errors — fix these before posting`}
                  description={
                    <ul className="list-disc pl-4 mt-1 space-y-1 text-sm max-h-36 overflow-y-auto">
                      {preview.rows
                        .filter((r) => r.status === 'ERROR')
                        .map((r) => (
                          <li key={r.rowNumber}>
                            <strong>Row {r.rowNumber}</strong>
                            {r.accountCode ? ` (${r.accountCode})` : ''}: {r.errors.join(' · ')}
                          </li>
                        ))}
                    </ul>
                  }
                />
              )}

              {preview.canProceed && (
                <Alert
                  type="success"
                  showIcon
                  className="mb-4"
                  message="Sheet is valid and balanced — ready to post"
                  description={`${preview.validRows} accounts · Debit ₹${fmt(preview.totalDebit)} = Credit ₹${fmt(preview.totalCredit)}`}
                />
              )}

              <Spin spinning={validating || posting}>
                <Table
                  columns={columns}
                  dataSource={preview.rows}
                  rowKey={(r) => `${r.rowNumber}-${r.accountCode}`}
                  size="small"
                  scroll={{ x: 1000, y: 400 }}
                  pagination={{ pageSize: 50, showSizeChanger: true, showTotal: (t) => `${t} rows` }}
                  rowClassName={(r) => (r.status === 'ERROR' ? 'bg-red-50' : '')}
                />
              </Spin>
            </Card>
          )}
        </>
      )}

      <Card size="small" className="mt-4 bg-slate-50 border-dashed">
        <Paragraph type="secondary" className="mb-1 text-xs"><strong>Opening balance rules</strong></Paragraph>
        <ul className="text-xs text-slate-500 m-0 pl-4 space-y-1">
          <li>Fill Opening Debit <em>or</em> Opening Credit per row — never both.</li>
          <li>Total debits must equal total credits (within 1 paisa).</li>
          <li>Account codes must already exist in the Chart of Accounts (import COA first if needed).</li>
          <li>One voucher is created with <code>reference_type = OPENING_BALANCE</code>.</li>
        </ul>
      </Card>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════════════
   Main page
   ═══════════════════════════════════════════════════════════════════════════ */

const tabLabel = (icon: React.ReactNode, text: string) => (
  <span className="flex items-center gap-2 px-1">
    {icon}
    {text}
  </span>
);

const DataImport: React.FC = () => {
  return (
    <div className="p-3 sm:p-6 max-w-7xl mx-auto">
      <Tabs
        defaultActiveKey="coa"
        type="card"
        size="large"
        destroyInactiveTabPane
        items={[
          {
            key: 'coa',
            label: tabLabel(<ApartmentOutlined />, 'Chart of Accounts'),
            children: <CoaImportPanel />,
          },
          {
            key: 'suppliers',
            label: tabLabel(<ShopOutlined />, 'Suppliers'),
            children: (
              <PartyImportPanel
                type="SUPPLIER"
                label="Supplier"
                intro='Create payable ledgers under a selected parent group for suppliers from the master. Opening credits post to Opening Balance Equity.'
                dropText="Click or drag the Suppliers Excel file here"
                templateFile="supplier-ledgers-import-template.xlsx"
                resultTitle="Supplier ledgers imported successfully"
              />
            ),
          },
          {
            key: 'clients',
            label: tabLabel(<TeamOutlined />, 'Clients'),
            children: (
              <PartyImportPanel
                type="CLIENT"
                label="Client"
                intro='Create receivable ledgers under a selected parent group for clients from the master. Opening debits post to Opening Balance Equity.'
                dropText="Click or drag the Clients Excel file here"
                templateFile="client-ledgers-import-template.xlsx"
                resultTitle="Client ledgers imported successfully"
              />
            ),
          },
          {
            key: 'opening_balance',
            label: tabLabel(<AccountBookOutlined />, 'Opening Balances'),
            children: <OpeningBalancePanel />,
          },
        ]}
      />
    </div>
  );
};

export default DataImport;