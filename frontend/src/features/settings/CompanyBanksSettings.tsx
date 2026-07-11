// frontend/src/features/settings/CompanyBanksSettings.tsx
import React, { useState, useEffect } from 'react';
import {
  Modal,
  Form,
  Input,
  Select,
  Button,
  Row,
  Col,
  Switch,
  Checkbox,
  Divider,
  Space,
  Tag,
  Spin,
  Empty,
  Typography,
  Table,
  message,
  Tooltip,
  Alert,
  Popconfirm,
  Badge,
  Descriptions,
  Drawer,
  Steps,
  Card,
  Statistic,
} from 'antd';
import {
  PlusOutlined,
  EyeOutlined,
  EditOutlined,
  DeleteOutlined,
  BankOutlined,
  LinkOutlined,
  FileTextOutlined,
  ExclamationCircleOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  StopOutlined,
  InfoCircleOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { getApiBaseUrl } from '@/lib/apiConfig';

const { Title, Text } = Typography;
const { Option } = Select;

interface CompanyBank {
  bank_id: number;
  bank_key: number;

  bank_name: string;
  account_number: string;
  currency_code: string;

  // Identity / contact detail fields (shown in View Details drawer)
  branch?: string;
  account_holder?: string;
  address?: string;
  ifsc?: string;
  swift_code?: string;
  iban_code?: string;
  ad_code?: string;
  bsr_code?: string;
  currency_key?: number;
  status?: 'active' | 'inactive' | string;

  // Payment configuration fields — drive AP Payment readiness
  ledger_account_id?: number;
  ledger_name?: string;

  slip_template_id?: number;
  slip_template_name?: string;

  ready_for_payment?: boolean;

  missing_ledger?: boolean;
  missing_template?: boolean;
}

interface BankSlipTemplate {
  id: number;
  slip_module: string;
  template_no: number;
  template_uid: string;
  bank_id: number | null; // NOTE: this is company_bank_details_key (unique account id), NOT bank_master.bank_key
}

interface BankMaster {
  bank_key: number;
  bank_name: string;
}

interface CurrencyMaster {
  currency_key: number;
  currency_name: string;
  currency_code: string;
  symbol: string;
}

interface CoaAccount {
  id: number;
  code: string;
  name: string;
}

const apiBase = getApiBaseUrl();
const fi = { marginBottom: 10 } as const;

const tok = () => localStorage.getItem('token') || '';
const authHeader = () => ({ Authorization: `Bearer ${tok()}` });
const jsonHeaders = () => ({ ...authHeader(), 'Content-Type': 'application/json' });

// ─── AP Payment readiness helpers ─────────────────────────────────────────────
// A bank can only be used in AP Supplier Payments once it has BOTH a ledger
// mapping and a slip template assigned. These helpers compute that status from
// whatever the existing /banks API already returns — no backend changes.

type ApReadiness = 'READY' | 'PARTIAL' | 'NOT_READY';

const getBankReadiness = (
  bank: CompanyBank,
): { status: ApReadiness; hasLedger: boolean; hasTemplate: boolean } => {
  const hasLedger =
    bank.missing_ledger !== undefined
      ? !bank.missing_ledger
      : !!(bank.ledger_account_id || bank.ledger_name);
  const hasTemplate =
    bank.missing_template !== undefined
      ? !bank.missing_template
      : !!(bank.slip_template_id || bank.slip_template_name);

  let status: ApReadiness;
  if (bank.ready_for_payment !== undefined) {
    status = bank.ready_for_payment ? 'READY' : hasLedger || hasTemplate ? 'PARTIAL' : 'NOT_READY';
  } else {
    status = hasLedger && hasTemplate ? 'READY' : hasLedger || hasTemplate ? 'PARTIAL' : 'NOT_READY';
  }
  return { status, hasLedger, hasTemplate };
};

const ApStatusTag: React.FC<{ bank: CompanyBank }> = ({ bank }) => {
  const { status } = getBankReadiness(bank);
  if (status === 'READY') {
    return (
      <Tag color="success" icon={<CheckCircleOutlined />} style={{ fontWeight: 600 }}>
        READY
      </Tag>
    );
  }
  if (status === 'PARTIAL') {
    return (
      <Tag color="warning" icon={<ExclamationCircleOutlined />} style={{ fontWeight: 600 }}>
        PARTIAL CONFIGURATION
      </Tag>
    );
  }
  return (
    <Tag color="error" icon={<CloseCircleOutlined />} style={{ fontWeight: 600 }}>
      NOT READY
    </Tag>
  );
};

const MISSING_CONFIG_TOOLTIP = 'AP payments cannot be created until this configuration is completed.';

// ─── Friendly slip template naming ────────────────────────────────────────────
// The API only exposes technical identifiers (e.g. "ibb_slip", "template_0002").
// Until the backend exposes a real display name, derive a readable one on the
// frontend: short bank-code prefixes are upper-cased, "slip" becomes
// "Transfer Slip", everything else is title-cased.
const formatTemplateName = (raw?: string | null): string => {
  if (!raw) return 'Unnamed Template';
  const base = raw.split('.').pop() || raw;
  const words = base.replace(/[_-]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'Unnamed Template';

  const formatted = words.map((w, idx) => {
    const lower = w.toLowerCase();
    if (lower === 'slip') return 'Transfer Slip';
    if (idx === 0 && w.length <= 4) return w.toUpperCase();
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  });

  const text = formatted.join(' ');
  return /slip/i.test(text) ? text : `${text} Transfer Slip`;
};

// ─── Step 3 "Payment Readiness Checklist" helper ─────────────────────────────
const computeChecklist = (
  coaEnabled: boolean,
  slipEnabled: boolean,
  ledgerModeValue: 'assign' | 'create',
  watchedLedgerId: any,
  watchedNewLedgerName: any,
  watchedSlipIds: any,
  baselineLedgerDone: boolean,
  baselineSlipDone: boolean,
) => {
  const liveLedgerSelected =
    ledgerModeValue === 'assign'
      ? !!watchedLedgerId
      : !!(watchedNewLedgerName && String(watchedNewLedgerName).trim());
  const ledgerDone = coaEnabled && (liveLedgerSelected || baselineLedgerDone);

  const liveSlipSelected = Array.isArray(watchedSlipIds) && watchedSlipIds.length > 0;
  const slipDone = slipEnabled && (liveSlipSelected || baselineSlipDone);

  return { ledgerDone, slipDone, ready: ledgerDone && slipDone };
};

const ChecklistRow: React.FC<{
  label: string;
  done: boolean;
  doneText?: string;
  pendingText?: string;
  emphasize?: boolean;
}> = ({ label, done, doneText = 'Selected', pendingText = 'Pending', emphasize }) => (
  <div className="flex items-center gap-1.5">
    {done ? (
      <CheckCircleOutlined className="text-green-500" />
    ) : (
      <CloseCircleOutlined className="text-red-400" />
    )}
    <span
      className={
        emphasize
          ? done
            ? 'text-green-700 font-semibold'
            : 'text-red-600 font-semibold'
          : 'text-slate-600'
      }
    >
      {label}: {done ? doneText : pendingText}
    </span>
  </div>
);

// ─── Steps config ─────────────────────────────────────────────────────────────
const STEPS = [
  { title: 'Account Info', description: 'Bank & account details' },
  { title: 'Bank Codes', description: 'IFSC, SWIFT & more' },
  { title: 'Payment Configuration', description: 'Ledger mapping & AP readiness' },
];

// Only step 0 has truly required fields that block Next
const STEP_REQUIRED: Record<number, string[]> = {
  0: ['bank_key', 'bank_br_name', 'account_no', 'account_holder_name'],
  1: [],
  2: [],
};

// ─── Reusable stepper modal shell ─────────────────────────────────────────────
interface StepperModalProps {
  open: boolean;
  title: React.ReactNode;
  currentStep: number;
  onNext: () => void;
  onBack: () => void;
  onCancel: () => void;
  onFinish: () => void;
  submitting: boolean;
  finishLabel?: string;
  children: React.ReactNode;
}

const StepperModal: React.FC<StepperModalProps> = ({
  open, title, currentStep, onNext, onBack, onCancel, onFinish,
  submitting, finishLabel = 'Save', children,
}) => {
  const isFirst = currentStep === 0;
  const isLast = currentStep === STEPS.length - 1;

  const footer = (
    <div className="flex justify-between items-center">
      <span className="text-xs text-slate-400">Step {currentStep + 1} of {STEPS.length}</span>
      <Space>
        <Button onClick={onCancel} disabled={submitting}>Cancel</Button>
        {!isFirst && (
          <Button icon={<ArrowLeftOutlined />} onClick={onBack} disabled={submitting}>
            Back
          </Button>
        )}
        {!isLast ? (
          <Button type="primary" iconPosition="end" icon={<ArrowRightOutlined />} onClick={onNext}>
            Next
          </Button>
        ) : (
          <Button type="primary" icon={<PlusOutlined />} loading={submitting} onClick={onFinish}>
            {finishLabel}
          </Button>
        )}
      </Space>
    </div>
  );

  return (
    <Modal
      open={open}
      title={title}
      onCancel={onCancel}
      width="min(92vw, 900px)"
      styles={{ body: { padding: 0, maxHeight: '80vh', overflowY: 'auto' } }}
      footer={<div className="px-6 pb-4 pt-2">{footer}</div>}
      destroyOnHidden
    >
      {/* Steps header */}
      <div className="px-6 pt-5 pb-4 border-b border-slate-100 bg-slate-50">
        <Steps
          current={currentStep}
          size="small"
          items={STEPS.map((s, i) => ({
            title: s.title,
            description: <span className="text-xs">{s.description}</span>,
            status: i < currentStep ? 'finish' : i === currentStep ? 'process' : 'wait',
          }))}
        />
      </div>

      {/* Step content area */}
      <div className="px-6 py-4 min-h-[300px]">
        <div className="mb-2">
          <div className="text-base font-semibold text-slate-800">{STEPS[currentStep].title}</div>
          <div className="text-xs text-slate-400">{STEPS[currentStep].description}</div>
        </div>
        <Divider style={{ margin: '8px 0 14px 0' }} />
        {children}
      </div>
    </Modal>
  );
};

// ─── Main component ───────────────────────────────────────────────────────────
const CompanyBanksSettings: React.FC = () => {
  const [banks, setBanks] = useState<CompanyBank[]>([]);
  const [templates, setTemplates] = useState<BankSlipTemplate[]>([]);
  const [bankMasters, setBankMasters] = useState<BankMaster[]>([]);
  const [currencies, setCurrencies] = useState<CurrencyMaster[]>([]);
  const [coaAccounts, setCoaAccounts] = useState<CoaAccount[]>([]);
  const [bankLedgerMappings, setBankLedgerMappings] = useState<any[]>([]);
  const [banksWithLedger, setBanksWithLedger] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [coaLoading, setCoaLoading] = useState(false);

  // ── Add modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [addStep, setAddStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();
  const [enableCoa, setEnableCoa] = useState(true);
  const [enableSlip, setEnableSlip] = useState(true);
  const [ledgerMode, setLedgerMode] = useState<'assign' | 'create'>('assign');
  const [hasExistingLedgers, setHasExistingLedgers] = useState(false);

  // ── Edit modal state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingBank, setEditingBank] = useState<CompanyBank | null>(null);
  const [editStep, setEditStep] = useState(0);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editForm] = Form.useForm();
  const [editEnableCoa, setEditEnableCoa] = useState(true);
  const [editEnableSlip, setEditEnableSlip] = useState(true);
  const [editLedgerMode, setEditLedgerMode] = useState<'assign' | 'create'>('assign');

  // ── View drawer
  const [viewBank, setViewBank] = useState<CompanyBank | null>(null);
  const [showViewDrawer, setShowViewDrawer] = useState(false);

  // ── Delete
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // ── Nested modals
  const [showAddBankModal, setShowAddBankModal] = useState(false);
  const [showAddCurrencyModal, setShowAddCurrencyModal] = useState(false);
  const [addingBank, setAddingBank] = useState(false);
  const [addingCurrency, setAddingCurrency] = useState(false);
  const [addBankForm] = Form.useForm();
  const [addCurrencyForm] = Form.useForm();
  const [nestedTarget, setNestedTarget] = useState<'add' | 'edit'>('add');

  // ── Live watches that power the "Payment Readiness Checklist" in Step 3 ────
  const addLedgerAccountId = Form.useWatch('ledger_account_id', form);
  const addNewLedgerName = Form.useWatch('new_ledger_name', form);
  const addSlipTemplateIds = Form.useWatch('slip_template_ids', form);

  const editLedgerAccountId = Form.useWatch('ledger_account_id', editForm);
  const editNewLedgerName = Form.useWatch('new_ledger_name', editForm);
  const editSlipTemplateIds = Form.useWatch('slip_template_ids', editForm);

  // Baseline readiness of the bank currently being edited (before any new
  // selection is made in this session) — keeps the checklist accurate the
  // moment the Edit dialog opens, not just after the user touches a field.
  const editBaseline = editingBank
    ? getBankReadiness(editingBank)
    : { status: 'NOT_READY' as ApReadiness, hasLedger: false, hasTemplate: false };

  const addChecklist = computeChecklist(
    enableCoa, enableSlip, ledgerMode,
    addLedgerAccountId, addNewLedgerName, addSlipTemplateIds,
    false, false,
  );
  const editChecklist = computeChecklist(
    editEnableCoa, editEnableSlip, editLedgerMode,
    editLedgerAccountId, editNewLedgerName, editSlipTemplateIds,
    editBaseline.hasLedger, editBaseline.hasTemplate,
  );

  // ── Auto-generate Ledger Code ──────────────────────────────────────────────

  const autoGenerateLedgerCode = async (formInstance: any) => {
    try {
      const res = await fetch(`${apiBase}/accounting/coa/next-code?parent_id=5`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json();
        const nextCode = data.next_code || data.code || '1120-08';
        formInstance.setFieldValue('new_ledger_code', nextCode);
      }
    } catch (err) {
      console.error('Failed to generate ledger code:', err);
    }
  };

  // ── Data loading ───────────────────────────────────────────────────────────

  const refreshBanks = async () => {
    const res = await fetch(`${apiBase}/banks`, { headers: authHeader() });
    if (res.ok) setBanks(await res.json().then((d: any) => Array.isArray(d) ? d : []));
  };

  const refreshBankLedgerMappings = async () => {
    try {
      const res = await fetch(`${apiBase}/banks/bank-ledger-mapping`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json();
        const mappings = Array.isArray(data) ? data : [];
        setBankLedgerMappings(mappings);
        return mappings;
      }
    } catch (err) {
      console.error('Failed to load bank ledger mappings:', err);
    }
    setBankLedgerMappings([]);
    return [];
  };

  const refreshBanksWithLedger = async () => {
    try {
      const res = await fetch(`${apiBase}/banks/with-ledger`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json();
        const banksWithLedgerData = Array.isArray(data) ? data : [];
        setBanksWithLedger(banksWithLedgerData);
        return banksWithLedgerData;
      }
    } catch (err) {
      console.error('Failed to load banks with ledger:', err);
    }
    setBanksWithLedger([]);
    return [];
  };

  // ── Auto-generate code when entering 'create' mode ──────────────────────────
  useEffect(() => {
    if (ledgerMode === 'create' && !form.getFieldValue('new_ledger_code')) {
      autoGenerateLedgerCode(form);
    }
  }, [ledgerMode]);

  // ── Auto-generate code for edit form as well ──────────────────────────────
  useEffect(() => {
    if (editLedgerMode === 'create' && !editForm.getFieldValue('new_ledger_code')) {
      autoGenerateLedgerCode(editForm);
    }
  }, [editLedgerMode]);

  const fetchBankSlipTemplates = async () => {
    // Canonical route — see BankSlipController in bank-slip.module
    // (@Controller() @Get('bank-slip-templates')).
    // IMPORTANT: do NOT call `${apiBase}/bank-slip/bank-slip-templates` —
    // that path is swallowed by the unrelated
    // `@Controller('bank-slip') @Get(':paymentId')` route in the bank
    // module, which tries to ParseIntPipe "bank-slip-templates" as a
    // number and throws "Validation failed (numeric string is expected)".
    const res = await fetch(`${apiBase}/bank-slip-templates`, { headers: authHeader() });
    if (res.ok) {
      return res.json();
    }
    throw new Error('Failed to load bank slip templates');
  };

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [bR, tD, mR, cR] = await Promise.all([
          fetch(`${apiBase}/banks`, { headers: authHeader() }),
          fetchBankSlipTemplates(),
          fetch(`${apiBase}/banks/master`, { headers: authHeader() }),
          fetch(`${apiBase}/banks/currencies`, { headers: authHeader() }),
        ]);
        if (!bR.ok || !mR.ok || !cR.ok) throw new Error('Failed to load data');
        const [bD, mD, cD] = await Promise.all([bR.json(), mR.json(), cR.json()]);
        setBanks(Array.isArray(bD) ? bD : []);
        setTemplates(Array.isArray(tD) ? tD : []);
        setBankMasters(Array.isArray(mD) ? mD : []);
        setCurrencies(Array.isArray(cD) ? cD : []);
        await Promise.all([refreshBankLedgerMappings(), refreshBanksWithLedger()]);
      } catch (err) {
        message.error(err instanceof Error ? err.message : 'Failed to load data');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const loadCoaAccounts = async () => {
    setCoaLoading(true);
    try {
      const res = await fetch(`${apiBase}/banks/bank-accounts`, { headers: authHeader() });
      if (res.ok) {
        const data = await res.json();
        const accounts = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
        setCoaAccounts(accounts);
        const hasLedgers = accounts.length > 0;
        setHasExistingLedgers(hasLedgers);
        const mode = hasLedgers ? 'assign' : 'create';
        setLedgerMode(mode);
        setEditLedgerMode(mode);
      } else {
        setCoaAccounts([]);
        setHasExistingLedgers(false);
        setLedgerMode('create');
        setEditLedgerMode('create');
      }
    } catch {
      setCoaAccounts([]);
      setHasExistingLedgers(false);
      setLedgerMode('create');
      setEditLedgerMode('create');
    } finally {
      setCoaLoading(false);
    }
  };

  const createBankLedgerMapping = async (bankId: number, ledgerAccountId: number, isDefault = true) => {
    try {
      const res = await fetch(`${apiBase}/banks/bank-ledger-mapping`, {
        method: 'POST',
        headers: jsonHeaders(),
        body: JSON.stringify({ bank_id: bankId, ledger_account_id: ledgerAccountId, is_default: isDefault }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload.detail || 'Failed to map bank ledger');
      }
      return await res.json();
    } catch (err) {
      console.error('Failed to create bank ledger mapping:', err);
      throw err;
    }
  };

  const patchSlipTemplatesAssign = async (bankId: number, templateIds: number[]) => {
    if (!bankId || !Array.isArray(templateIds) || templateIds.length === 0) return;
    try {
      const res = await fetch(`${apiBase}/banks/slip-templates/assign`, {
        method: 'PATCH',
        headers: jsonHeaders(),
        body: JSON.stringify({ bank_id: bankId, template_ids: templateIds }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload.detail || 'Failed to assign slip templates');
      }
      return await res.json();
    } catch (err) {
      console.error('Failed to assign slip templates:', err);
      throw err;
    }
  };

  // ── Step navigation — validates only required fields for the current step ──

  const makeHandleNext = (
    currentStepIndex: number,
    formInstance: any,
    setStep: React.Dispatch<React.SetStateAction<number>>,
  ) => async () => {
    const required = STEP_REQUIRED[currentStepIndex];
    if (required.length > 0) {
      try {
        await formInstance.validateFields(required);
      } catch {
        return; // inline errors shown by antd
      }
    }
    setStep(s => s + 1);
  };

  // ── ADD ────────────────────────────────────────────────────────────────────

  const handleOpenAdd = () => {
    form.resetFields();
    setAddStep(0);
    setEnableCoa(true);
    setEnableSlip(true);
    loadCoaAccounts();
    setShowAddModal(true);
  };

  const handleAdd = async () => {
    const v = form.getFieldsValue(true);

    // Basic validation
    if (!v.bank_key || !v.bank_br_name || !v.account_no || !v.account_holder_name) {
      message.error('Please complete Step 1 (Account Info)');
      setAddStep(0);
      return;
    }

    if (enableCoa && ledgerMode === 'create') {
      try {
        await form.validateFields(['new_ledger_name']);
      } catch {
        return;
      }
    }

    setSubmitting(true);

    try {
      // 1. Prepare bank payload with optional new_ledger & ledger_account_id
      const bankPayload: any = {
        bank_key: v.bank_key,
        bank_name: bankMasters.find(b => b.bank_key === v.bank_key)?.bank_name || '',
        bank_br_name: v.bank_br_name,
        account_no: v.account_no,
        account_holder_name: v.account_holder_name,
        address: v.address || null,
        ifsc: v.ifsc || null,
        swift_code: v.swift_code || null,
        ad_code: v.ad_code || null,
        bsr_code: v.bsr_code || null,
        iban_code: v.iban_code || null,
        currency_key: v.currency_key ? Number(v.currency_key) : null,
      };

      // CRITICAL FIX: Pass ledger data DIRECTLY to backend instead of separate COA call
      // This allows the backend to:
      // 1. Create the ledger with parent's account type (not hardcoded Asset)
      // 2. Automatically create the bank-ledger mapping
      if (enableCoa) {
        if (ledgerMode === 'assign' && v.ledger_account_id) {
          // Assign existing ledger
          bankPayload.ledger_account_id = v.ledger_account_id;
        }
        else if (ledgerMode === 'create' && v.new_ledger_name) {
          // Request backend to create new ledger with mapping
          bankPayload.new_ledger = {
            code: v.new_ledger_code || null,
            name: v.new_ledger_name,
            description: v.new_ledger_description || null,
          };
        }
      }

      // Add slip template IDs if provided
      if (enableSlip && v.slip_template_ids?.length > 0) {
        bankPayload.slip_template_ids = v.slip_template_ids;
      }

      // Create Company Bank (with ledger creation and mapping all handled by backend)
      const bankRes = await fetch(`${apiBase}/banks/company`, {
        method: 'POST',
        headers: jsonHeaders(),
        body: JSON.stringify(bankPayload),
      });

      if (!bankRes.ok) {
        const errData = await bankRes.json().catch(() => ({}));
        throw new Error(errData.detail || 'Failed to create bank account');
      }

      const createdBank = await bankRes.json();
      const bankId = createdBank.company_bank_details_key || createdBank.bank_key || createdBank.id;
      const ledgerAccountId = createdBank.ledger_account_id;

      if (!bankId) {
        throw new Error('Failed to get bank ID from response');
      }

      // Log result
      console.log('✅ Bank created:', {
        bankId,
        ledgerAccountId,
        bankName: createdBank.bank_name,
      });

      message.success('Bank account created successfully with ledger mapping and slip templates!');
      await refreshBanks();
      setShowAddModal(false);
      form.resetFields();

    } catch (err: any) {
      message.error(err.message || 'Failed to create bank account');
    } finally {
      setSubmitting(false);
    }
  };

  // ── EDIT ───────────────────────────────────────────────────────────────────

  const handleOpenEdit = (bank: CompanyBank) => {
    setEditingBank(bank);
    setEditStep(0);
    setEditEnableCoa(true);
    setEditEnableSlip(true);
    editForm.resetFields();
    editForm.setFieldsValue({
      bank_key: bank.bank_key,
      bank_br_name: bank.branch,
      account_no: bank.account_number,
      account_holder_name: bank.account_holder,
      address: bank.address,
      ifsc: bank.ifsc,
      swift_code: bank.swift_code,
      iban_code: bank.iban_code,
      ad_code: bank.ad_code,
      bsr_code: bank.bsr_code,
      currency_key: bank.currency_key,
    });
    loadCoaAccounts();
    setShowEditModal(true);
  };

  const handleEdit = async () => {
    if (!editingBank) return;
    const v = editForm.getFieldsValue(true);

    if (!v.bank_key || !v.bank_br_name || !v.account_no || !v.account_holder_name) {
      message.error('Required fields are missing. Please go back to Step 1 and complete them.');
      setEditStep(0);
      return;
    }

    if (editEnableCoa && editLedgerMode === 'create') {
      try { await editForm.validateFields(['new_ledger_code', 'new_ledger_name']); } catch { return; }
    }

    setEditSubmitting(true);
    try {
      const payload: any = {
        bank_key: v.bank_key,
        bank_name: bankMasters.find(b => b.bank_key === v.bank_key)?.bank_name || editingBank.bank_name,
        bank_br_name: v.bank_br_name,
        account_no: v.account_no,
        account_holder_name: v.account_holder_name,
        address: v.address || null,
        ifsc: v.ifsc || null,
        swift_code: v.swift_code || null,
        ad_code: v.ad_code || null,
        bsr_code: v.bsr_code || null,
        iban_code: v.iban_code || null,
        currency_key: v.currency_key || null,
        slip_template_ids: editEnableSlip ? (v.slip_template_ids || []) : [],
      };

      if (editEnableCoa) {
        if (editLedgerMode === 'assign') {
          payload.ledger_account_id = v.ledger_account_id || null;
        } else {
          payload.new_ledger = {
            code: v.new_ledger_code,
            name: v.new_ledger_name,
            description: v.new_ledger_description || null,
          };
        }
      }

      const res = await fetch(`${apiBase}/banks/company/${editingBank.bank_id}`, {
        method: 'PUT', headers: jsonHeaders(), body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error((await res.json()).detail || 'Failed to update bank');
      message.success('Bank updated successfully!');
      await refreshBanks();
      setShowEditModal(false);
      setEditingBank(null);
      editForm.resetFields();
    } catch (err: any) {
      message.error(err.message || 'Failed to update bank');
    } finally {
      setEditSubmitting(false);
    }
  };

  // ── Misc handlers ──────────────────────────────────────────────────────────

  const handleToggleStatus = async (bank: CompanyBank) => {
    const newStatus = bank.status === 'active' ? 'inactive' : 'active';
    try {
      const res = await fetch(`${apiBase}/banks/company/${bank.bank_id}/status`, {
        method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error((await res.json()).detail || 'Failed to update status');
      message.success(`Bank marked as ${newStatus}`);
      await refreshBanks();
    } catch (err: any) { message.error(err.message || 'Failed to update status'); }
  };

  const handleDelete = async (bank: CompanyBank) => {
    setDeletingId(bank.bank_id);
    try {
      const res = await fetch(`${apiBase}/banks/company/${bank.bank_id}`, {
        method: 'DELETE', headers: authHeader(),
      });
      if (!res.ok && res.status !== 204) throw new Error((await res.json()).detail || 'Failed to delete');
      message.success(`"${bank.bank_name}" deleted successfully`);
      await refreshBanks();
    } catch (err: any) {
      message.error(err.message || 'Failed to delete bank');
    } finally { setDeletingId(null); }
  };

  const handleAddBank = async () => {
    try {
      const v = await addBankForm.validateFields();
      setAddingBank(true);
      const res = await fetch(`${apiBase}/banks/master`, {
        method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ bank_name: v.bank_name }),
      });
      if (!res.ok) throw new Error('Failed to add bank');
      const data = await res.json();
      setBankMasters(prev => [...prev, data]);
      (nestedTarget === 'edit' ? editForm : form).setFieldsValue({ bank_key: data.bank_key });
      message.success('Bank added to master!');
      addBankForm.resetFields();
      setShowAddBankModal(false);
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(err.message || 'Failed to add bank');
    } finally { setAddingBank(false); }
  };

  const handleAddCurrency = async () => {
    try {
      const v = await addCurrencyForm.validateFields();
      setAddingCurrency(true);
      const res = await fetch(`${apiBase}/banks/currencies`, {
        method: 'POST', headers: jsonHeaders(),
        body: JSON.stringify({ currency_name: v.currency_name, currency_code: v.currency_code, symbol: v.symbol || '' }),
      });
      if (!res.ok) throw new Error('Failed to add currency');
      const data = await res.json();
      setCurrencies(prev => [...prev, data]);
      (nestedTarget === 'edit' ? editForm : form).setFieldsValue({ currency_key: data.currency_key });
      message.success('Currency added!');
      addCurrencyForm.resetFields();
      setShowAddCurrencyModal(false);
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(err.message || 'Failed to add currency');
    } finally { setAddingCurrency(false); }
  };

  const openPreview = (module: string) => {
    const code = module.split('.').pop()?.replace('_slip', '').toUpperCase() || 'BCB';
    window.open(`${apiBase}/banks/slip/pdf?bank=${code}&empty_template=true`, '_blank');
  };

  const openDemoSlip = () => {
    window.open(`${apiBase}/banks/slip/demo`, '_blank');
  };

  const bankPopupRender = (target: 'add' | 'edit') => (menu: React.ReactNode) => (
    <>
      {menu}
      <Divider style={{ margin: '4px 0' }} />
      <Button type="text" icon={<PlusOutlined />} size="small" className="w-full text-left"
        onClick={() => { setNestedTarget(target); setShowAddBankModal(true); }}>
        Add new bank
      </Button>
    </>
  );

  const currencyPopupRender = (target: 'add' | 'edit') => (menu: React.ReactNode) => (
    <>
      {menu}
      <Divider style={{ margin: '4px 0' }} />
      <Button type="text" icon={<PlusOutlined />} size="small" className="w-full text-left"
        onClick={() => { setNestedTarget(target); setShowAddCurrencyModal(true); }}>
        Add new currency
      </Button>
    </>
  );

  // ── Table columns ──────────────────────────────────────────────────────────
  const columns: ColumnsType<CompanyBank> = [
    {
      title: 'Bank Name', dataIndex: 'bank_name', key: 'bank_name',
      render: (name: string, record) => (
        <div>
          <div className="font-medium text-sm text-slate-800">{name}</div>
          {record.branch && <div className="text-xs text-gray-400">{record.branch}</div>}
        </div>
      ),
    },
    {
      title: 'Account Number', dataIndex: 'account_number', key: 'account_number',
      render: (v?: string) => <span className="font-mono text-xs text-gray-600">{v || '—'}</span>,
    },
    {
      title: 'Currency', dataIndex: 'currency_code', key: 'currency_code', width: 90,
      render: (v?: string) => v ? <Tag color="blue">{v}</Tag> : <span className="text-gray-400">—</span>,
    },
    {
      title: 'Ledger Mapping', key: 'ledger_mapping', width: 200,
      render: (_, record) => {
        const { hasLedger } = getBankReadiness(record);
        if (hasLedger) {
          return <span className="text-sm text-slate-700">{record.ledger_name || 'Mapped'}</span>;
        }
        return (
          <Tooltip title={MISSING_CONFIG_TOOLTIP}>
            <Tag color="error" style={{ cursor: 'help' }}>Ledger Mapping Missing</Tag>
          </Tooltip>
        );
      },
    },
    {
      title: 'Slip Template', key: 'slip_template', width: 190,
      render: (_, record) => {
        const { hasTemplate } = getBankReadiness(record);
        if (hasTemplate) {
          return <span className="text-sm text-slate-700">{formatTemplateName(record.slip_template_name)}</span>;
        }
        return (
          <Tooltip title={MISSING_CONFIG_TOOLTIP}>
            <Tag color="error" style={{ cursor: 'help' }}>Slip Template Missing</Tag>
          </Tooltip>
        );
      },
    },
    {
      title: 'AP Payment Status', key: 'ap_status', width: 190, align: 'center',
      render: (_, record) => <ApStatusTag bank={record} />,
    },
    {
      title: 'Actions', key: 'actions', align: 'center', width: 170, fixed: 'right',
      render: (_, record) => (
        <Space size={2}>
          <Tooltip title="View Details">
            <Button type="text" size="small" icon={<InfoCircleOutlined />}
              onClick={() => { setViewBank(record); setShowViewDrawer(true); }} />
          </Tooltip>
          <Tooltip title="Edit Configuration">
            <Button type="text" size="small" icon={<EditOutlined />} onClick={() => handleOpenEdit(record)} />
          </Tooltip>
          <Tooltip title={record.status === 'active' ? 'Deactivate' : 'Activate'}>
            <Button type="text" size="small"
              icon={record.status === 'active'
                ? <StopOutlined className="text-orange-500" />
                : <CheckCircleOutlined className="text-green-500" />}
              onClick={() => handleToggleStatus(record)} />
          </Tooltip>
          <Popconfirm
            title="Delete Bank Account"
            description={
              <div>
                <div>Are you sure you want to delete</div>
                <div className="font-semibold">"{record.bank_name}"?</div>
                <div className="text-xs text-orange-600 mt-1">This action cannot be undone.</div>
              </div>
            }
            icon={<ExclamationCircleOutlined className="text-red-500" />}
            okText="Delete" okButtonProps={{ danger: true }} cancelText="Cancel"
            onConfirm={() => handleDelete(record)}
          >
            <Tooltip title="Delete Bank">
              <Button type="text" size="small" danger icon={<DeleteOutlined />}
                loading={deletingId === record.bank_id} />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  // ── Shared step content renderers ──────────────────────────────────────────

  const renderStep0 = (formInstance: any, target: 'add' | 'edit') => (
    <Form form={formInstance} layout="vertical" requiredMark="optional" size="small">
      <Row gutter={16}>
        <Col span={12}>
          <Form.Item label={<span>Bank <span style={{color: 'red'}}>*</span></span>} name="bank_key" rules={[{ required: true, message: 'Please select a bank' }]}>
            <Select placeholder="— Select Bank —" showSearch optionFilterProp="label"
              popupRender={bankPopupRender(target)}>
              {bankMasters.map(b => (
                <Option key={b.bank_key} value={b.bank_key} label={b.bank_name}>{b.bank_name}</Option>
              ))}
            </Select>
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item label={<span>Branch Name <span style={{color: 'red'}}>*</span></span>} name="bank_br_name" rules={[{ required: true, message: 'Branch name is required' }]}>
            <Input placeholder="e.g. Main Branch" />
          </Form.Item>
        </Col>
      </Row>
      <Row gutter={16}>
        <Col span={12}>
          <Form.Item label={<span>Account Number <span style={{color: 'red'}}>*</span></span>} name="account_no" rules={[{ required: true, message: 'Account number is required' }]}>
            <Input placeholder="0000000000" />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item label={<span>Beneficiary Name <span style={{color: 'red'}}>*</span></span>} name="account_holder_name" rules={[{ required: true, message: 'Beneficiary name is required' }]}>
            <Input placeholder="Name as on account" />
          </Form.Item>
        </Col>
      </Row>
      <Row gutter={16}>
        <Col span={10}>
          <Form.Item label="Currency" name="currency_key">
            <Select placeholder="— Currency —" showSearch optionFilterProp="label" allowClear
              popupRender={currencyPopupRender(target)}>
              {currencies.map(c => (
                <Option key={c.currency_key} value={c.currency_key}
                  label={`${c.currency_name} (${c.currency_code})`}>
                  <span className="font-medium">{c.currency_code}</span>
                  <Text type="secondary" className="ml-2 text-xs">
                    {c.currency_name}{c.symbol ? ` (${c.symbol})` : ''}
                  </Text>
                </Option>
              ))}
            </Select>
          </Form.Item>
        </Col>
        <Col span={14}>
          <Form.Item label="Bank Address" name="address">
            <Input placeholder="Street, City, State" />
          </Form.Item>
        </Col>
      </Row>
    </Form>
  );

  const renderStep1 = (formInstance: any) => (
    <Form form={formInstance} layout="vertical" requiredMark="optional" size="small">
      <p className="text-sm text-slate-500 mb-4">
        Enter the banking codes associated with this account. All fields are optional.
      </p>
      <Row gutter={16}>
        <Col span={12}>
          <Form.Item label={<span>IFSC Code <span className="text-xs text-slate-400">(Indian banks)</span></span>} name="ifsc">
            <Input placeholder="e.g. HDFC0001234" className="font-mono" />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item label={<span>SWIFT Code <span className="text-xs text-slate-400">(International)</span></span>} name="swift_code">
            <Input placeholder="e.g. HDFCINBB" className="font-mono" />
          </Form.Item>
        </Col>
      </Row>
      <Row gutter={16}>
        <Col span={12}>
          <Form.Item label={<span>IBAN Code <span className="text-xs text-slate-400">(Europe/Middle East)</span></span>} name="iban_code">
            <Input placeholder="e.g. GB29NWBK60161331926819" className="font-mono" />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item label={<span>AD Code <span className="text-xs text-slate-400">(Export/Import)</span></span>} name="ad_code">
            <Input placeholder="e.g. 0510021" className="font-mono" />
          </Form.Item>
        </Col>
      </Row>
      <Row gutter={16}>
        <Col span={12}>
          <Form.Item label={<span>BSR Code <span className="text-xs text-slate-400">(Tax deduction)</span></span>} name="bsr_code">
            <Input placeholder="e.g. 0510021" className="font-mono" />
          </Form.Item>
        </Col>
      </Row>
    </Form>
  );

  const renderStep2 = (
    formInstance: any,
    coaEnabled: boolean, setCoaEnabled: (v: boolean) => void,
    slipEnabled: boolean, setSlipEnabled: (v: boolean) => void,
    lMode: 'assign' | 'create', setLMode: (v: 'assign' | 'create') => void,
    checklist: { ledgerDone: boolean; slipDone: boolean; ready: boolean },
  ) => (
    <>
      {/* Payment Readiness Checklist — updates live as selections are made */}
      <Card size="small" className="mb-4" styles={{ body: { padding: '12px 16px', background: '#f8fafc' } }}>
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2.5">
          <SafetyCertificateOutlined />
          Payment Readiness Checklist
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <ChecklistRow label="Company Bank Account" done doneText="Complete" />
          <ChecklistRow label="Ledger Mapping" done={checklist.ledgerDone} doneText="Selected" pendingText="Not Selected" />
          <ChecklistRow label="Slip Template" done={checklist.slipDone} doneText="Selected" pendingText="Not Selected" />
          <ChecklistRow label="Ready For AP Payments" done={checklist.ready} doneText="YES" pendingText="NO" emphasize />
        </div>
      </Card>

      <Row gutter={16} align="stretch">
        {/* LEFT: Bank Ledger Mapping */}
        <Col xs={24} md={14}>
          <div className="border border-slate-200 rounded-lg overflow-hidden h-full flex flex-col">
            <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-2">
                <LinkOutlined className="text-blue-500" />
                <span className="font-semibold text-sm text-slate-700">Bank Ledger Mapping</span>
              </div>
              <Switch size="small" checked={coaEnabled} onChange={setCoaEnabled}
                checkedChildren="ON" unCheckedChildren="OFF" />
            </div>
            <div className="p-4 flex-1">
              <div className="text-xs text-slate-500 mb-3">
                Every payment bank must be linked to a Bank Account ledger under Chart of Accounts.
              </div>
              {coaEnabled ? (
                <div className="space-y-3">
                  {hasExistingLedgers && (
                    <Select size="small" value={lMode}
                      onChange={(v: 'assign' | 'create') => setLMode(v)} style={{ width: '100%' }}>
                      <Option value="assign">Assign Existing Ledger</Option>
                      <Option value="create">Create New Ledger Account</Option>
                    </Select>
                  )}
                  {coaLoading ? (
                    <div className="flex justify-center py-6"><Spin /></div>
                  ) : lMode === 'assign' && hasExistingLedgers ? (
                    <Form form={formInstance} component={false} layout="vertical" size="small">
                      <Form.Item name="ledger_account_id"
                        rules={[{ required: true, message: 'Please select a ledger account' }]}
                        label={<span>Select Existing Bank Ledger <span style={{color: 'red'}}>*</span></span>} style={{ marginBottom: 0 }}>
                        <Select placeholder="Select ledger account under 1120 Bank Accounts"
                          showSearch optionFilterProp="label">
                          {coaAccounts.map(acc => (
                            <Option key={acc.id} value={acc.id} label={`${acc.code} - ${acc.name}`}>
                              <span className="font-mono text-blue-600">{acc.code}</span>{' — '}<span>{acc.name}</span>
                            </Option>
                          ))}
                        </Select>
                      </Form.Item>
                    </Form>
                  ) : (
                    <div className="space-y-2.5">
                      {coaAccounts.length === 0 && (
                        <Alert type="warning" showIcon message="No bank ledger accounts found"
                          description="Create a new ledger under the 1120 - Bank Accounts group."
                          style={{ padding: '6px 12px', fontSize: '12px' }} />
                      )}
                      <div className="flex items-center gap-2 text-xs text-slate-600 bg-white border border-slate-200 rounded px-2.5 py-1.5">
                        <span className="text-slate-400">Parent Group:</span>
                        <Tag color="default" style={{ marginInlineEnd: 0 }}>1120 - Bank Accounts</Tag>
                        <Tag style={{ fontSize: 10 }}>Read-only</Tag>
                      </div>
                      <Form form={formInstance} layout="vertical" component={false} size="small">
                        <Row gutter={10}>
                          <Col span={9}>
                            <Form.Item label={<span>Ledger Code <span style={{color: 'red'}}>*</span></span>} name="new_ledger_code"
                              rules={[{ required: true, message: 'Required' }]} style={{ marginBottom: 8 }}>
                              <Input placeholder="e.g. 1120-08" className="font-mono" maxLength={10}
                                disabled
                                onFocus={() => {
                                  if (!formInstance.getFieldValue('new_ledger_code')) {
                                    autoGenerateLedgerCode(formInstance);
                                  }
                                }}
                                title="Auto-generated code - non-editable" />
                            </Form.Item>
                          </Col>
                          <Col span={15}>
                            <Form.Item label={<span>Ledger Name <span style={{color: 'red'}}>*</span></span>} name="new_ledger_name"
                              rules={[{ required: true, message: 'Required' }]} style={{ marginBottom: 8 }}>
                              <Input placeholder="e.g. HDFC (suffix 'Bank' auto-added on blur if needed)"
                                onBlur={(e) => {
                                  const name = e.target.value || '';
                                  if (name.trim() && !name.toLowerCase().includes('bank')) {
                                    formInstance.setFieldValue('new_ledger_name', `${name} Bank`);
                                  }
                                }} />
                            </Form.Item>
                          </Col>
                        </Row>
                        <Form.Item label="Description (Optional)" name="new_ledger_description" style={{ marginBottom: 0 }}>
                          <Input.TextArea rows={1} placeholder="Additional notes about this bank account" />
                        </Form.Item>
                      </Form>
                    </div>
                  )}
                  <div className="text-[10px] text-slate-500 pt-2 border-t border-slate-100">
                    All bank ledgers must belong to the <strong>1120 - Bank Accounts</strong> group.
                  </div>
                </div>
              ) : (
                <div className="text-xs text-slate-400 italic py-2">Ledger linking is disabled</div>
              )}
            </div>
          </div>
        </Col>

        {/* RIGHT: Slip Template Assignment */}
        <Col xs={24} md={10}>
          <div className="border border-slate-200 rounded-lg overflow-hidden h-full flex flex-col">
            <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-2">
                <FileTextOutlined className="text-blue-500" />
                <span className="font-semibold text-sm text-slate-700">Slip Template Assignment</span>
              </div>
              <Switch size="small" checked={slipEnabled} onChange={setSlipEnabled}
                checkedChildren="ON" unCheckedChildren="OFF" />
            </div>
            <div className="p-3 flex-1 overflow-auto">
              {slipEnabled ? (
                templates.length === 0
                  ? <div className="text-xs text-slate-400 italic py-2">No templates available</div>
                  : (
                    <Form form={formInstance} component={false}>
                      <Form.Item name="slip_template_ids" style={{ marginBottom: 0 }}>
                        <Checkbox.Group className="w-full">
                          <div className="space-y-1.5">
                            {templates.map(tpl => {
                              // templates[].bank_id stores company_bank_details_key (the unique
                              // company bank account id), NOT bank_master.bank_key — so match
                              // against banks[].bank_id only.
                              const assignedBank = banks.find(b => b.bank_id === tpl.bank_id);
                              return (
                                <div key={tpl.id}
                                  className="flex items-center justify-between bg-white border border-gray-200 rounded px-2.5 py-1.5 hover:border-blue-300 transition-colors">
                                  <Checkbox value={tpl.id}>
                                    <div className="flex flex-col leading-tight">
                                      <span className="text-xs font-medium">{formatTemplateName(tpl.template_uid || tpl.slip_module)}</span>
                                      {assignedBank ? (
                                        <span className="text-[10px] text-slate-400">Assigned to: {assignedBank.bank_name}</span>
                                      ) : (
                                        <Tag color="orange" style={{ fontSize: 10, padding: '0 4px', marginTop: 2, width: 'fit-content' }}>
                                          Unassigned
                                        </Tag>
                                      )}
                                    </div>
                                  </Checkbox>
                                  <Button type="text" size="small" icon={<EyeOutlined style={{ fontSize: 11 }} />}
                                    onClick={e => { e.stopPropagation(); openPreview(tpl.slip_module); }} />
                                </div>
                              );
                            })}
                          </div>
                        </Checkbox.Group>
                      </Form.Item>
                    </Form>
                  )
              ) : (
                <div className="text-xs text-slate-400 italic py-2">Slip assignment disabled</div>
              )}
            </div>
          </div>
        </Col>
      </Row>
    </>
  );

  // ── Configuration overview stats (drives Section 3 summary card) ───────────
  const totalBanks = banks.length;
  const readyCount = banks.filter(b => getBankReadiness(b).status === 'READY').length;
  const missingLedgerCount = banks.filter(b => !getBankReadiness(b).hasLedger).length;
  const missingTemplateCount = banks.filter(b => !getBankReadiness(b).hasTemplate).length;

  if (loading) {
    return (
      <div className="flex flex-col justify-center items-center h-screen gap-3">
        <Spin size="large" />
        <span className="text-sm text-gray-400">Loading banks...</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="border-b bg-slate-50 px-4 py-3 flex justify-between items-center gap-4">
        <div>
          <Title level={5} style={{ margin: 0 }}>
            <BankOutlined className="text-blue-600 mr-2" />
            Payment Bank Configuration
          </Title>
          <Text type="secondary" className="text-xs">
            Set up ledger mapping and slip templates so banks are ready for AP Supplier Payments.
          </Text>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={handleOpenAdd}>
          Add Bank Account
        </Button>
      </div>

      {/* Content */}
      {banks.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-10">
          <div className="text-center max-w-md">
            <BankOutlined style={{ fontSize: 56 }} className="text-slate-300 mb-4 block" />
            <div className="text-lg font-semibold text-slate-700 mb-2">No Company Bank Accounts Configured</div>
            <div className="text-sm text-slate-500 mb-6">
              {bankMasters.length > 0
                ? "No bank accounts were returned by the API, even though bank master data exists. If you've already added accounts, this usually means the /banks endpoint is filtering them out on the backend."
                : 'Create a company bank account and configure ledger mapping to enable supplier payments.'}
            </div>
            <Button type="primary" size="large" icon={<PlusOutlined />} onClick={handleOpenAdd}>
              Add First Bank Account
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col flex-1 overflow-hidden p-4 gap-4">
          {/* Payment Configuration Overview */}
          <Card size="small" title={<span className="font-semibold text-sm">Payment Configuration Overview</span>}>
            <Row gutter={16}>
              <Col xs={12} md={6}>
                <Statistic title="Total Banks" value={totalBanks} />
              </Col>
              <Col xs={12} md={6}>
                <Statistic title="Ready for Payments" value={readyCount} valueStyle={{ color: '#16a34a' }} />
              </Col>
              <Col xs={12} md={6}>
                <Statistic title="Missing Ledger Mapping" value={missingLedgerCount} valueStyle={{ color: '#dc2626' }} />
              </Col>
              <Col xs={12} md={6}>
                <Statistic title="Missing Slip Template" value={missingTemplateCount} valueStyle={{ color: '#d97706' }} />
              </Col>
            </Row>
          </Card>

          <div className="flex gap-4 flex-1 overflow-hidden">
            <div className="flex-1 overflow-hidden flex flex-col">
              <Table
                columns={columns}
                dataSource={banks}
                rowKey="bank_id"
                size="small"
                pagination={{ pageSize: 15, showSizeChanger: true, showTotal: (t) => `${t} banks` }}
                scroll={{ x: 1100, y: 'calc(100vh - 340px)' }}
                rowClassName={(r) => r.status !== 'active' ? 'opacity-50' : ''}
                locale={{ emptyText: <Empty description="No bank accounts added yet." /> }}
              />
            </div>

            {/* Configuration Status side panel */}
            <div className="w-72 flex flex-col bg-white rounded-lg border shadow-sm overflow-hidden flex-shrink-0">
              <div className="px-3 py-2 border-b bg-slate-50 flex items-center gap-2">
                <SafetyCertificateOutlined className="text-blue-500 text-xs" />
                <Text strong className="text-sm">Configuration Status</Text>
              </div>
              <div className="overflow-auto flex-1">
                <div className="divide-y">
                  {banks.map(bank => {
                    const { status, hasLedger, hasTemplate } = getBankReadiness(bank);
                    const isReady = status === 'READY';
                    return (
                      <div key={bank.bank_id} className="p-3">
                        <div className="text-sm font-semibold text-slate-800 mb-1.5">{bank.bank_name}</div>
                        <div className="space-y-1 text-xs">
                          <div className="flex items-center gap-1.5">
                            {hasLedger
                              ? <CheckCircleOutlined className="text-green-500" />
                              : <CloseCircleOutlined className="text-red-500" />}
                            <span className={hasLedger ? 'text-slate-600' : 'text-red-600'}>
                              {hasLedger ? 'Ledger Mapped' : 'Ledger Mapping Missing'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {hasTemplate
                              ? <CheckCircleOutlined className="text-green-500" />
                              : <CloseCircleOutlined className="text-red-500" />}
                            <span className={hasTemplate ? 'text-slate-600' : 'text-red-600'}>
                              {hasTemplate ? 'Slip Template Assigned' : 'Slip Template Missing'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 pt-0.5">
                            {isReady
                              ? <CheckCircleOutlined className="text-green-500" />
                              : <CloseCircleOutlined className="text-red-500" />}
                            <span className={isReady ? 'text-green-700 font-medium' : 'text-red-700 font-medium'}>
                              {isReady ? 'Ready For AP Payments' : 'Not Ready'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================== ADD MODAL ====================== */}
      <StepperModal
        open={showAddModal}
        title={
          <div className="flex items-center gap-2">
            <BankOutlined className="text-blue-600" />
            <span className="font-semibold">Add Company Bank Account</span>
          </div>
        }
        currentStep={addStep}
        onNext={makeHandleNext(addStep, form, setAddStep)}
        onBack={() => setAddStep(s => s - 1)}
        onCancel={() => { setShowAddModal(false); form.resetFields(); }}
        onFinish={handleAdd}
        submitting={submitting}
        finishLabel="+ Add Bank Account"
      >
        {addStep === 0 && renderStep0(form, 'add')}
        {addStep === 1 && renderStep1(form)}
        {addStep === 2 && renderStep2(
          form, enableCoa, setEnableCoa, enableSlip, setEnableSlip, ledgerMode, setLedgerMode, addChecklist,
        )}
      </StepperModal>

      {/* ====================== EDIT MODAL ====================== */}
      <StepperModal
        open={showEditModal}
        title={
          <div className="flex items-center gap-2">
            <EditOutlined className="text-blue-600" />
            <span className="font-semibold">
              Edit Bank Account{editingBank ? ` — ${editingBank.bank_name}` : ''}
            </span>
          </div>
        }
        currentStep={editStep}
        onNext={makeHandleNext(editStep, editForm, setEditStep)}
        onBack={() => setEditStep(s => s - 1)}
        onCancel={() => { setShowEditModal(false); setEditingBank(null); editForm.resetFields(); }}
        onFinish={handleEdit}
        submitting={editSubmitting}
        finishLabel="Save Changes"
      >
        {editStep === 0 && renderStep0(editForm, 'edit')}
        {editStep === 1 && renderStep1(editForm)}
        {editStep === 2 && renderStep2(
          editForm, editEnableCoa, setEditEnableCoa, editEnableSlip, setEditEnableSlip,
          editLedgerMode, setEditLedgerMode, editChecklist,
        )}
      </StepperModal>

      {/* ====================== VIEW DRAWER ====================== */}
      <Drawer
        title={
          <div className="flex items-center gap-2">
            <BankOutlined className="text-blue-600" />
            <span>{viewBank?.bank_name}</span>
            {viewBank && (
              <Badge status={viewBank.status === 'active' ? 'success' : 'default'}
                text={<span className="text-xs capitalize">{viewBank.status}</span>} />
            )}
          </div>
        }
        open={showViewDrawer}
        onClose={() => setShowViewDrawer(false)}
        width={420}
        extra={
          <Button type="primary" size="small" icon={<EditOutlined />}
            onClick={() => { setShowViewDrawer(false); if (viewBank) handleOpenEdit(viewBank); }}>
            Edit
          </Button>
        }
      >
        {viewBank && (() => {
          const { status, hasLedger, hasTemplate } = getBankReadiness(viewBank);
          const isReady = status === 'READY';
          return (
            <div className="space-y-4">
              <Descriptions column={1} size="small" bordered
                labelStyle={{ width: 140, fontWeight: 500, color: '#64748b', fontSize: 12 }}
                contentStyle={{ fontSize: 13 }}>
                <Descriptions.Item label="Bank Name">{viewBank.bank_name}</Descriptions.Item>
                <Descriptions.Item label="Branch">{viewBank.branch || '—'}</Descriptions.Item>
                <Descriptions.Item label="Account Number">
                  <span className="font-mono">{viewBank.account_number || '—'}</span>
                </Descriptions.Item>
                <Descriptions.Item label="Account Holder">{viewBank.account_holder || '—'}</Descriptions.Item>
                <Descriptions.Item label="Address">{viewBank.address || '—'}</Descriptions.Item>
                <Descriptions.Item label="Currency">
                  {viewBank.currency_code ? <Tag color="blue">{viewBank.currency_code}</Tag> : '—'}
                </Descriptions.Item>
              </Descriptions>

              <div>
                <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">
                  Payment Configuration
                </div>
                <Descriptions column={1} size="small" bordered
                  labelStyle={{ width: 140, fontWeight: 500, color: '#64748b', fontSize: 12 }}
                  contentStyle={{ fontSize: 13 }}>
                  <Descriptions.Item label="Ledger Mapping">
                    {hasLedger
                      ? (viewBank.ledger_name || 'Mapped')
                      : <Tag color="error">Not Mapped</Tag>}
                  </Descriptions.Item>
                  <Descriptions.Item label="Slip Template">
                    {hasTemplate
                      ? formatTemplateName(viewBank.slip_template_name)
                      : <Tag color="error">Not Assigned</Tag>}
                  </Descriptions.Item>
                  <Descriptions.Item label="Payment Ready">
                    {isReady ? <Tag color="success">YES</Tag> : <Tag color="error">NO</Tag>}
                  </Descriptions.Item>
                </Descriptions>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Bank Codes</div>
                <Descriptions column={2} size="small" bordered
                  labelStyle={{ fontWeight: 500, color: '#64748b', fontSize: 11 }}
                  contentStyle={{ fontFamily: 'monospace', fontSize: 12 }}>
                  <Descriptions.Item label="IFSC">{viewBank.ifsc || '—'}</Descriptions.Item>
                  <Descriptions.Item label="SWIFT">{viewBank.swift_code || '—'}</Descriptions.Item>
                  <Descriptions.Item label="IBAN">{viewBank.iban_code || '—'}</Descriptions.Item>
                  <Descriptions.Item label="AD Code">{viewBank.ad_code || '—'}</Descriptions.Item>
                  <Descriptions.Item label="BSR">{viewBank.bsr_code || '—'}</Descriptions.Item>
                </Descriptions>
              </div>

              {(() => {
                // templates[].bank_id stores company_bank_details_key, matching
                // viewBank.bank_id — bank_key must NOT be used here.
                const assigned = templates.filter(t => t.bank_id === viewBank.bank_id);
                return assigned.length > 0 ? (
                  <div>
                    <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">
                      Assigned Slip Templates
                    </div>
                    <div className="space-y-1.5">
                      {assigned.map(t => (
                        <div key={t.id}
                          className="flex items-center justify-between bg-slate-50 border rounded px-3 py-1.5">
                          <div>
                            <span className="text-sm font-medium">{formatTemplateName(t.template_uid)}</span>
                            <Tag color="geekblue" className="ml-2" style={{ fontSize: 10 }}>
                              {t.template_uid}
                            </Tag>
                          </div>
                          <Button type="text" size="small" icon={<EyeOutlined />}
                            onClick={() => openPreview(t.slip_module)} />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null;
              })()}

              <div className="flex gap-2 pt-2 border-t">
                <Button block
                  icon={viewBank.status === 'active' ? <StopOutlined /> : <CheckCircleOutlined />}
                  danger={viewBank.status === 'active'}
                  onClick={() => { handleToggleStatus(viewBank); setShowViewDrawer(false); }}>
                  {viewBank.status === 'active' ? 'Deactivate' : 'Activate'}
                </Button>
                <Popconfirm title="Delete this bank account?" okText="Delete"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => { handleDelete(viewBank); setShowViewDrawer(false); }}>
                  <Button block danger icon={<DeleteOutlined />}>Delete</Button>
                </Popconfirm>
              </div>
            </div>
          );
        })()}
      </Drawer>

      {/* ====================== Add Bank Master ====================== */}
      <Modal title="Add Bank to Master" open={showAddBankModal}
        onCancel={() => { setShowAddBankModal(false); addBankForm.resetFields(); }}
        width={400} destroyOnHidden
        footer={[
          <Button key="cancel" onClick={() => { setShowAddBankModal(false); addBankForm.resetFields(); }}>
            Cancel
          </Button>,
          <Button key="add" type="primary" icon={<PlusOutlined />} loading={addingBank} onClick={handleAddBank}>
            Add Bank
          </Button>,
        ]}>
        <Form form={addBankForm} layout="vertical" className="pt-2">
          <Form.Item label="Bank Name" name="bank_name"
            rules={[{ required: true, message: 'Bank name is required' }]}>
            <Input placeholder="Enter bank name" autoFocus />
          </Form.Item>
        </Form>
      </Modal>

      {/* ====================== Add Currency ====================== */}
      <Modal title="Add Currency to Master" open={showAddCurrencyModal}
        onCancel={() => { setShowAddCurrencyModal(false); addCurrencyForm.resetFields(); }}
        width={400} destroyOnHidden
        footer={[
          <Button key="cancel" onClick={() => { setShowAddCurrencyModal(false); addCurrencyForm.resetFields(); }}>
            Cancel
          </Button>,
          <Button key="add" type="primary" icon={<PlusOutlined />} loading={addingCurrency}
            onClick={handleAddCurrency}>
            Add Currency
          </Button>,
        ]}>
        <Form form={addCurrencyForm} layout="vertical" className="pt-2">
          <Form.Item label="Currency Name" name="currency_name"
            rules={[{ required: true, message: 'Required' }]}>
            <Input placeholder="e.g. US Dollar" autoFocus />
          </Form.Item>
          <Form.Item label="Currency Code" name="currency_code"
            rules={[{ required: true, message: 'Required' }]}
            normalize={v => v ? v.toUpperCase() : v}>
            <Input placeholder="e.g. USD" maxLength={10} className="font-mono" />
          </Form.Item>
          <Form.Item label="Symbol" name="symbol">
            <Input placeholder="e.g. $" maxLength={10} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default CompanyBanksSettings;