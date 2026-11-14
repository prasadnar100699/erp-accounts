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
  ThunderboltOutlined,
  MinusCircleOutlined,
  AppstoreOutlined,
  LockOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { getApiBaseUrl } from '@/lib/apiConfig';
import { getCompanyKey as getStoredCompanyKey } from '@/lib/company';

const { Title, Text } = Typography;
const { Option } = Select;

interface CompanyBank {
  bank_id: number;
  bank_key: number;

  bank_name: string;
  account_number: string;
  currency_code: string;

  branch?: string;
  account_holder?: string;
  address?: string;
  email?: string;
  contact?: string;
  ifsc?: string;
  swift_code?: string;
  iban_code?: string;
  currency_key?: number;
  status?: 'active' | 'inactive' | string;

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
  bank_id?: number | null; // legacy one-to-one column; ignored for assignment
  bank_ids?: number[];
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

const tok = () => localStorage.getItem('token') || '';
const authHeader = () => ({ Authorization: `Bearer ${tok()}` });
const jsonHeaders = () => ({ ...authHeader(), 'Content-Type': 'application/json' });

// Every row in `inventory.bank_details` requires module_key/module_name/company_key.
// This screen always manages banks used for AP supplier payments, so the module
// identity is fixed here; company_key comes from the signed-in user's company context.
const BANK_DETAILS_MODULE_KEY = 1;
const BANK_DETAILS_MODULE_NAME = 'ACCOUNTS_PAYABLE';
const getCompanyKey = (): number => {
  const storedCompanyKey = getStoredCompanyKey();
  if (storedCompanyKey != null && Number.isFinite(Number(storedCompanyKey))) {
    return Number(storedCompanyKey);
  }
  const raw = localStorage.getItem('company_key') || localStorage.getItem('companyKey');
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
};

// ─── AP Payment readiness helpers ─────────────────────────────────────────────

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

const formatSlipName = (tpl: Pick<BankSlipTemplate, 'slip_module' | 'template_uid'>): string => {
  const raw = tpl.slip_module || tpl.template_uid || '';
  const base = raw.split(/[./]/).pop() || raw;
  const cleaned = base.replace(/[-_]?slip$/i, '').replace(/_/g, '-');
  if (/^template[-_]?\d+$/i.test(cleaned)) {
    return cleaned.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }
  return `${cleaned.toUpperCase()} Transfer Slip`;
};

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

const STEPS = [
  { title: 'Account Info', description: 'Bank & account details' },
  { title: 'Bank Codes', description: 'IFSC, SWIFT & more' },
  { title: 'Payment Configuration', description: 'Ledger mapping & AP readiness' },
];

const STEP_REQUIRED: Record<number, string[]> = {
  0: ['bank_key', 'bank_br_name', 'account_no', 'account_holder_name', 'currency_key'],
  1: [],
  2: [],
};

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
  const [coaGroups, setCoaGroups] = useState<CoaAccount[]>([]);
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

  // ── One-click ledger creation
  const [creatingLedgerFor, setCreatingLedgerFor] = useState<number | null>(null);

  // ── Manage Slip Templates modal
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [templateBankSelection, setTemplateBankSelection] = useState<Record<number, number | undefined>>({});
  const [assigningTemplateId, setAssigningTemplateId] = useState<number | null>(null);
  const [unassigningTemplateId, setUnassigningTemplateId] = useState<number | null>(null);

  // ── Nested modals
  const [showAddBankModal, setShowAddBankModal] = useState(false);
  const [showAddCurrencyModal, setShowAddCurrencyModal] = useState(false);
  const [addingBank, setAddingBank] = useState(false);
  const [addingCurrency, setAddingCurrency] = useState(false);
  const [addBankForm] = Form.useForm();
  const [addCurrencyForm] = Form.useForm();
  const [nestedTarget, setNestedTarget] = useState<'add' | 'edit'>('add');

  // ── Live watches
  const addLedgerAccountId = Form.useWatch('ledger_account_id', form);
  const addNewLedgerName = Form.useWatch('new_ledger_name', form);
  const addSlipTemplateIds = Form.useWatch('slip_template_ids', form);

  const editLedgerAccountId = Form.useWatch('ledger_account_id', editForm);
  const editNewLedgerName = Form.useWatch('new_ledger_name', editForm);
  const editSlipTemplateIds = Form.useWatch('slip_template_ids', editForm);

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
      const res = await fetch(`${apiBase}/banks?company_key=${getCompanyKey()}`, {
        headers: authHeader(),
      });

      if (res.ok) {
        const data = await res.json();
        const banksWithLedgerData = Array.isArray(data) ? data : [];

        // Use the canonical bank + ledger response for the table.
        setBanksWithLedger(banksWithLedgerData);
        setBanks(banksWithLedgerData);

        return banksWithLedgerData;
      }
    } catch (err) {
      console.error('Failed to load banks with ledger:', err);
    }

    setBanksWithLedger([]);
    setBanks([]);
    return [];
  };

  const fetchBankSlipTemplates = async () => {
    // Canonical route — see BankSlipController in bank-slip.module
    // (@Controller() @Get('bank-slip-templates')).
    // Do NOT call `${apiBase}/bank-slip/bank-slip-templates` — swallowed by
    // the unrelated `@Controller('bank-slip') @Get(':paymentId')` route in
    // the bank module.
    const res = await fetch(`${apiBase}/bank-slip-templates`, { headers: authHeader() });
    if (res.ok) {
      return res.json();
    }
    throw new Error('Failed to load bank slip templates');
  };

  // ── Refetch just the templates list (used after assign/unassign) ─────
  const refreshTemplates = async () => {
    try {
      const data = await fetchBankSlipTemplates();
      setTemplates(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to refresh templates:', err);
    }
  };

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [bR, tD, mR, cR] = await Promise.all([
          fetch(`${apiBase}/banks?company_key=${getCompanyKey()}`, { headers: authHeader() }),
          fetchBankSlipTemplates(),
          fetch(`${apiBase}/banks/master`, { headers: authHeader() }),
          fetch(`${apiBase}/banks/currencies`, { headers: authHeader() }),
        ]);

        if (!bR.ok || !mR.ok || !cR.ok) {
          throw new Error('Failed to load data');
        }

        const [bD, mD, cD] = await Promise.all([
          bR.json(),
          mR.json(),
          cR.json(),
        ]);

        const bankData = Array.isArray(bD) ? bD : [];

        setBanks(bankData);
        setBanksWithLedger(bankData);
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
      const [res, groupsRes] = await Promise.all([
        fetch(`${apiBase}/banks/bank-accounts`, { headers: authHeader() }),
        fetch(`${apiBase}/accounting/coa/tree`, { headers: authHeader() }),
      ]);
      if (groupsRes.ok) {
        const tree = await groupsRes.json();
        const groups: CoaAccount[] = [];
        const collectGroups = (nodes: any[]) => {
          nodes.forEach(node => {
            if (node.is_group) {
              groups.push({ id: Number(node.id), code: node.code, name: node.name });
            }
            if (Array.isArray(node.children)) collectGroups(node.children);
          });
        };
        collectGroups(Array.isArray(tree) ? tree : []);
        setCoaGroups(groups);
      }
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

  // ── One-click ledger auto-create ──────────────────────────────────────
  const handleAutoCreateLedger = async (bank: CompanyBank) => {
    setCreatingLedgerFor(bank.bank_id);
    try {
      const res = await fetch(`${apiBase}/banks/company/${bank.bank_id}/ledger/auto-create`, {
        method: 'POST',
        headers: authHeader(),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || err.detail || 'Failed to create ledger');
      }
      const data = await res.json();
      message.success(data.message || `Ledger created for ${bank.bank_name}`);
      await refreshBanks();
    } catch (err: any) {
      message.error(err.message || 'Failed to create ledger');
    } finally {
      setCreatingLedgerFor(null);
    }
  };

  // ── Assign / unassign templates from the "Manage Templates" modal ────
  const handleAssignTemplate = async (templateId: number) => {
    const bankId = templateBankSelection[templateId];
    if (!bankId) {
      message.warning('Select a bank first');
      return;
    }
    setAssigningTemplateId(templateId);
    try {
      const res = await fetch(`${apiBase}/bank-slip-templates/${templateId}/assign-bank`, {
        method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ bank_id: bankId }),
      });
      if (!res.ok) throw new Error('Failed to assign template');
      message.success('Template assigned');
      await Promise.all([refreshTemplates(), refreshBanks()]);
    } catch (err: any) {
      message.error(err.message || 'Failed to assign template');
    } finally {
      setAssigningTemplateId(null);
    }
  };

  const handleUnassignTemplate = async (templateId: number, bankId: number) => {
    setUnassigningTemplateId(templateId);
    try {
      const res = await fetch(`${apiBase}/bank-slip-templates/${templateId}/assign-bank/${bankId}`, {
        method: 'DELETE',
        headers: jsonHeaders(),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || err.detail || 'Failed to unassign template');
      }
      message.success('Template unassigned');
      await Promise.all([refreshTemplates(), refreshBanks()]);
    } catch (err: any) {
      message.error(err.message || 'Failed to unassign template');
    } finally {
      setUnassigningTemplateId(null);
    }
  };

  const getAssignedBanks = (tpl: BankSlipTemplate) =>
    (tpl.bank_ids ?? [])
      .map(id => banks.find(b => Number(b.bank_id) === Number(id)))
      .filter((bank): bank is CompanyBank => Boolean(bank));

  // ── Step navigation ─────────────────────────────────────────────────────────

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
        return;
      }
    }
    setStep(s => s + 1);
  };

  // ── Shared: build the create/update payload exactly matching
  // CreateCompanyBankDto / UpdateCompanyBankDto field names on the backend.
  const buildBankPayload = (
    v: any,
    opts: {
      isEdit: boolean;
      enableCoa: boolean;
      ledgerMode: 'assign' | 'create';
      enableSlip: boolean;
    },
  ) => {
    const currencyMeta = currencies.find(c => Number(c.currency_key) === Number(v.currency_key));
    // bank_currency is a NOT NULL string column; the code is stored directly
    // (list endpoints resolve numeric currency_key strings back to a code).
    const bank_currency =
      currencyMeta?.currency_code ??
      (opts.isEdit && v.currency_key != null ? String(v.currency_key) : '');
    if (!bank_currency) {
      throw new Error('Please select a valid currency from the currency master list');
    }

    const payload: any = {
      module_key: BANK_DETAILS_MODULE_KEY,
      module_name: BANK_DETAILS_MODULE_NAME,
      company_key: getCompanyKey(),

      bank_branch_name: v.bank_br_name,
      bank_address: v.address || null,
      email: v.email || null,
      contact: v.contact || null,
      account_holder_name: v.account_holder_name,
      account_number: v.account_no,
      ifsc_code: v.ifsc || null,
      swift_code: v.swift_code || null,
      iban_code: v.iban_code || null,
      bank_currency,
      is_primary: !!v.is_primary,
      active_status: true,
    };

    // Only send bank_key when creating — the backend ignores it on update
    // anyway, but keeping it out of the edit payload makes the "bank can't
    // be changed after creation" rule explicit end-to-end.
    if (!opts.isEdit) {
      payload.bank_key = v.bank_key;
    }

    if (opts.enableCoa) {
      if (opts.ledgerMode === 'assign' && v.ledger_account_id) {
        payload.ledger_account_id = v.ledger_account_id;
      } else if (opts.ledgerMode === 'create' && v.new_ledger_name) {
        payload.new_ledger = {
          code: v.new_ledger_code || null,
          name: v.new_ledger_name,
          description: v.new_ledger_description || null,
          parent_id: v.parent_ledger_id,
        };
      }
    }

    if (opts.enableSlip) {
      // Always send the full desired set (even empty) so edits can clear
      // an assignment, not just add to it.
      payload.slip_template_ids = Array.isArray(v.slip_template_ids) ? v.slip_template_ids : [];
    }

    return payload;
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

    if (!v.bank_key || !v.bank_br_name || !v.account_no || !v.account_holder_name || !v.currency_key) {
      message.error('Please complete Step 1 (Account Info) — bank, branch, account, holder, and currency are all required.');
      setAddStep(0);
      return;
    }

    if (enableCoa && ledgerMode === 'create') {
      try {
        await form.validateFields(['new_ledger_name', 'new_ledger_code']);
      } catch {
        return;
      }
    }

    setSubmitting(true);

    try {
      const bankPayload = buildBankPayload(v, {
        isEdit: false,
        enableCoa,
        ledgerMode,
        enableSlip,
      });

      const bankRes = await fetch(`${apiBase}/banks/company`, {
        method: 'POST',
        headers: jsonHeaders(),
        body: JSON.stringify(bankPayload),
      });

      if (!bankRes.ok) {
        const errData = await bankRes.json().catch(() => ({}));
        throw new Error(errData.detail || errData.message || 'Failed to create bank account');
      }

      const createdBank = await bankRes.json();
      const bankId = createdBank.bank_details_key || createdBank.bank_key || createdBank.bank_id;

      if (!bankId) {
        throw new Error('Failed to get bank ID from response');
      }

      message.success('Bank account created successfully with ledger mapping and slip templates!');
      await Promise.all([refreshBanks(), refreshTemplates()]);
      setShowAddModal(false);
      form.resetFields();

    } catch (err: any) {
      message.error(err.message || 'Failed to create bank account');
    } finally {
      setSubmitting(false);
    }
  };

  // ── EDIT ───────────────────────────────────────────────────────────────────

  const handleOpenEdit = async (bank: CompanyBank) => {
    setEditingBank(bank);
    setEditStep(0);
    setEditEnableCoa(true);
    setEditEnableSlip(true);
    editForm.resetFields();

    const resolvedBankKey =
      bank.bank_key != null ? Number(bank.bank_key) : Number((bank as any).bank_id);

    const rawCurrency = String(
      bank.currency_code || (bank as any).bank_currency || '',
    ).trim();
    let currencyMaster = currencies;
    const hasNumericCurrency = /^\d+$/.test(rawCurrency);
    const numericCurrencyKey = hasNumericCurrency ? Number(rawCurrency) : NaN;
    if (
      currencyMaster.length === 0 ||
      (hasNumericCurrency && !currencyMaster.some(c => Number(c.currency_key) === numericCurrencyKey))
    ) {
      try {
        const currencyResponse = await fetch(`${apiBase}/banks/currencies`, { headers: authHeader() });
        if (currencyResponse.ok) {
          const currencyData = await currencyResponse.json();
          currencyMaster = Array.isArray(currencyData)
            ? currencyData.map(c => ({ ...c, currency_key: Number(c.currency_key) }))
            : currencyMaster;
          setCurrencies(currencyMaster);
        }
      } catch (err) {
        console.error('Failed to refresh currencies for bank edit:', err);
      }
    }

    const resolvedCurrencyKey =
      bank.currency_key != null && !Number.isNaN(Number(bank.currency_key))
        ? Number(bank.currency_key)
        : /^\d+$/.test(rawCurrency)
          ? Number(rawCurrency)
          : currencyMaster.find(
              c => c.currency_code?.toUpperCase() === rawCurrency.toUpperCase(),
            )?.currency_key;

    editForm.setFieldsValue({
      bank_key: resolvedBankKey,
      bank_br_name: bank.branch,
      account_no: bank.account_number,
      account_holder_name: bank.account_holder,
      address: bank.address ?? (bank as any).bank_address,
      email: bank.email || '',
      contact: bank.contact || '',
      ifsc: bank.ifsc,
      swift_code: bank.swift_code,
      iban_code: bank.iban_code,
      currency_key: resolvedCurrencyKey,
      ledger_account_id: bank.ledger_account_id,
      slip_template_ids: templates
        .filter(
          (t) =>
            (t.bank_ids ?? []).some(id => Number(id) === Number(bank.bank_id)),
        )
        .map((t) => t.id),
    });

    loadCoaAccounts();
    setShowEditModal(true);
  };

  const handleEdit = async () => {
    if (!editingBank) return;
    const v = editForm.getFieldsValue(true);

    if (!v.bank_br_name || !v.account_no || !v.account_holder_name || !v.currency_key) {
      message.error('Required fields are missing. Please go back to Step 1 and complete them.');
      setEditStep(0);
      return;
    }

    if (editEnableCoa && editLedgerMode === 'create') {
      try { await editForm.validateFields(['new_ledger_name', 'new_ledger_code']); } catch { return; }
    }

    setEditSubmitting(true);
    try {
      // bank_key is intentionally excluded here — the "Bank" field is locked
      // (disabled) once an account exists, and the backend ignores it anyway.
      const payload = buildBankPayload(v, {
        isEdit: true,
        enableCoa: editEnableCoa,
        ledgerMode: editLedgerMode,
        enableSlip: editEnableSlip,
      });

      const res = await fetch(`${apiBase}/banks/company/${editingBank.bank_id}`, {
        method: 'PUT', headers: jsonHeaders(), body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || err.detail || 'Failed to update bank');
      }
      message.success('Bank updated successfully!');
      await Promise.all([refreshBanks(), refreshTemplates()]);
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
      await Promise.all([refreshBanks(), refreshTemplates()]);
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
      form.setFieldsValue({ bank_key: data.bank_key });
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

  const openPreview = (templateUidOrModule: string) => {
    const key = (templateUidOrModule || '').trim();
    // Prefer template_uid so factory legacy map works: template_0001 → BCB
    const url =
      `${apiBase}/bank-slip/slip/pdf` +
      `?template_uid=${encodeURIComponent(key)}` +
      `&empty_template=true`;
    window.open(url, '_blank');
  };

  const bankPopupRender = (menu: React.ReactNode) => (
    <>
      {menu}
      <Divider style={{ margin: '4px 0' }} />
      <Button type="text" icon={<PlusOutlined />} size="small" className="w-full text-left"
        onClick={() => { setNestedTarget('add'); setShowAddBankModal(true); }}>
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
      title: 'Contact',
      dataIndex: 'contact',
      key: 'contact',
      width: 130,
      ellipsis: true,
      render: (v?: string) => v || '—',
    },
    {
      title: 'Currency',
      key: 'currency',
      width: 90,
      render: (_: unknown, r: CompanyBank) => {
        const code =
          r.currency_code ||
          (r as any).bank_currency ||
          currencies.find((c) => c.currency_key === r.currency_key)?.currency_code ||
          '';
        // Never show a numeric key
        if (!code || /^\d+$/.test(String(code).trim())) {
          return <span className="text-gray-400">—</span>;
        }
        return <Tag color="blue">{code}</Tag>;
      },
    },
    {
      title: 'Ledger Mapping', key: 'ledger_mapping', width: 220,
      render: (_, record) => {
        const { hasLedger } = getBankReadiness(record);
        if (hasLedger) {
          return <span className="text-sm text-slate-700">{record.ledger_name || 'Mapped'}</span>;
        }
        return (
          <Space size={6}>
            <Tooltip title={MISSING_CONFIG_TOOLTIP}>
              <Tag color="error" style={{ cursor: 'help' }}>Ledger Missing</Tag>
            </Tooltip>
            <Tooltip title="Create a new ledger under 1120 - Bank Accounts and map it to this bank in one click">
            </Tooltip>
          </Space>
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

  const renderStep0 = (formInstance: any, target: 'add' | 'edit') => {
    const isEdit = target === 'edit';
    const editCurrencyKey = isEdit ? Number(formInstance.getFieldValue('currency_key')) : NaN;
    const editCurrency = currencies.find(c => Number(c.currency_key) === editCurrencyKey);
    const rawEditCurrency = String(
      editingBank?.currency_code || (editingBank as any)?.bank_currency || '',
    ).trim();
    const editCurrencyCode = editCurrency?.currency_code || (
      rawEditCurrency && !/^\d+$/.test(rawEditCurrency)
        ? rawEditCurrency
        : undefined
    );
    return (
      <Form form={formInstance} layout="vertical" requiredMark="optional" size="small">
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item
              label={
                <span>
                  Bank <span style={{ color: 'red' }}>*</span>
                  {isEdit && (
                    <Tooltip title="The bank can't be changed once an account has been created. Delete this account and create a new one to switch banks.">
                      <LockOutlined className="ml-1.5 text-slate-400" style={{ fontSize: 11 }} />
                    </Tooltip>
                  )}
                </span>
              }
              name="bank_key"
              rules={[{ required: true, message: 'Please select a bank' }]}
            >
              <Select
                placeholder="— Select Bank —"
                showSearch
                optionFilterProp="label"
                disabled={isEdit}
                popupRender={isEdit ? undefined : bankPopupRender}
              >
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
          <Col xs={24} md={12}>
            <Form.Item
              label="Email"
              name="email"
              rules={[{ type: 'email', message: 'Enter a valid email' }]}
            >
              <Input placeholder="e.g. accounts@bank.com" />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item label="Contact" name="contact">
              <Input placeholder="e.g. +257 79 00 00 00" />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={10}>
            <Form.Item
              label={<span>Currency <span style={{ color: 'red' }}>*</span></span>}
              name="currency_key"
              rules={[{ required: true, message: 'Currency is required' }]}
            >
              <Select
                placeholder="— Currency —"
                showSearch
                optionFilterProp="label"
                allowClear
                labelRender={({ value }) =>
                  currencies.find(c => Number(c.currency_key) === Number(value))?.currency_code ||
                  editCurrencyCode ||
                  '— Currency —'
                }
                popupRender={currencyPopupRender(target)}>
                {isEdit && Number.isFinite(editCurrencyKey) && !editCurrency && editCurrencyCode && (
                  <Option
                    key={`current-${editCurrencyKey}`}
                    value={editCurrencyKey}
                    label={`${editCurrencyCode} (current)`}
                  >
                    <span className="font-medium">{editCurrencyCode}</span>
                    <Text type="secondary" className="ml-2 text-xs">Current currency</Text>
                  </Option>
                )}
                {currencies.map(c => (
                  <Option key={c.currency_key} value={Number(c.currency_key)}
                    label={`${c.currency_code} ${c.currency_name}`}>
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
  };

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
                If a ledger already exists for this bank, just assign it — otherwise create a new one below.
              </div>
              {coaEnabled ? (
                <div className="space-y-3">
                  <Select size="small" value={lMode}
                    onChange={(v: 'assign' | 'create') => setLMode(v)} style={{ width: '100%' }}>
                    <Option value="assign" disabled={!hasExistingLedgers}>
                      Assign Existing Ledger{!hasExistingLedgers ? ' (none available)' : ''}
                    </Option>
                    <Option value="create">Create New Ledger Account</Option>
                  </Select>
                  {coaLoading ? (
                    <div className="flex justify-center py-6"><Spin /></div>
                  ) : lMode === 'assign' ? (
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
                      <Form form={formInstance} layout="vertical" component={false} size="small">
                        <Row gutter={10}>
                          <Col span={8}>
                            <Form.Item
                              label={<span>Parent Group <span style={{ color: 'red' }}>*</span></span>}
                              name="parent_ledger_id"
                              rules={[{ required: true, message: 'Parent group is required' }]}
                              style={{ marginBottom: 8 }}
                            >
                              <Select placeholder="Select group" showSearch optionFilterProp="label">
                                {coaGroups.map(group => (
                                  <Option key={group.id} value={group.id} label={`${group.code} - ${group.name}`}>
                                    <span className="font-mono text-blue-600">{group.code}</span>{' — '}{group.name}
                                  </Option>
                                ))}
                              </Select>
                            </Form.Item>
                          </Col>
                          <Col span={7}>
                            <Form.Item
                              label={<span>Ledger Code <span style={{ color: 'red' }}>*</span></span>}
                              name="new_ledger_code"
                              rules={[
                                { required: true, message: 'Ledger code is required' },
                                {
                                  pattern: /^[A-Za-z0-9._-]+$/,
                                  message: 'Use letters, numbers, dot, underscore or hyphen',
                                },
                              ]}
                              style={{ marginBottom: 8 }}
                            >
                              <Input placeholder="e.g. 1120-08" className="font-mono" maxLength={20} />
                            </Form.Item>
                          </Col>
                          <Col span={9}>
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
                              const assignedBanks = getAssignedBanks(tpl);
                              return (
                                <div key={tpl.id}
                                  className="flex items-center justify-between bg-white border border-gray-200 rounded px-2.5 py-1.5 hover:border-blue-300 transition-colors">
                                  <Checkbox value={tpl.id}>
                                    <div className="flex flex-col leading-tight">
                                      <span className="text-xs font-medium">{formatSlipName(tpl)}</span>
                                      {assignedBanks.length > 0 ? (
                                        <span className="text-[10px] text-slate-400">
                                          Assigned to: {assignedBanks.map(bank => bank.bank_name).join(', ')}
                                        </span>
                                      ) : (
                                        <Tag color="orange" style={{ fontSize: 10, padding: '0 4px', marginTop: 2, width: 'fit-content' }}>
                                          Unassigned
                                        </Tag>
                                      )}
                                    </div>
                                  </Checkbox>
                                  <Button type="text" size="small" icon={<EyeOutlined style={{ fontSize: 11 }} />}
                                    onClick={e => { e.stopPropagation(); openPreview(tpl.template_uid || tpl.slip_module); }} />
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

  // ── Configuration overview stats ────────────────────────────────────────────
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
        <Space>
          <Button icon={<AppstoreOutlined />} onClick={() => setShowTemplatesModal(true)}>
            Manage Slip Templates
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={handleOpenAdd}>
            Add Bank Account
          </Button>
        </Space>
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
                rowKey={(r) => String((r as any).bank_details_key ?? r.bank_id)}
                size="small"
                pagination={{ pageSize: 15, showSizeChanger: true, showTotal: (t) => `${t} banks` }}
                scroll={{ x: 1280, y: 'calc(100vh - 340px)' }}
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
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="flex items-center gap-1.5">
                              {hasLedger
                                ? <CheckCircleOutlined className="text-green-500" />
                                : <CloseCircleOutlined className="text-red-500" />}
                              <span className={hasLedger ? 'text-slate-600' : 'text-red-600'}>
                                {hasLedger ? 'Ledger Mapped' : 'Ledger Missing'}
                              </span>
                            </span>
                            {!hasLedger && (
                              <Button
                                size="small"
                                type="link"
                                style={{ padding: 0, height: 'auto', fontSize: 11 }}
                                icon={<ThunderboltOutlined />}
                                loading={creatingLedgerFor === bank.bank_id}
                                onClick={() => handleAutoCreateLedger(bank)}
                              >
                                Create
                              </Button>
                            )}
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
                <Descriptions.Item label="Email">{viewBank.email || '—'}</Descriptions.Item>
                <Descriptions.Item label="Contact">{viewBank.contact || '—'}</Descriptions.Item>
                <Descriptions.Item label="Address">{viewBank.address || '—'}</Descriptions.Item>
                <Descriptions.Item label="Currency">
                  {(() => {
                    const code =
                      viewBank.currency_code ||
                      (viewBank as any).bank_currency ||
                      currencies.find((c) => c.currency_key === viewBank.currency_key)?.currency_code;
                    return code && !/^\d+$/.test(String(code))
                      ? <Tag color="blue">{code}</Tag>
                      : '—';
                  })()}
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
                    {hasLedger ? (
                      viewBank.ledger_name || 'Mapped'
                    ) : (
                      <Space>
                        <Tag color="error">Not Mapped</Tag>
                        <Button
                          size="small"
                          icon={<ThunderboltOutlined />}
                          loading={creatingLedgerFor === viewBank.bank_id}
                          onClick={() => handleAutoCreateLedger(viewBank)}
                        >
                          Create Ledger
                        </Button>
                      </Space>
                    )}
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
                </Descriptions>
              </div>

              {(() => {
                const assigned = templates.filter(t =>
                  (t.bank_ids ?? []).some(id => Number(id) === Number(viewBank.bank_id)),
                );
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
                            <span className="text-sm font-medium">{formatSlipName(t)}</span>
                            <Tag color="geekblue" className="ml-2" style={{ fontSize: 10 }}>
                              {t.template_uid}
                            </Tag>
                          </div>
                          <Space size={2}>
                            <Button type="text" size="small" icon={<EyeOutlined />}
                              onClick={() => openPreview(t.template_uid || t.slip_module)} />
                            <Button type="text" size="small" danger icon={<MinusCircleOutlined />}
                              loading={unassigningTemplateId === t.id}
                              onClick={() => handleUnassignTemplate(t.id, viewBank.bank_id)} />
                          </Space>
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

      {/* ====================== Manage Slip Templates ====================== */}
      <Modal
        title={
          <div className="flex items-center gap-2">
            <AppstoreOutlined className="text-blue-600" />
            <span className="font-semibold">Manage Bank Slip Templates</span>
          </div>
        }
        open={showTemplatesModal}
        onCancel={() => setShowTemplatesModal(false)}
        width="min(92vw, 760px)"
        footer={
          <Button onClick={() => setShowTemplatesModal(false)}>Close</Button>
        }
        destroyOnHidden
      >
        <div className="text-xs text-slate-500 mb-3">
          All available slip templates in the system. Assign a template to any active bank, preview it,
          or unassign it — changes apply immediately without editing the bank record.
        </div>
        {templates.length === 0 ? (
          <Empty description="No slip templates found" />
        ) : (
          <div className="space-y-2 max-h-[60vh] overflow-auto pr-1">
            {templates.map(tpl => {
              const assignedBanks = getAssignedBanks(tpl);
              return (
                <div key={tpl.id}
                  className="border border-slate-200 rounded-lg px-3 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-800">
                        {formatSlipName(tpl)}
                      </span>
                      <Tag color="geekblue" style={{ fontSize: 10 }}>{tpl.template_uid}</Tag>
                      <Tag style={{ fontSize: 10 }}>#{tpl.template_no}</Tag>
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {assignedBanks.length > 0
                        ? <>Assigned to {assignedBanks.map(bank => (
                            <Tag key={bank.bank_id} color="blue" style={{ fontSize: 10 }}>
                              {bank.bank_name}
                              <MinusCircleOutlined
                                className="ml-1 cursor-pointer"
                                onClick={() => handleUnassignTemplate(tpl.id, bank.bank_id)}
                              />
                            </Tag>
                          ))}</>
                        : <Tag color="orange" style={{ fontSize: 10 }}>Unassigned</Tag>}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <Button size="small" type="text" icon={<EyeOutlined />}
                      onClick={() => openPreview(tpl.template_uid || tpl.slip_module)} />
                    <Select
                      size="small"
                      placeholder="Select bank"
                      style={{ width: 170 }}
                      showSearch
                      optionFilterProp="label"
                      value={templateBankSelection[tpl.id]}
                      onChange={(v) => setTemplateBankSelection(prev => ({ ...prev, [tpl.id]: v }))}
                    >
                      {banks.map(b => (
                        <Option key={b.bank_id} value={b.bank_id} label={b.bank_name}>
                          {b.bank_name}
                        </Option>
                      ))}
                    </Select>
                    <Button
                      size="small"
                      type="primary"
                      loading={assigningTemplateId === tpl.id}
                      onClick={() => handleAssignTemplate(tpl.id)}
                    >
                      Assign
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Modal>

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