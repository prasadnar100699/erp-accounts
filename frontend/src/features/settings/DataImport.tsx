import React, { useState, useCallback, useEffect } from 'react';
import {
  Card,
  Button,
  Upload,
  Form,
  DatePicker,
  Select,
  Input,
  Switch,
  Table,
  Space,
  Typography,
  Row,
  Col,
  Statistic,
  Alert,
  Tag,
  message,
  Spin,
  Divider,
  Steps,
  Result,
  Tooltip,
  Tabs,
} from 'antd';
import {
  DownloadOutlined,
  UploadOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  FileExcelOutlined,
  ReloadOutlined,
  InfoCircleOutlined,
  ThunderboltOutlined,
  ApartmentOutlined,
  AccountBookOutlined,
  FolderOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import type { UploadFile, RcFile } from 'antd/es/upload/interface';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { Dayjs } from 'dayjs';
import api from '@/lib/api';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';

const { Title, Text, Paragraph } = Typography;
const { Dragger } = Upload;
const { TextArea } = Input;

/* ═══════════════════════════════════════════════════════════════════════════
   Shared helpers
   ═══════════════════════════════════════════════════════════════════════════ */

type RowStatus = 'VALID' | 'ERROR';

const fmt = (n: number) =>
  n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const statusColor = (status: RowStatus) => (status === 'VALID' ? 'success' : 'error');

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
   COA types
   ═══════════════════════════════════════════════════════════════════════════ */

interface CoaRowResult {
  rowNumber: number;
  accountCode: string;
  accountName: string;
  accountType: string;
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
  groupCount: number;
  ledgerCount: number;
}

interface CoaFormValues {
  updateExisting: boolean;
  defaultCurrency: string;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Opening Balance types
   ═══════════════════════════════════════════════════════════════════════════ */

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
      setFileList([{ uid: file.uid, name: file.name, status: 'done', size: file.size }]);
      return false;
    },
    onRemove: () => {
      clear();
    },
  };

  return { fileList, selectedFile, clear, uploadProps, setSelectedFile };
}

/* ═══════════════════════════════════════════════════════════════════════════
   COA Import Panel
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

  // Clear preview when file changes
  useEffect(() => {
    setPreview(null);
    setConfirmResult(null);
    if (selectedFile) setCurrentStep(0);
  }, [selectedFile]);

  const handleDownloadTemplate = async () => {
    setDownloading(true);
    try {
      await downloadBlob('/accounting/coa/import/template', 'coa-import-template.xlsx');
      message.success('COA template downloaded');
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
      message.success(
        `Imported ${res.data.created} new + ${res.data.updated} updated accounts`,
      );
    } catch (err: any) {
      const data = err.response?.data;
      if (data?.preview) {
        setPreview(data.preview);
        message.error(data.message || 'Cannot import — sheet has errors');
      } else {
        message.error(data?.message || data?.detail || 'Failed to import accounts');
      }
    } finally {
      setPosting(false);
    }
  };

  const columns: ColumnsType<CoaRowResult> = [
    {
      title: '#',
      dataIndex: 'rowNumber',
      width: 50,
      fixed: 'left',
      render: (v) => <Text type="secondary">{v}</Text>,
    },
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
    {
      title: 'Type',
      dataIndex: 'accountType',
      width: 100,
      render: (v) => <Tag>{v}</Tag>,
    },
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
      <Row justify="space-between" align="middle" className="mb-4">
        <Text type="secondary">
          Bulk-create groups and ledgers from Excel. Parents must appear above children.
        </Text>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={handleReset}>Reset</Button>
          <Button icon={<DownloadOutlined />} loading={downloading} onClick={handleDownloadTemplate}>
            Download Template
          </Button>
        </Space>
      </Row>

      <Card size="small" className="mb-4" styles={{ body: { padding: '12px 20px' } }}>
        <Steps
          current={currentStep}
          size="small"
          items={[
            { title: 'Upload & Options' },
            { title: 'Validate' },
            { title: 'Imported' },
          ]}
        />
      </Card>

      {confirmResult && (
        <Result
          status="success"
          title="Chart of Accounts imported successfully"
          subTitle={
            <div>
              {confirmResult.created} created · {confirmResult.updated} updated ·{' '}
              {confirmResult.groupCount} groups · {confirmResult.ledgerCount} ledgers
            </div>
          }
          extra={<Button type="primary" onClick={handleReset}>Import Another Batch</Button>}
          className="mb-4 bg-white rounded-lg border"
        />
      )}

      {!confirmResult && (
        <>
          <Card
            title={<Space><FileExcelOutlined /><span>Upload file & options</span></Space>}
            className="mb-4"
          >
            <Form
              form={form}
              layout="vertical"
              initialValues={{ updateExisting: false, defaultCurrency: 'INR' }}
            >
              <Row gutter={24}>
                <Col xs={24} md={14}>
                  <Dragger {...uploadProps}>
                    <p className="ant-upload-drag-icon">
                      <UploadOutlined style={{ color: '#1677ff' }} />
                    </p>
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

                  <Form.Item label="Default Currency" name="defaultCurrency">
                    <Select
                      options={[
                        { value: 'INR', label: 'INR' },
                        { value: 'USD', label: 'USD' },
                        { value: 'EUR', label: 'EUR' },
                        { value: 'GBP', label: 'GBP' },
                        { value: 'AED', label: 'AED' },
                      ]}
                    />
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
                <Col xs={12} sm={6}><Statistic title="Total Rows" value={preview.totalRows} /></Col>
                <Col xs={12} sm={6}>
                  <Statistic title="Valid" value={preview.validRows} valueStyle={{ color: '#16a34a' }} />
                </Col>
                <Col xs={12} sm={6}>
                  <Statistic
                    title="Errors"
                    value={preview.errorRows}
                    valueStyle={{ color: preview.errorRows > 0 ? '#dc2626' : undefined }}
                  />
                </Col>
                <Col xs={12} sm={6}>
                  <Statistic
                    title="Groups / Ledgers"
                    value={`${preview.groupCount} / ${preview.ledgerCount}`}
                  />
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
                  scroll={{ x: 900, y: 400 }}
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
          <li>Parent Code must exist in the sheet <em>above</em> this row, or already in the COA.</li>
          <li>Enable &quot;Update existing&quot; to overwrite accounts that already have the same code.</li>
        </ul>
      </Card>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════════════
   Opening Balance Import Panel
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
      asOfDate: currentFiscalPeriod?.start_date
        ? dayjs(currentFiscalPeriod.start_date)
        : dayjs().startOf('year'),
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
    {
      title: '#',
      dataIndex: 'rowNumber',
      width: 50,
      fixed: 'left',
      render: (v) => <Text type="secondary">{v}</Text>,
    },
    {
      title: 'Account',
      key: 'account',
      width: 240,
      fixed: 'left',
      render: (_, r) => (
        <div>
          <Text strong className="font-mono text-xs">{r.accountCode}</Text>
          {r.accountName && (
            <div className="text-xs text-slate-500 truncate max-w-[200px]">{r.accountName}</div>
          )}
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
      title: 'Debit',
      dataIndex: 'debit',
      width: 110,
      align: 'right',
      render: (v) => (v != null && v > 0 ? <span className="font-mono">{fmt(v)}</span> : '—'),
    },
    {
      title: 'Credit',
      dataIndex: 'credit',
      width: 110,
      align: 'right',
      render: (v) => (v != null && v > 0 ? <span className="font-mono">{fmt(v)}</span> : '—'),
    },
    {
      title: 'Currency',
      dataIndex: 'currency',
      width: 80,
      render: (v) => v || 'INR',
    },
    {
      title: 'As Of',
      dataIndex: 'asOfDate',
      width: 110,
      render: (v) => (v ? dayjs(v).format('DD-MMM-YYYY') : '—'),
    },
    {
      title: 'Errors',
      dataIndex: 'errors',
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
    asOfDate: currentFiscalPeriod?.start_date
      ? dayjs(currentFiscalPeriod.start_date)
      : dayjs().startOf('year'),
    fiscalPeriodId: currentFiscalPeriod?.id,
    voucherNumberMode: 'AUTO',
    overwriteExisting: false,
  };

  return (
    <div>
      <Row justify="space-between" align="middle" className="mb-4">
        <Text type="secondary">
          Import starting balances as one balanced OPENING_BALANCE voucher.
        </Text>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={handleReset}>Reset</Button>
          <Button icon={<DownloadOutlined />} loading={downloading} onClick={handleDownloadTemplate}>
            Download Template
          </Button>
        </Space>
      </Row>

      <Card size="small" className="mb-4" styles={{ body: { padding: '12px 20px' } }}>
        <Steps
          current={currentStep}
          size="small"
          items={[
            { title: 'Upload & Options' },
            { title: 'Validate' },
            { title: 'Posted' },
          ]}
        />
      </Card>

      {confirmResult && (
        <Result
          status="success"
          title="Opening balances posted successfully"
          subTitle={
            <div className="space-y-1">
              <div>
                Voucher:{' '}
                <Text strong className="font-mono text-base">{confirmResult.voucherNumber}</Text>
              </div>
              <div>
                {confirmResult.accountsPosted} accounts · Debit {fmt(confirmResult.totalDebit)} ·
                Credit {fmt(confirmResult.totalCredit)}
              </div>
            </div>
          }
          extra={<Button type="primary" onClick={handleReset}>Import Another Batch</Button>}
          className="mb-4 bg-white rounded-lg border"
        />
      )}

      {!confirmResult && (
        <>
          <Card
            title={<Space><FileExcelOutlined /><span>Upload file & options</span></Space>}
            className="mb-4"
          >
            <Form form={form} layout="vertical" initialValues={initialValues} requiredMark="optional">
              <Row gutter={24}>
                <Col xs={24} md={14}>
                  <Dragger {...uploadProps}>
                    <p className="ant-upload-drag-icon">
                      <UploadOutlined style={{ color: '#1677ff' }} />
                    </p>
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
                    <TextArea
                      rows={2}
                      placeholder="Opening balance import from Tally…"
                      maxLength={500}
                      showCount
                    />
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
                <Col xs={12} sm={4}><Statistic title="Total Rows" value={preview.totalRows} /></Col>
                <Col xs={12} sm={4}>
                  <Statistic title="Valid" value={preview.validRows} valueStyle={{ color: '#16a34a' }} />
                </Col>
                <Col xs={12} sm={4}>
                  <Statistic
                    title="Errors"
                    value={preview.errorRows}
                    valueStyle={{ color: preview.errorRows > 0 ? '#dc2626' : undefined }}
                  />
                </Col>
                <Col xs={12} sm={4}>
                  <Statistic
                    title="Total Debit"
                    value={preview.totalDebit}
                    precision={2}
                    prefix="₹"
                    valueStyle={{ fontFamily: 'monospace', fontSize: 15 }}
                  />
                </Col>
                <Col xs={12} sm={4}>
                  <Statistic
                    title="Total Credit"
                    value={preview.totalCredit}
                    precision={2}
                    prefix="₹"
                    valueStyle={{ fontFamily: 'monospace', fontSize: 15 }}
                  />
                </Col>
                <Col xs={12} sm={4}>
                  <Statistic
                    title="Difference"
                    value={preview.difference}
                    precision={2}
                    prefix="₹"
                    valueStyle={{
                      fontFamily: 'monospace',
                      fontSize: 15,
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
                        Difference:{' '}
                        <strong className="text-red-600">₹{fmt(Math.abs(preview.difference))}</strong>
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
   Main page — tabs for COA + Opening Balance
   ═══════════════════════════════════════════════════════════════════════════ */

const DataImport: React.FC = () => {
  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-6">
        <Title level={4} style={{ margin: 0 }}>
          Data Import
        </Title>
        <Text type="secondary">
          Bulk-import Chart of Accounts and Opening Balances from Excel
        </Text>
      </div>

      <Tabs
        defaultActiveKey="coa"
        type="card"
        size="large"
        items={[
          {
            key: 'coa',
            label: (
              <span className="flex items-center gap-2 px-1">
                <ApartmentOutlined />
                Chart of Accounts
              </span>
            ),
            children: <CoaImportPanel />,
          },
          {
            key: 'opening_balance',
            label: (
              <span className="flex items-center gap-2 px-1">
                <AccountBookOutlined />
                Opening Balances
              </span>
            ),
            children: <OpeningBalancePanel />,
          },
        ]}
      />
    </div>
  );
};

export default DataImport;