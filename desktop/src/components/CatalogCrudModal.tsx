import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Loader2,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CATEGORY_META, CATEGORY_ORDER } from '../types/domain';
import type { ComponentCategory, ComponentDto, StorageInterface } from '../types/domain';
import {
  buildJavaComponentPayload,
  createEmptyComponentForm,
  createJavaCatalogComponent,
  deleteJavaCatalogComponent,
  exportJavaCatalogJson,
  fetchRawJavaComponent,
  FORM_FACTORS,
  importJavaCatalogJson,
  MAX_CATALOG_JSON_BYTES,
  MEMORY_TYPES,
  POWER_CONNECTOR_TYPES,
  PSU_FORM_FACTORS,
  rawJavaComponentToForm,
  STORAGE_INTERFACES,
  updateJavaCatalogComponent,
  type CatalogApiError,
  type CatalogComponentFormState,
  type CatalogImportMode,
  type MotherboardFormFactor,
  type MemoryTypeEnum,
  type PowerConnectorType,
  type PsuFormFactorEnum,
  type TriBool,
} from '../data/catalogCrudApi';

export type CatalogModalMode =
  | { type: 'create'; initialCategory: ComponentCategory }
  | { type: 'edit'; component: ComponentDto }
  | { type: 'delete'; component: ComponentDto; usedInBuild: boolean }
  | { type: 'import-export' };

interface CatalogRefresh {
  messageUk: string;
  switchCategory?: ComponentCategory;
}

interface CatalogCrudModalProps {
  modal: CatalogModalMode | null;
  onClose: () => void;
  onCatalogChanged: (
    toastUk: string,
    switchCategory?: ComponentCategory,
  ) => Promise<{ ok: true } | { ok: false; errorUk: string }>;
}

const CONNECTOR_LABELS: Record<PowerConnectorType, string> = {
  PCIE_6PIN: 'PCIe 6-pin (шт)',
  PCIE_8PIN: 'PCIe 8-pin (шт)',
  PCIE_12V_2X6: '12V-2x6 / 12VHPWR (шт)',
};

const STORAGE_IFACE_LABELS: Record<StorageInterface, string> = {
  NVME_M2: 'NVMe M.2',
  SATA_M2: 'SATA M.2',
  SATA_25: 'SATA 2.5"',
  SATA_35: 'SATA 3.5"',
};

const FORM_FACTOR_LABELS: Record<MotherboardFormFactor, string> = {
  E_ATX: 'E-ATX',
  ATX: 'ATX',
  MICRO_ATX: 'Micro-ATX',
  MINI_ITX: 'Mini-ITX',
};

const PSU_FF_LABELS: Record<PsuFormFactorEnum, string> = {
  ATX: 'ATX',
  SFX: 'SFX',
  SFX_L: 'SFX-L',
};

const CATEGORY_PLACEHOLDERS: Record<
  ComponentCategory,
  { id: string; name: string; manufacturer: string }
> = {
  CPU: { id: 'напр. cpu-ryzen-7-9700x', name: 'напр. AMD Ryzen 7 9700X', manufacturer: 'напр. AMD' },
  MOTHERBOARD: {
    id: 'напр. asus-tuf-b650-plus',
    name: 'напр. ASUS TUF GAMING B650-PLUS WIFI',
    manufacturer: 'напр. ASUS',
  },
  MEMORY: {
    id: 'напр. kingston-fury-32-6000',
    name: 'напр. Kingston FURY Beast 32 GB DDR5',
    manufacturer: 'напр. Kingston',
  },
  GPU: {
    id: 'напр. msi-rtx-5070-ventus-2x',
    name: 'напр. MSI GeForce RTX 5070 12G VENTUS 2X',
    manufacturer: 'напр. MSI',
  },
  STORAGE: {
    id: 'напр. samsung-990-pro-2tb',
    name: 'напр. Samsung 990 PRO 2 TB',
    manufacturer: 'напр. Samsung',
  },
  PSU: {
    id: 'напр. corsair-rm850x-atx31',
    name: 'напр. Corsair RM850x ATX 3.1',
    manufacturer: 'напр. Corsair',
  },
  CASE: {
    id: 'напр. fractal-define-7-compact',
    name: 'напр. Fractal Design Define 7 Compact',
    manufacturer: 'напр. Fractal Design',
  },
  COOLER: {
    id: 'напр. arctic-freezer-36-black',
    name: 'напр. Arctic Freezer 36 Black',
    manufacturer: 'напр. Arctic',
  },
};

const FORM_ID = 'forge-catalog-component-form';

const BASE_INPUT_CLASS =
  'min-h-[40px] w-full rounded-[var(--radius-control)] border bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60';

function inputClass(hasError?: boolean): string {
  return `${BASE_INPUT_CLASS} ${
    hasError
      ? 'border-red-400/75 focus:border-red-300'
      : 'border-[var(--border-subtle)] focus:border-[var(--accent-border)]'
  }`;
}

const LABEL_CLASS =
  'text-[12px] font-medium tracking-[0.06em] uppercase text-[var(--text-secondary)]';

const SECTION_HEADING_CLASS =
  'text-[13px] font-semibold tracking-[0.08em] uppercase text-[var(--accent)]';

const SUBGROUP_LABEL_CLASS =
  'text-[12px] font-medium text-[var(--text-muted)]';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function toggleInArray<T>(list: T[], val: T): T[] {
  return list.includes(val) ? list.filter((x) => x !== val) : [...list, val];
}

interface FieldValidationEntry {
  inputId: string;
  labelUk: string;
  messageUk: string;
}

type FieldErrorMap = Record<string, FieldValidationEntry>;

function checkOptionalInt(
  raw: string,
  inputId: string,
  labelUk: string,
  opts?: { min?: number },
): FieldValidationEntry | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (!/^-?\d+$/.test(trimmed)) {
    return {
      inputId,
      labelUk,
      messageUk: `Введіть ціле число (отримано «${trimmed}»).`,
    };
  }
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n)) {
    return { inputId, labelUk, messageUk: 'Число виходить за допустимі межі.' };
  }
  if (opts?.min !== undefined && n < opts.min) {
    return { inputId, labelUk, messageUk: `Значення має бути не менше ${opts.min}.` };
  }
  return null;
}

function checkOptionalFloat(
  raw: string,
  inputId: string,
  labelUk: string,
): FieldValidationEntry | null {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed.length === 0) return null;
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return {
      inputId,
      labelUk,
      messageUk: `Введіть число, наприклад 5.5 (отримано «${raw.trim()}»).`,
    };
  }
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n <= 0) {
    return { inputId, labelUk, messageUk: 'Введіть додатне число.' };
  }
  return null;
}

function validateField(
  fieldKey: string,
  form: CatalogComponentFormState,
  isEdit: boolean,
): FieldValidationEntry | null {
  switch (fieldKey) {
    case 'id': {
      if (isEdit) return null;
      const trimmed = form.id.trim();
      if (trimmed.length === 0) {
        return {
          inputId: 'cc-id',
          labelUk: 'ID компонента',
          messageUk: 'Вкажіть унікальний ID компонента (латиниця, цифри, дефіс).',
        };
      }
      if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(trimmed)) {
        return {
          inputId: 'cc-id',
          labelUk: 'ID компонента',
          messageUk:
            '2–64 символи: лише малі латинські літери (a-z), цифри та дефіс, початок з літери або цифри (напр. cpu-ryzen-7-9700x).',
        };
      }
      return null;
    }
    case 'name': {
      if (form.name.trim().length === 0) {
        return {
          inputId: 'cc-name',
          labelUk: 'Назва моделі',
          messageUk: 'Введіть повну назву моделі.',
        };
      }
      return null;
    }
    case 'manufacturer': {
      if (form.manufacturer.trim().length === 0) {
        return {
          inputId: 'cc-manufacturer',
          labelUk: 'Виробник',
          messageUk: 'Вкажіть виробника компонента.',
        };
      }
      return null;
    }
    case 'sourceUrl': {
      const trimmed = form.sourceUrl.trim();
      if (trimmed.length > 0) {
        let validHttps = false;
        try {
          const parsed = new URL(trimmed);
          validHttps =
            parsed.protocol === 'https:' &&
            parsed.hostname.length > 0 &&
            parsed.username.length === 0 &&
            parsed.password.length === 0;
        } catch {
          validHttps = false;
        }
        if (!validHttps) {
          return {
            inputId: 'cc-source-url',
            labelUk: 'Джерело специфікацій',
            messageUk: 'Посилання має бути абсолютним https:// URL без облікових даних.',
          };
        }
      }
      return null;
    }
    case 'cpuCores':
      return checkOptionalInt(form.cpuCores, 'cc-cpu-cores', 'Ядра (шт)', { min: 1 });
    case 'cpuThreads':
      return checkOptionalInt(form.cpuThreads, 'cc-cpu-threads', 'Потоки (шт)', { min: 1 });
    case 'cpuBoostClockGhz':
      return checkOptionalFloat(form.cpuBoostClockGhz, 'cc-cpu-boost', 'Boost-частота (ГГц)');
    case 'cpuTdpW':
      return checkOptionalInt(form.cpuTdpW, 'cc-cpu-tdp', 'TDP (Вт)', { min: 1 });
    case 'cpuMaxPowerW':
      return checkOptionalInt(form.cpuMaxPowerW, 'cc-cpu-maxpower', 'PPT / PL2 (Вт)', { min: 1 });
    case 'mbMemorySlots':
      return checkOptionalInt(form.mbMemorySlots, 'cc-mb-memslots', 'Слоти ОЗП (шт)', { min: 1 });
    case 'mbMaxMemoryGb':
      return checkOptionalInt(form.mbMaxMemoryGb, 'cc-mb-maxmem', 'Макс. ОЗП (ГБ)', { min: 1 });
    case 'mbM2Slots':
      return checkOptionalInt(form.mbM2Slots, 'cc-mb-m2', 'Слоти M.2 (шт)', { min: 0 });
    case 'mbSataPorts':
      return checkOptionalInt(form.mbSataPorts, 'cc-mb-sata', 'Порти SATA (шт)', { min: 0 });
    case 'mbM2SataSlots':
      return checkOptionalInt(form.mbM2SataSlots, 'cc-mb-m2sata', 'M.2 SATA (шт)', { min: 0 });
    case 'memModules':
      return checkOptionalInt(form.memModules, 'cc-mem-modules', 'Кількість модулів (шт)', {
        min: 1,
      });
    case 'memCapacityPerModuleGb':
      return checkOptionalInt(
        form.memCapacityPerModuleGb,
        'cc-mem-cap',
        'Обсяг 1 модуля (ГБ)',
        { min: 1 },
      );
    case 'memSpeedMts':
      return checkOptionalInt(form.memSpeedMts, 'cc-mem-speed', 'Швидкість (MT/s)', { min: 1 });
    case 'gpuVramGb':
      return checkOptionalInt(form.gpuVramGb, 'cc-gpu-vram', 'Відеопам’ять VRAM (ГБ)', { min: 1 });
    case 'gpuLengthMm':
      return checkOptionalInt(form.gpuLengthMm, 'cc-gpu-len', 'Довжина (мм)', { min: 1 });
    case 'gpuBoardPowerW':
      return checkOptionalInt(form.gpuBoardPowerW, 'cc-gpu-power', 'Енергоспоживання (Вт)', {
        min: 1,
      });
    case 'storageCapacityGb':
      return checkOptionalInt(form.storageCapacityGb, 'cc-st-cap', 'Обсяг (ГБ)', { min: 1 });
    case 'psuWattage':
      return checkOptionalInt(form.psuWattage, 'cc-psu-watt', 'Потужність (Вт)', { min: 1 });
    case 'caseMaxGpuLengthMm':
      return checkOptionalInt(form.caseMaxGpuLengthMm, 'cc-case-gpu', 'Макс. довжина GPU (мм)', {
        min: 1,
      });
    case 'caseMaxCoolerHeightMm':
      return checkOptionalInt(
        form.caseMaxCoolerHeightMm,
        'cc-case-cooler',
        'Макс. висота кулера (мм)',
        { min: 1 },
      );
    case 'caseRadiatorSizesMm': {
      const trimmed = form.caseRadiatorSizesMm.trim();
      if (trimmed.length === 0) return null;
      const parts = trimmed
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      for (const p of parts) {
        if (!/^\d+$/.test(p) || Number(p) <= 0) {
          return {
            inputId: 'cc-case-rads',
            labelUk: 'Підтримувані радіатори СВО (мм)',
            messageUk: 'Вкажіть цілі числа в міліметрах через кому (напр. 240, 280, 360).',
          };
        }
      }
      return null;
    }
    case 'coolerHeightMm':
      return checkOptionalInt(form.coolerHeightMm, 'cc-cooler-height', 'Висота (мм)', { min: 1 });
    case 'coolerRadiatorSizeMm':
      return checkOptionalInt(
        form.coolerRadiatorSizeMm,
        'cc-cooler-rad',
        'Розмір радіатора AIO (мм)',
        { min: 1 },
      );
    default: {
      if (fieldKey.startsWith('gpuConn:')) {
        const conn = fieldKey.slice('gpuConn:'.length) as PowerConnectorType;
        return checkOptionalInt(
          form.gpuConnectors[conn] ?? '',
          `cc-gpu-conn-${conn}`,
          CONNECTOR_LABELS[conn],
          { min: 0 },
        );
      }
      if (fieldKey.startsWith('psuConn:')) {
        const conn = fieldKey.slice('psuConn:'.length) as PowerConnectorType;
        return checkOptionalInt(
          form.psuConnectors[conn] ?? '',
          `cc-psu-conn-${conn}`,
          CONNECTOR_LABELS[conn],
          { min: 0 },
        );
      }
      return null;
    }
  }
}

function getFieldsForCategory(category: ComponentCategory): string[] {
  const base = ['id', 'name', 'manufacturer', 'sourceUrl'];
  switch (category) {
    case 'CPU':
      return [...base, 'cpuCores', 'cpuThreads', 'cpuBoostClockGhz', 'cpuTdpW', 'cpuMaxPowerW'];
    case 'MOTHERBOARD':
      return [
        ...base,
        'mbMemorySlots',
        'mbMaxMemoryGb',
        'mbM2Slots',
        'mbSataPorts',
        'mbM2SataSlots',
      ];
    case 'MEMORY':
      return [...base, 'memModules', 'memCapacityPerModuleGb', 'memSpeedMts'];
    case 'GPU':
      return [
        ...base,
        'gpuVramGb',
        'gpuLengthMm',
        'gpuBoardPowerW',
        ...POWER_CONNECTOR_TYPES.map((c) => `gpuConn:${c}`),
      ];
    case 'STORAGE':
      return [...base, 'storageCapacityGb'];
    case 'PSU':
      return [...base, 'psuWattage', ...POWER_CONNECTOR_TYPES.map((c) => `psuConn:${c}`)];
    case 'CASE':
      return [...base, 'caseMaxGpuLengthMm', 'caseMaxCoolerHeightMm', 'caseRadiatorSizesMm'];
    case 'COOLER':
      return [...base, 'coolerHeightMm', 'coolerRadiatorSizeMm'];
  }
}

function validateWholeForm(form: CatalogComponentFormState, isEdit: boolean): FieldErrorMap {
  const errors: FieldErrorMap = {};
  for (const key of getFieldsForCategory(form.category)) {
    const err = validateField(key, form, isEdit);
    if (err) errors[key] = err;
  }
  return errors;
}

function mapApiErrorToField(
  err: Pick<CatalogApiError, 'code' | 'detail' | 'messageUk'>,
): [string, FieldValidationEntry] | null {
  const text = `${err.code} ${err.detail} ${err.messageUk}`.toLowerCase();
  if (err.code === 'duplicate-id' || /\bid\b/.test(text)) {
    return [
      'id',
      {
        inputId: 'cc-id',
        labelUk: 'ID компонента',
        messageUk:
          err.code === 'duplicate-id'
            ? 'Компонент із таким ID уже існує — оберіть інший ID.'
            : err.detail || err.messageUk,
      },
    ];
  }
  if (text.includes('sourceurl') || text.includes('https')) {
    return [
      'sourceUrl',
      {
        inputId: 'cc-source-url',
        labelUk: 'Джерело специфікацій',
        messageUk: 'Для статусу «Перевірено» вкажіть коректне https:// посилання на специфікацію.',
      },
    ];
  }
  if (text.includes('threads')) {
    return [
      'cpuThreads',
      {
        inputId: 'cc-cpu-threads',
        labelUk: 'Потоки (шт)',
        messageUk: err.detail || err.messageUk,
      },
    ];
  }
  if (text.includes('radiatorsizemm') || text.includes('radiator')) {
    return [
      'coolerRadiatorSizeMm',
      {
        inputId: 'cc-cooler-rad',
        labelUk: 'Розмір радіатора AIO (мм)',
        messageUk: err.detail || err.messageUk,
      },
    ];
  }
  return null;
}

const FieldErrorText: React.FC<{ id: string; message?: string }> = ({ id, message }) =>
  message ? (
    <p id={id} role="alert" className="flex items-start gap-1.5 text-[13px] leading-snug text-red-300">
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  ) : null;

const InlineProblemBanner: React.FC<{
  error: { code: string; detail: string; messageUk: string };
}> = ({ error }) => (
  <div
    role="alert"
    className="flex flex-col gap-1.5 rounded-[var(--radius-control)] border border-red-400/40 bg-red-500/12 p-3.5 text-[15px] text-[var(--text-primary)]"
  >
    <div className="flex flex-wrap items-center gap-2">
      <AlertCircle className="h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
      <span className="font-semibold text-red-200">Не вдалося зберегти</span>
      <span
        data-testid="rfc9457-error-code"
        className="rounded-[6px] border border-red-400/40 bg-red-500/15 px-1.5 py-0.5 font-mono text-[12px] text-red-200"
      >
        {error.code}
      </span>
    </div>
    <p className="text-[14px] leading-relaxed text-[var(--text-primary)]">{error.messageUk}</p>
    {error.detail && !error.messageUk.includes(error.detail) && (
      <p className="font-mono text-[13px] text-[var(--text-secondary)]">{error.detail}</p>
    )}
  </div>
);

export const CatalogCrudModal: React.FC<CatalogCrudModalProps> = ({
  modal,
  onClose,
  onCatalogChanged,
}) => {
  const [form, setForm] = useState<CatalogComponentFormState>(() =>
    createEmptyComponentForm('CPU'),
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [loadingRaw, setLoadingRaw] = useState(false);
  const [editLoadFailed, setEditLoadFailed] = useState(false);
  const [editReloadNonce, setEditReloadNonce] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<Pick<CatalogApiError, 'code' | 'detail' | 'messageUk'> | null>(
    null,
  );
  const [importMode, setImportMode] = useState<CatalogImportMode>('ADD_ONLY');
  const [importText, setImportText] = useState('');
  const [importTextError, setImportTextError] = useState<string | null>(null);
  const [importSuccessUk, setImportSuccessUk] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [pendingRefresh, setPendingRefresh] = useState<CatalogRefresh | null>(null);
  const busyRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!modal) return;
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => {
      const container = dialogRef.current;
      if (!container) return;
      const firstFocusable = container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (firstFocusable ?? container).focus();
    }, 0);
    return () => {
      window.clearTimeout(focusTimer);
      openerRef.current?.focus();
    };
  }, [modal]);

  useEffect(() => {
    if (!modal) return;
    setError(null);
    setFieldErrors({});
    setSubmitAttempted(false);
    setImportSuccessUk(null);
    setImportTextError(null);
    setPendingRefresh(null);
    setSubmitting(false);
    setExporting(false);
    setEditLoadFailed(false);
    busyRef.current = false;

    if (modal.type === 'create') {
      setLoadingRaw(false);
      setForm(createEmptyComponentForm(modal.initialCategory));
    } else if (modal.type === 'edit') {
      let cancelled = false;
      setLoadingRaw(true);
      setForm(createEmptyComponentForm(modal.component.category));
      void fetchRawJavaComponent(modal.component.id).then((res) => {
        if (cancelled) return;
        setLoadingRaw(false);
        if (res.ok) {
          setEditLoadFailed(false);
          setForm(rawJavaComponentToForm(res.component));
        } else {
          setEditLoadFailed(true);
          setError(res);
        }
      });
      return () => {
        cancelled = true;
      };
    } else if (modal.type === 'import-export') {
      setLoadingRaw(false);
      setImportText('');
      setImportMode('ADD_ONLY');
    } else {
      setLoadingRaw(false);
    }
  }, [modal, editReloadNonce]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!busyRef.current && !submitting && !exporting) {
          onClose();
        }
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [modal, submitting, exporting, onClose]);

  if (!modal) return null;

  const isEdit = modal.type === 'edit';
  const placeholders = CATEGORY_PLACEHOLDERS[form.category];

  const patchForm = (patch: Partial<CatalogComponentFormState>, revalidateKeys?: string[]) => {
    const next = { ...form, ...patch };
    setForm(next);
    if (patch.category && patch.category !== form.category) {
      setFieldErrors({});
    } else if (revalidateKeys && revalidateKeys.length > 0) {
      setFieldErrors((curr) => {
        let changed = false;
        const copy = { ...curr };
        for (const key of revalidateKeys) {
          if (copy[key]) {
            const check = validateField(key, next, isEdit);
            if (check) {
              copy[key] = check;
            } else {
              delete copy[key];
            }
            changed = true;
          }
        }
        return changed ? copy : curr;
      });
    }
  };

  const handleFieldBlur = (fieldKey: string) => {
    const check = validateField(fieldKey, form, isEdit);
    setFieldErrors((curr) => {
      if (!check) {
        if (!curr[fieldKey]) return curr;
        const copy = { ...curr };
        delete copy[fieldKey];
        return copy;
      }
      return { ...curr, [fieldKey]: check };
    });
  };

  const scrollBodyTop = () => {
    const el = bodyRef.current;
    if (!el) return;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      el.scrollTop = 0;
    }
  };

  const focusFieldById = (inputId: string) => {
    const el = document.getElementById(inputId);
    if (el) {
      if (typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      el.focus();
    }
  };

  const refreshAfterMutation = async (refresh: CatalogRefresh) => {
    const refreshed = await onCatalogChanged(refresh.messageUk, refresh.switchCategory);
    if (!refreshed.ok) {
      const messageUk = `Зміни збережено у Java Core, але не вдалося оновити каталог: ${refreshed.errorUk}`;
      setPendingRefresh(refresh);
      setError({ code: 'reload-failed', detail: messageUk, messageUk });
      return;
    }
    setPendingRefresh(null);
    if (modal.type === 'import-export') setImportSuccessUk(refresh.messageUk);
    else onClose();
  };

  const handleRetryRefresh = async () => {
    if (!pendingRefresh || busyRef.current) return;
    busyRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await refreshAfterMutation(pendingRefresh);
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmitComponent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current || submitting || loadingRaw || editLoadFailed) return;
    setError(null);

    const inlineErrors = validateWholeForm(form, isEdit);
    if (Object.keys(inlineErrors).length > 0) {
      setSubmitAttempted(true);
      setFieldErrors(inlineErrors);
      window.setTimeout(() => {
        summaryRef.current?.focus();
        scrollBodyTop();
      }, 0);
      return;
    }

    const built = buildJavaComponentPayload(form);
    if (!built.ok) {
      setError({
        code: 'validation',
        detail: built.errorUk,
        messageUk: built.errorUk,
      });
      scrollBodyTop();
      return;
    }

    busyRef.current = true;
    setSubmitting(true);
    try {
      const res =
        modal.type === 'edit'
          ? await updateJavaCatalogComponent(modal.component.id, built.payload)
          : await createJavaCatalogComponent(built.payload);

      if (!res.ok) {
        setError(res);
        const mapped = mapApiErrorToField(res);
        if (mapped) {
          setFieldErrors((curr) => ({ ...curr, [mapped[0]]: mapped[1] }));
        }
        scrollBodyTop();
        return;
      }

      const label = modal.type === 'edit' ? 'Оновлено компонент' : 'Додано компонент';
      await refreshAfterMutation({
        messageUk: `${label} «${form.name.trim() || form.id.trim()}»`,
        switchCategory: modal.type === 'create' ? form.category : undefined,
      });
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (modal.type !== 'delete' || busyRef.current || submitting) return;
    setError(null);
    busyRef.current = true;
    setSubmitting(true);
    try {
      const res = await deleteJavaCatalogComponent(modal.component.id);
      if (!res.ok) {
        setError(res);
        return;
      }
      await refreshAfterMutation({ messageUk: `Видалено компонент «${modal.component.name}»` });
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setImportTextError(null);
    setImportSuccessUk(null);
    if (file.size > MAX_CATALOG_JSON_BYTES) {
      const messageUk = 'Файл завеликий: максимальний розмір JSON-каталогу — 16 МБ.';
      setError({
        code: 'payload-too-large',
        detail: messageUk,
        messageUk,
      });
      return;
    }
    const text = await file.text();
    setImportText(text);
  };

  const handleRunImport = async () => {
    if (busyRef.current || submitting) return;
    setError(null);
    setImportSuccessUk(null);
    if (importText.trim().length === 0) {
      setImportTextError('Вставте вміст JSON-документа або оберіть файл .json перед імпортом.');
      document.getElementById('forge-catalog-import-json')?.focus();
      return;
    }
    setImportTextError(null);
    busyRef.current = true;
    setSubmitting(true);
    try {
      const res = await importJavaCatalogJson(importText, importMode);
      if (!res.ok) {
        setError(res);
        scrollBodyTop();
        return;
      }
      const msg = `Імпортовано компонентів: ${res.imported} (у каталозі: ${res.catalogSize})`;
      await refreshAfterMutation({ messageUk: msg });
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const handleRunExport = async () => {
    if (busyRef.current || exporting || submitting) return;
    setError(null);
    busyRef.current = true;
    setExporting(true);
    try {
      const res = await exportJavaCatalogJson();
      if (!res.ok) {
        setError(res);
        return;
      }
      const blob = new Blob([res.json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      try {
        const a = document.createElement('a');
        a.href = url;
        a.download = 'forge-catalog.json';
        a.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setImportSuccessUk(`Експортовано каталог: ${res.count} компонентів`);
    } finally {
      busyRef.current = false;
      setExporting(false);
    }
  };

  const fieldErrorList = Object.values(fieldErrors);
  const showFormBody =
    !pendingRefresh && (modal.type === 'create' || modal.type === 'edit') && !loadingRaw && !editLoadFailed;

  const modalTitle =
    modal.type === 'create'
      ? 'Новий компонент каталогу'
      : modal.type === 'edit'
        ? `Редагування: ${modal.component.name}`
        : modal.type === 'delete'
          ? 'Видалення компонента'
          : 'Імпорт та експорт каталогу JSON';

  const modalSubtitle =
    modal.type === 'create'
      ? 'Заповніть основні параметри. Порожні технічні поля залишаться «невідомими».'
      : modal.type === 'edit'
        ? 'Оновіть характеристики компонента. Категорію та ID змінювати не можна.'
        : modal.type === 'delete'
          ? 'Компонент буде видалено з локального каталогу FORGE.'
          : 'Імпорт працює атомарно: у разі помилки попередні дані залишаються без змін.';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="forge-catalog-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busyRef.current && !submitting && !exporting) {
          onClose();
        }
      }}
      className="forge-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="forge-panel forge-enter forge-modal-enter flex max-h-[88vh] w-full max-w-[700px] flex-col overflow-hidden outline-none"
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="min-w-0">
            <h2
              id="forge-catalog-modal-title"
              className="truncate text-[18px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
            >
              {modalTitle}
            </h2>
            <p className="mt-0.5 text-[14px] text-[var(--text-muted)]">{modalSubtitle}</p>
          </div>
          <button
            type="button"
            disabled={submitting || exporting}
            onClick={onClose}
            aria-label="Закрити вікно каталогу"
            title="Закрити (Esc)"
            className="forge-pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-transparent text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div ref={bodyRef} className="flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-4">
              <InlineProblemBanner error={error} />
            </div>
          )}

          {!error && submitAttempted && fieldErrorList.length > 0 && showFormBody && (
            <div
              ref={summaryRef}
              tabIndex={-1}
              role="alert"
              aria-labelledby="forge-catalog-validation-summary"
              className="mb-4 flex flex-col gap-2 rounded-[var(--radius-control)] border border-red-400/40 bg-red-500/12 p-3.5 text-[14px] outline-none"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
                <span id="forge-catalog-validation-summary" className="font-semibold text-red-200">
                  Перевірте заповнення полів ({fieldErrorList.length})
                </span>
              </div>
              <ul className="flex flex-col gap-1 pl-6 text-red-100 list-disc">
                {fieldErrorList.map((entry) => (
                  <li key={entry.inputId}>
                    <button
                      type="button"
                      onClick={() => focusFieldById(entry.inputId)}
                      className="text-left underline decoration-red-300/60 underline-offset-2 transition-colors hover:text-white"
                    >
                      <span className="font-medium">{entry.labelUk}:</span> {entry.messageUk}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {pendingRefresh && (
            <div className="forge-surface flex flex-col items-start gap-3 p-4 text-[15px] text-[var(--text-secondary)]">
              <p>Натисніть кнопку нижче, щоб синхронізувати оновлений список каталогу.</p>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleRetryRefresh()}
                className="forge-btn forge-btn-accent forge-pressable"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>Повторити оновлення каталогу</span>
              </button>
            </div>
          )}

          {!pendingRefresh && modal.type === 'delete' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-start gap-3 rounded-[var(--radius-control)] border border-red-400/35 bg-red-500/10 p-4 text-[15px] leading-relaxed text-[var(--text-secondary)]">
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0 text-red-300"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p>
                    Ви дійсно бажаєте видалити компонент{' '}
                    <strong className="text-[var(--text-primary)]">{modal.component.name}</strong> (
                    <code className="font-mono text-[var(--accent)]">{modal.component.id}</code>,{' '}
                    {CATEGORY_META[modal.component.category].labelUk}) з локального каталогу?
                  </p>
                  {modal.usedInBuild && (
                    <p className="mt-3 rounded-[var(--radius-control)] border border-amber-400/40 bg-amber-500/12 p-3 text-[14px] text-amber-200">
                      Увага: цей компонент зараз обраний у поточній збірці. Після видалення його
                      потрібно прибрати зі слота або замінити на іншу модель.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {!pendingRefresh && modal.type === 'import-export' && (
            <div className="flex flex-col gap-4">
              {importSuccessUk && (
                <div
                  role="status"
                  className="forge-enter flex items-center gap-2 rounded-[var(--radius-control)] border border-emerald-500/35 bg-emerald-500/12 p-3 text-[15px] text-emerald-200"
                >
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-[var(--status-pass)]"
                    aria-hidden="true"
                  />
                  <span>{importSuccessUk}</span>
                </div>
              )}

              <div className="forge-surface flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold text-[var(--text-primary)]">
                    Експорт поточного каталогу
                  </div>
                  <p className="mt-0.5 text-[14px] text-[var(--text-muted)]">
                    Зберегти файл <code className="font-mono">forge-catalog.json</code> із
                    локального сховища.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={exporting || submitting}
                  onClick={() => void handleRunExport()}
                  className="forge-btn forge-pressable shrink-0"
                >
                  {exporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  )}
                  <span>Експортувати JSON</span>
                </button>
              </div>

              <div className="forge-surface flex flex-col gap-3.5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-semibold text-[var(--text-primary)]">
                      Атомарний імпорт каталогу JSON
                    </div>
                    <p className="mt-0.5 text-[14px] text-[var(--text-muted)]">
                      У разі помилки валідації хоча б одного запису попередні дані каталогу не
                      змінюються.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="forge-btn forge-pressable shrink-0"
                  >
                    <FileJson className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                    <span>Обрати файл .json</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    aria-label="Вибір JSON-файлу каталогу"
                    className="hidden"
                    onChange={handleImportFileChange}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className={LABEL_CLASS}>Режим імпорту</span>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      aria-pressed={importMode === 'ADD_ONLY'}
                      onClick={() => setImportMode('ADD_ONLY')}
                      className={`forge-interactive rounded-[var(--radius-control)] border px-3 py-2.5 text-left transition-colors ${
                        importMode === 'ADD_ONLY'
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                          Лише нові
                        </span>
                        <span className="font-mono text-[12px] text-[var(--text-muted)]">
                          ADD_ONLY
                        </span>
                      </div>
                      <div className="mt-0.5 text-[13px] text-[var(--text-muted)]">
                        Додає нові ID; дублікат відхилить увесь імпорт
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-pressed={importMode === 'UPSERT'}
                      onClick={() => setImportMode('UPSERT')}
                      className={`forge-interactive rounded-[var(--radius-control)] border px-3 py-2.5 text-left transition-colors ${
                        importMode === 'UPSERT'
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                          Додати й оновити
                        </span>
                        <span className="font-mono text-[12px] text-[var(--text-muted)]">
                          UPSERT
                        </span>
                      </div>
                      <div className="mt-0.5 text-[13px] text-[var(--text-muted)]">
                        Додає нові й оновлює наявні в межах категорії
                      </div>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="forge-catalog-import-json" className={LABEL_CLASS}>
                    Вміст JSON-документа каталогу (schemaVersion: 1)
                  </label>
                  <textarea
                    id="forge-catalog-import-json"
                    rows={7}
                    value={importText}
                    aria-invalid={Boolean(importTextError)}
                    aria-describedby={importTextError ? 'forge-catalog-import-error' : undefined}
                    onChange={(e) => {
                      setImportText(e.target.value);
                      if (importTextError && e.target.value.trim().length > 0) {
                        setImportTextError(null);
                      }
                    }}
                    placeholder='{"schemaVersion": 1, "components": [ ... ]}'
                    className={`${inputClass(Boolean(importTextError))} resize-y leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]`}
                  />
                  <FieldErrorText
                    id="forge-catalog-import-error"
                    message={importTextError ?? undefined}
                  />
                </div>
              </div>
            </div>
          )}

          {!pendingRefresh &&
            (modal.type === 'create' || modal.type === 'edit') &&
            (loadingRaw ? (
              <div
                role="status"
                aria-busy="true"
                className="flex flex-col gap-4"
              >
                <div className="text-[14px] text-[var(--text-secondary)]">
                  Завантаження повних специфікацій із Java Core…
                </div>
                <div className="forge-surface flex flex-col gap-3 p-4" aria-hidden="true">
                  <div className="h-3 w-36 animate-pulse rounded-[6px] bg-white/[0.08] motion-reduce:animate-none" />
                  <div className="grid grid-cols-2 gap-3">
                    <div className="h-10 animate-pulse rounded-[var(--radius-control)] bg-white/[0.06] motion-reduce:animate-none" />
                    <div className="h-10 animate-pulse rounded-[var(--radius-control)] bg-white/[0.06] motion-reduce:animate-none" />
                    <div className="col-span-2 h-10 animate-pulse rounded-[var(--radius-control)] bg-white/[0.06] motion-reduce:animate-none" />
                  </div>
                </div>
                <div className="forge-surface flex flex-col gap-3 p-4" aria-hidden="true">
                  <div className="h-3 w-48 animate-pulse rounded-[6px] bg-white/[0.08] motion-reduce:animate-none" />
                  <div className="grid grid-cols-2 gap-3">
                    <div className="h-10 animate-pulse rounded-[var(--radius-control)] bg-white/[0.06] motion-reduce:animate-none" />
                    <div className="h-10 animate-pulse rounded-[var(--radius-control)] bg-white/[0.06] motion-reduce:animate-none" />
                  </div>
                </div>
              </div>
            ) : editLoadFailed ? (
              <div className="forge-surface flex flex-col items-start gap-3 p-4 text-[15px] text-[var(--text-secondary)]">
                <p>Не вдалося завантажити поточні характеристики компонента для редагування.</p>
                <button
                  type="button"
                  onClick={() => setEditReloadNonce((n) => n + 1)}
                  className="forge-btn forge-btn-accent forge-pressable"
                >
                  Повторити
                </button>
              </div>
            ) : (
              <form
                id={FORM_ID}
                noValidate
                onSubmit={(e) => void handleSubmitComponent(e)}
                className="flex flex-col gap-4"
              >
                {/* Section 1: Identity */}
                <fieldset className="forge-surface flex flex-col gap-3 p-4">
                  <legend className="sr-only">Основна інформація</legend>
                  <div className="flex items-center justify-between gap-2">
                    <span className={SECTION_HEADING_CLASS}>Основна інформація</span>
                    <span className="text-[12px] text-[var(--text-muted)]">
                      * обов’язкові поля
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="cc-category" className={LABEL_CLASS}>
                        Категорія *
                      </label>
                      <select
                        id="cc-category"
                        disabled={isEdit}
                        value={form.category}
                        onChange={(e) =>
                          patchForm({ category: e.target.value as ComponentCategory })
                        }
                        className={inputClass()}
                      >
                        {CATEGORY_ORDER.map((c) => (
                          <option key={c} value={c}>
                            {CATEGORY_META[c].labelUk} ({c})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="cc-id" className={LABEL_CLASS}>
                        ID компонента * <span className="normal-case">(a-z, 0-9, -)</span>
                      </label>
                      <input
                        id="cc-id"
                        type="text"
                        disabled={isEdit}
                        required
                        aria-invalid={Boolean(fieldErrors.id)}
                        aria-describedby={fieldErrors.id ? 'cc-id-error' : undefined}
                        value={form.id}
                        onChange={(e) => patchForm({ id: e.target.value }, ['id'])}
                        onBlur={() => handleFieldBlur('id')}
                        placeholder={placeholders.id}
                        className={inputClass(Boolean(fieldErrors.id))}
                      />
                      <FieldErrorText id="cc-id-error" message={fieldErrors.id?.messageUk} />
                    </div>

                    <div className="flex flex-col gap-1 sm:col-span-2">
                      <label htmlFor="cc-name" className={LABEL_CLASS}>
                        Назва моделі *
                      </label>
                      <input
                        id="cc-name"
                        type="text"
                        required
                        aria-invalid={Boolean(fieldErrors.name)}
                        aria-describedby={fieldErrors.name ? 'cc-name-error' : undefined}
                        value={form.name}
                        onChange={(e) => patchForm({ name: e.target.value }, ['name'])}
                        onBlur={() => handleFieldBlur('name')}
                        placeholder={placeholders.name}
                        className={inputClass(Boolean(fieldErrors.name))}
                      />
                      <FieldErrorText id="cc-name-error" message={fieldErrors.name?.messageUk} />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="cc-manufacturer" className={LABEL_CLASS}>
                        Виробник *
                      </label>
                      <input
                        id="cc-manufacturer"
                        type="text"
                        required
                        aria-invalid={Boolean(fieldErrors.manufacturer)}
                        aria-describedby={
                          fieldErrors.manufacturer ? 'cc-manufacturer-error' : undefined
                        }
                        value={form.manufacturer}
                        onChange={(e) =>
                          patchForm({ manufacturer: e.target.value }, ['manufacturer'])
                        }
                        onBlur={() => handleFieldBlur('manufacturer')}
                        placeholder={placeholders.manufacturer}
                        className={inputClass(Boolean(fieldErrors.manufacturer))}
                      />
                      <FieldErrorText
                        id="cc-manufacturer-error"
                        message={fieldErrors.manufacturer?.messageUk}
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="cc-mpn" className={LABEL_CLASS}>
                        Артикул виробника (MPN)
                      </label>
                      <input
                        id="cc-mpn"
                        type="text"
                        value={form.mpn}
                        onChange={(e) => patchForm({ mpn: e.target.value })}
                        placeholder="Необов’язково"
                        className={inputClass()}
                      />
                    </div>
                  </div>
                </fieldset>

                {/* Section 2: Category-specific Technical Specs */}
                <fieldset className="forge-surface flex flex-col gap-3.5 p-4">
                  <legend className="sr-only">
                    Технічні характеристики · {CATEGORY_META[form.category].labelUk}
                  </legend>
                  <div className={SECTION_HEADING_CLASS}>
                    Технічні характеристики · {CATEGORY_META[form.category].labelUk}
                  </div>

                  {form.category === 'CPU' && (
                    <div className="flex flex-col gap-3.5">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-cpu-socket" className={LABEL_CLASS}>
                            Сокет
                          </label>
                          <input
                            id="cc-cpu-socket"
                            type="text"
                            value={form.cpuSocket}
                            onChange={(e) => patchForm({ cpuSocket: e.target.value })}
                            placeholder="AM5 / LGA1700"
                            className={inputClass()}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-cpu-cores" className={LABEL_CLASS}>
                            Ядра (шт)
                          </label>
                          <input
                            id="cc-cpu-cores"
                            type="text"
                            inputMode="numeric"
                            aria-invalid={Boolean(fieldErrors.cpuCores)}
                            aria-describedby={
                              fieldErrors.cpuCores ? 'cc-cpu-cores-error' : undefined
                            }
                            value={form.cpuCores}
                            onChange={(e) => patchForm({ cpuCores: e.target.value }, ['cpuCores'])}
                            onBlur={() => handleFieldBlur('cpuCores')}
                            placeholder="8"
                            className={inputClass(Boolean(fieldErrors.cpuCores))}
                          />
                          <FieldErrorText
                            id="cc-cpu-cores-error"
                            message={fieldErrors.cpuCores?.messageUk}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-cpu-threads" className={LABEL_CLASS}>
                            Потоки (шт)
                          </label>
                          <input
                            id="cc-cpu-threads"
                            type="text"
                            inputMode="numeric"
                            aria-invalid={Boolean(fieldErrors.cpuThreads)}
                            aria-describedby={
                              fieldErrors.cpuThreads ? 'cc-cpu-threads-error' : undefined
                            }
                            value={form.cpuThreads}
                            onChange={(e) =>
                              patchForm({ cpuThreads: e.target.value }, ['cpuThreads'])
                            }
                            onBlur={() => handleFieldBlur('cpuThreads')}
                            placeholder="16"
                            className={inputClass(Boolean(fieldErrors.cpuThreads))}
                          />
                          <FieldErrorText
                            id="cc-cpu-threads-error"
                            message={fieldErrors.cpuThreads?.messageUk}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-cpu-boost" className={LABEL_CLASS}>
                            Boost-частота (ГГц)
                          </label>
                          <input
                            id="cc-cpu-boost"
                            type="text"
                            inputMode="decimal"
                            aria-invalid={Boolean(fieldErrors.cpuBoostClockGhz)}
                            aria-describedby={
                              fieldErrors.cpuBoostClockGhz ? 'cc-cpu-boost-error' : undefined
                            }
                            value={form.cpuBoostClockGhz}
                            onChange={(e) =>
                              patchForm({ cpuBoostClockGhz: e.target.value }, ['cpuBoostClockGhz'])
                            }
                            onBlur={() => handleFieldBlur('cpuBoostClockGhz')}
                            placeholder="5.5"
                            className={inputClass(Boolean(fieldErrors.cpuBoostClockGhz))}
                          />
                          <FieldErrorText
                            id="cc-cpu-boost-error"
                            message={fieldErrors.cpuBoostClockGhz?.messageUk}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-cpu-tdp" className={LABEL_CLASS}>
                            TDP (Вт)
                          </label>
                          <input
                            id="cc-cpu-tdp"
                            type="text"
                            inputMode="numeric"
                            aria-invalid={Boolean(fieldErrors.cpuTdpW)}
                            aria-describedby={fieldErrors.cpuTdpW ? 'cc-cpu-tdp-error' : undefined}
                            value={form.cpuTdpW}
                            onChange={(e) => patchForm({ cpuTdpW: e.target.value }, ['cpuTdpW'])}
                            onBlur={() => handleFieldBlur('cpuTdpW')}
                            placeholder="120"
                            className={inputClass(Boolean(fieldErrors.cpuTdpW))}
                          />
                          <FieldErrorText
                            id="cc-cpu-tdp-error"
                            message={fieldErrors.cpuTdpW?.messageUk}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-cpu-maxpower" className={LABEL_CLASS}>
                            PPT / PL2 (Вт)
                          </label>
                          <input
                            id="cc-cpu-maxpower"
                            type="text"
                            inputMode="numeric"
                            aria-invalid={Boolean(fieldErrors.cpuMaxPowerW)}
                            aria-describedby={
                              fieldErrors.cpuMaxPowerW ? 'cc-cpu-maxpower-error' : undefined
                            }
                            value={form.cpuMaxPowerW}
                            onChange={(e) =>
                              patchForm({ cpuMaxPowerW: e.target.value }, ['cpuMaxPowerW'])
                            }
                            onBlur={() => handleFieldBlur('cpuMaxPowerW')}
                            placeholder="162"
                            className={inputClass(Boolean(fieldErrors.cpuMaxPowerW))}
                          />
                          <FieldErrorText
                            id="cc-cpu-maxpower-error"
                            message={fieldErrors.cpuMaxPowerW?.messageUk}
                          />
                        </div>
                      </div>

                      <div className="border-t border-[var(--border-subtle)] pt-3">
                        <div className={`mb-2.5 ${SUBGROUP_LABEL_CLASS}`}>
                          Сумісність і комплектація
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div className="flex flex-col gap-1">
                            <label htmlFor="cc-cpu-igpu" className={LABEL_CLASS}>
                              Вбудована графіка
                            </label>
                            <select
                              id="cc-cpu-igpu"
                              value={form.cpuIntegratedGraphics}
                              onChange={(e) =>
                                patchForm({ cpuIntegratedGraphics: e.target.value as TriBool })
                              }
                              className={inputClass()}
                            >
                              <option value="unknown">Невідомо</option>
                              <option value="true">Так</option>
                              <option value="false">Ні</option>
                            </select>
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="cc-cpu-boxcooler" className={LABEL_CLASS}>
                              Боксовий кулер
                            </label>
                            <select
                              id="cc-cpu-boxcooler"
                              value={form.cpuBoxCoolerIncluded}
                              onChange={(e) =>
                                patchForm({ cpuBoxCoolerIncluded: e.target.value as TriBool })
                              }
                              className={inputClass()}
                            >
                              <option value="unknown">Невідомо</option>
                              <option value="true">Так</option>
                              <option value="false">Ні</option>
                            </select>
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className={LABEL_CLASS}>Підтримка ОЗП</span>
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {MEMORY_TYPES.map((mt) => (
                                <label
                                  key={mt}
                                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[13px] transition-colors hover:border-[var(--border-strong)]"
                                >
                                  <input
                                    type="checkbox"
                                    checked={form.cpuMemoryTypes.includes(mt)}
                                    onChange={() =>
                                      patchForm({
                                        cpuMemoryTypes: toggleInArray<MemoryTypeEnum>(
                                          form.cpuMemoryTypes,
                                          mt,
                                        ),
                                      })
                                    }
                                    className="accent-[var(--accent)]"
                                  />
                                  {mt}
                                </label>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {form.category === 'MOTHERBOARD' && (
                    <div className="flex flex-col gap-3.5">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-mb-socket" className={LABEL_CLASS}>
                            Сокет
                          </label>
                          <input
                            id="cc-mb-socket"
                            type="text"
                            value={form.mbSocket}
                            onChange={(e) => patchForm({ mbSocket: e.target.value })}
                            placeholder="AM5"
                            className={inputClass()}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-mb-chipset" className={LABEL_CLASS}>
                            Чипсет
                          </label>
                          <input
                            id="cc-mb-chipset"
                            type="text"
                            value={form.mbChipset}
                            onChange={(e) => patchForm({ mbChipset: e.target.value })}
                            placeholder="B650E"
                            className={inputClass()}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-mb-ff" className={LABEL_CLASS}>
                            Форм-фактор
                          </label>
                          <select
                            id="cc-mb-ff"
                            value={form.mbFormFactor}
                            onChange={(e) =>
                              patchForm({
                                mbFormFactor: e.target.value as '' | MotherboardFormFactor,
                              })
                            }
                            className={inputClass()}
                          >
                            <option value="">Невідомо</option>
                            {FORM_FACTORS.map((ff) => (
                              <option key={ff} value={ff}>
                                {FORM_FACTOR_LABELS[ff]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="border-t border-[var(--border-subtle)] pt-3">
                        <div className={`mb-2.5 ${SUBGROUP_LABEL_CLASS}`}>
                          Пам’ять і накопичувачі
                        </div>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                          <div className="flex flex-col gap-1">
                            <label htmlFor="cc-mb-memtype" className={LABEL_CLASS}>
                              Тип ОЗП
                            </label>
                            <select
                              id="cc-mb-memtype"
                              value={form.mbMemoryType}
                              onChange={(e) =>
                                patchForm({ mbMemoryType: e.target.value as '' | MemoryTypeEnum })
                              }
                              className={inputClass()}
                            >
                              <option value="">Невідомо</option>
                              {MEMORY_TYPES.map((mt) => (
                                <option key={mt} value={mt}>
                                  {mt}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="cc-mb-memslots" className={LABEL_CLASS}>
                              Слоти ОЗП (шт)
                            </label>
                            <input
                              id="cc-mb-memslots"
                              type="text"
                              inputMode="numeric"
                              aria-invalid={Boolean(fieldErrors.mbMemorySlots)}
                              aria-describedby={
                                fieldErrors.mbMemorySlots ? 'cc-mb-memslots-error' : undefined
                              }
                              value={form.mbMemorySlots}
                              onChange={(e) =>
                                patchForm({ mbMemorySlots: e.target.value }, ['mbMemorySlots'])
                              }
                              onBlur={() => handleFieldBlur('mbMemorySlots')}
                              placeholder="4"
                              className={inputClass(Boolean(fieldErrors.mbMemorySlots))}
                            />
                            <FieldErrorText
                              id="cc-mb-memslots-error"
                              message={fieldErrors.mbMemorySlots?.messageUk}
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="cc-mb-maxmem" className={LABEL_CLASS}>
                              Макс. ОЗП (ГБ)
                            </label>
                            <input
                              id="cc-mb-maxmem"
                              type="text"
                              inputMode="numeric"
                              aria-invalid={Boolean(fieldErrors.mbMaxMemoryGb)}
                              aria-describedby={
                                fieldErrors.mbMaxMemoryGb ? 'cc-mb-maxmem-error' : undefined
                              }
                              value={form.mbMaxMemoryGb}
                              onChange={(e) =>
                                patchForm({ mbMaxMemoryGb: e.target.value }, ['mbMaxMemoryGb'])
                              }
                              onBlur={() => handleFieldBlur('mbMaxMemoryGb')}
                              placeholder="192"
                              className={inputClass(Boolean(fieldErrors.mbMaxMemoryGb))}
                            />
                            <FieldErrorText
                              id="cc-mb-maxmem-error"
                              message={fieldErrors.mbMaxMemoryGb?.messageUk}
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="cc-mb-m2" className={LABEL_CLASS}>
                              Слоти M.2 (шт)
                            </label>
                            <input
                              id="cc-mb-m2"
                              type="text"
                              inputMode="numeric"
                              aria-invalid={Boolean(fieldErrors.mbM2Slots)}
                              aria-describedby={
                                fieldErrors.mbM2Slots ? 'cc-mb-m2-error' : undefined
                              }
                              value={form.mbM2Slots}
                              onChange={(e) =>
                                patchForm({ mbM2Slots: e.target.value }, ['mbM2Slots'])
                              }
                              onBlur={() => handleFieldBlur('mbM2Slots')}
                              placeholder="3"
                              className={inputClass(Boolean(fieldErrors.mbM2Slots))}
                            />
                            <FieldErrorText
                              id="cc-mb-m2-error"
                              message={fieldErrors.mbM2Slots?.messageUk}
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="cc-mb-sata" className={LABEL_CLASS}>
                              Порти SATA (шт)
                            </label>
                            <input
                              id="cc-mb-sata"
                              type="text"
                              inputMode="numeric"
                              aria-invalid={Boolean(fieldErrors.mbSataPorts)}
                              aria-describedby={
                                fieldErrors.mbSataPorts ? 'cc-mb-sata-error' : undefined
                              }
                              value={form.mbSataPorts}
                              onChange={(e) =>
                                patchForm({ mbSataPorts: e.target.value }, ['mbSataPorts'])
                              }
                              onBlur={() => handleFieldBlur('mbSataPorts')}
                              placeholder="4"
                              className={inputClass(Boolean(fieldErrors.mbSataPorts))}
                            />
                            <FieldErrorText
                              id="cc-mb-sata-error"
                              message={fieldErrors.mbSataPorts?.messageUk}
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="cc-mb-m2sata" className={LABEL_CLASS}>
                              M.2 SATA (шт)
                            </label>
                            <input
                              id="cc-mb-m2sata"
                              type="text"
                              inputMode="numeric"
                              aria-invalid={Boolean(fieldErrors.mbM2SataSlots)}
                              aria-describedby={
                                fieldErrors.mbM2SataSlots ? 'cc-mb-m2sata-error' : undefined
                              }
                              value={form.mbM2SataSlots}
                              onChange={(e) =>
                                patchForm({ mbM2SataSlots: e.target.value }, ['mbM2SataSlots'])
                              }
                              onBlur={() => handleFieldBlur('mbM2SataSlots')}
                              placeholder="0"
                              className={inputClass(Boolean(fieldErrors.mbM2SataSlots))}
                            />
                            <FieldErrorText
                              id="cc-mb-m2sata-error"
                              message={fieldErrors.mbM2SataSlots?.messageUk}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-[var(--border-subtle)] pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label htmlFor="cc-mb-cpus" className={LABEL_CLASS}>
                            Підтримувані CPU ID (BIOS, через кому)
                          </label>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
                            <input
                              type="checkbox"
                              checked={form.mbSupportedCpuKnown}
                              onChange={(e) =>
                                patchForm({ mbSupportedCpuKnown: e.target.checked })
                              }
                              className="accent-[var(--accent)]"
                            />
                            Список відомий (порожньо = [])
                          </label>
                        </div>
                        <input
                          id="cc-mb-cpus"
                          type="text"
                          value={form.mbSupportedCpuIds}
                          onChange={(e) =>
                            patchForm({
                              mbSupportedCpuIds: e.target.value,
                              mbSupportedCpuKnown:
                                e.target.value.trim().length > 0 ? true : form.mbSupportedCpuKnown,
                            })
                          }
                          placeholder="cpu-ryzen-7-7800x3d, cpu-ryzen-9-7950x"
                          className={`mt-1.5 ${inputClass()}`}
                        />
                      </div>
                    </div>
                  )}

                  {form.category === 'MEMORY' && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mem-type" className={LABEL_CLASS}>
                          Тип пам’яті
                        </label>
                        <select
                          id="cc-mem-type"
                          value={form.memType}
                          onChange={(e) =>
                            patchForm({ memType: e.target.value as '' | MemoryTypeEnum })
                          }
                          className={inputClass()}
                        >
                          <option value="">Невідомо</option>
                          {MEMORY_TYPES.map((mt) => (
                            <option key={mt} value={mt}>
                              {mt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mem-modules" className={LABEL_CLASS}>
                          Кількість модулів (шт)
                        </label>
                        <input
                          id="cc-mem-modules"
                          type="text"
                          inputMode="numeric"
                          aria-invalid={Boolean(fieldErrors.memModules)}
                          aria-describedby={
                            fieldErrors.memModules ? 'cc-mem-modules-error' : undefined
                          }
                          value={form.memModules}
                          onChange={(e) =>
                            patchForm({ memModules: e.target.value }, ['memModules'])
                          }
                          onBlur={() => handleFieldBlur('memModules')}
                          placeholder="2"
                          className={inputClass(Boolean(fieldErrors.memModules))}
                        />
                        <FieldErrorText
                          id="cc-mem-modules-error"
                          message={fieldErrors.memModules?.messageUk}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mem-cap" className={LABEL_CLASS}>
                          Обсяг 1 модуля (ГБ)
                        </label>
                        <input
                          id="cc-mem-cap"
                          type="text"
                          inputMode="numeric"
                          aria-invalid={Boolean(fieldErrors.memCapacityPerModuleGb)}
                          aria-describedby={
                            fieldErrors.memCapacityPerModuleGb ? 'cc-mem-cap-error' : undefined
                          }
                          value={form.memCapacityPerModuleGb}
                          onChange={(e) =>
                            patchForm({ memCapacityPerModuleGb: e.target.value }, [
                              'memCapacityPerModuleGb',
                            ])
                          }
                          onBlur={() => handleFieldBlur('memCapacityPerModuleGb')}
                          placeholder="16"
                          className={inputClass(Boolean(fieldErrors.memCapacityPerModuleGb))}
                        />
                        <FieldErrorText
                          id="cc-mem-cap-error"
                          message={fieldErrors.memCapacityPerModuleGb?.messageUk}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mem-speed" className={LABEL_CLASS}>
                          Швидкість (MT/s)
                        </label>
                        <input
                          id="cc-mem-speed"
                          type="text"
                          inputMode="numeric"
                          aria-invalid={Boolean(fieldErrors.memSpeedMts)}
                          aria-describedby={
                            fieldErrors.memSpeedMts ? 'cc-mem-speed-error' : undefined
                          }
                          value={form.memSpeedMts}
                          onChange={(e) =>
                            patchForm({ memSpeedMts: e.target.value }, ['memSpeedMts'])
                          }
                          onBlur={() => handleFieldBlur('memSpeedMts')}
                          placeholder="6000"
                          className={inputClass(Boolean(fieldErrors.memSpeedMts))}
                        />
                        <FieldErrorText
                          id="cc-mem-speed-error"
                          message={fieldErrors.memSpeedMts?.messageUk}
                        />
                      </div>
                    </div>
                  )}

                  {form.category === 'GPU' && (
                    <div className="flex flex-col gap-3.5">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-gpu-chip" className={LABEL_CLASS}>
                            Графічний чип
                          </label>
                          <input
                            id="cc-gpu-chip"
                            type="text"
                            value={form.gpuChip}
                            onChange={(e) => patchForm({ gpuChip: e.target.value })}
                            placeholder="GeForce RTX 5070"
                            className={inputClass()}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-gpu-vram" className={LABEL_CLASS}>
                            Відеопам’ять VRAM (ГБ)
                          </label>
                          <input
                            id="cc-gpu-vram"
                            type="text"
                            inputMode="numeric"
                            aria-invalid={Boolean(fieldErrors.gpuVramGb)}
                            aria-describedby={
                              fieldErrors.gpuVramGb ? 'cc-gpu-vram-error' : undefined
                            }
                            value={form.gpuVramGb}
                            onChange={(e) =>
                              patchForm({ gpuVramGb: e.target.value }, ['gpuVramGb'])
                            }
                            onBlur={() => handleFieldBlur('gpuVramGb')}
                            placeholder="16"
                            className={inputClass(Boolean(fieldErrors.gpuVramGb))}
                          />
                          <FieldErrorText
                            id="cc-gpu-vram-error"
                            message={fieldErrors.gpuVramGb?.messageUk}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-gpu-len" className={LABEL_CLASS}>
                            Довжина (мм)
                          </label>
                          <input
                            id="cc-gpu-len"
                            type="text"
                            inputMode="numeric"
                            aria-invalid={Boolean(fieldErrors.gpuLengthMm)}
                            aria-describedby={
                              fieldErrors.gpuLengthMm ? 'cc-gpu-len-error' : undefined
                            }
                            value={form.gpuLengthMm}
                            onChange={(e) =>
                              patchForm({ gpuLengthMm: e.target.value }, ['gpuLengthMm'])
                            }
                            onBlur={() => handleFieldBlur('gpuLengthMm')}
                            placeholder="305"
                            className={inputClass(Boolean(fieldErrors.gpuLengthMm))}
                          />
                          <FieldErrorText
                            id="cc-gpu-len-error"
                            message={fieldErrors.gpuLengthMm?.messageUk}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-gpu-power" className={LABEL_CLASS}>
                            Енергоспоживання (Вт)
                          </label>
                          <input
                            id="cc-gpu-power"
                            type="text"
                            inputMode="numeric"
                            aria-invalid={Boolean(fieldErrors.gpuBoardPowerW)}
                            aria-describedby={
                              fieldErrors.gpuBoardPowerW ? 'cc-gpu-power-error' : undefined
                            }
                            value={form.gpuBoardPowerW}
                            onChange={(e) =>
                              patchForm({ gpuBoardPowerW: e.target.value }, ['gpuBoardPowerW'])
                            }
                            onBlur={() => handleFieldBlur('gpuBoardPowerW')}
                            placeholder="285"
                            className={inputClass(Boolean(fieldErrors.gpuBoardPowerW))}
                          />
                          <FieldErrorText
                            id="cc-gpu-power-error"
                            message={fieldErrors.gpuBoardPowerW?.messageUk}
                          />
                        </div>
                      </div>

                      <div className="border-t border-[var(--border-subtle)] pt-3">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <span className={SUBGROUP_LABEL_CLASS}>Конектори живлення GPU</span>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
                            <input
                              type="checkbox"
                              checked={form.gpuConnectorsKnown}
                              onChange={(e) =>
                                patchForm({ gpuConnectorsKnown: e.target.checked })
                              }
                              className="accent-[var(--accent)]"
                            />
                            Відомо (порожньо = без дод. живлення)
                          </label>
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          {POWER_CONNECTOR_TYPES.map((conn) => {
                            const key = `gpuConn:${conn}`;
                            return (
                              <div key={conn} className="flex flex-col gap-1">
                                <label htmlFor={`cc-gpu-conn-${conn}`} className={LABEL_CLASS}>
                                  {CONNECTOR_LABELS[conn]}
                                </label>
                                <input
                                  id={`cc-gpu-conn-${conn}`}
                                  type="text"
                                  inputMode="numeric"
                                  aria-invalid={Boolean(fieldErrors[key])}
                                  aria-describedby={
                                    fieldErrors[key] ? `cc-gpu-conn-${conn}-error` : undefined
                                  }
                                  value={form.gpuConnectors[conn]}
                                  onChange={(e) =>
                                    patchForm(
                                      {
                                        gpuConnectorsKnown:
                                          e.target.value.trim().length > 0
                                            ? true
                                            : form.gpuConnectorsKnown,
                                        gpuConnectors: {
                                          ...form.gpuConnectors,
                                          [conn]: e.target.value,
                                        },
                                      },
                                      [key],
                                    )
                                  }
                                  onBlur={() => handleFieldBlur(key)}
                                  placeholder="—"
                                  className={inputClass(Boolean(fieldErrors[key]))}
                                />
                                <FieldErrorText
                                  id={`cc-gpu-conn-${conn}-error`}
                                  message={fieldErrors[key]?.messageUk}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {form.category === 'STORAGE' && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-st-iface" className={LABEL_CLASS}>
                          Інтерфейс підключення
                        </label>
                        <select
                          id="cc-st-iface"
                          value={form.storageInterface}
                          onChange={(e) =>
                            patchForm({
                              storageInterface: e.target.value as '' | StorageInterface,
                            })
                          }
                          className={inputClass()}
                        >
                          <option value="">Невідомо</option>
                          {STORAGE_INTERFACES.map((si) => (
                            <option key={si} value={si}>
                              {STORAGE_IFACE_LABELS[si]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-st-cap" className={LABEL_CLASS}>
                          Обсяг (ГБ)
                        </label>
                        <input
                          id="cc-st-cap"
                          type="text"
                          inputMode="numeric"
                          aria-invalid={Boolean(fieldErrors.storageCapacityGb)}
                          aria-describedby={
                            fieldErrors.storageCapacityGb ? 'cc-st-cap-error' : undefined
                          }
                          value={form.storageCapacityGb}
                          onChange={(e) =>
                            patchForm({ storageCapacityGb: e.target.value }, ['storageCapacityGb'])
                          }
                          onBlur={() => handleFieldBlur('storageCapacityGb')}
                          placeholder="2000"
                          className={inputClass(Boolean(fieldErrors.storageCapacityGb))}
                        />
                        <FieldErrorText
                          id="cc-st-cap-error"
                          message={fieldErrors.storageCapacityGb?.messageUk}
                        />
                      </div>
                    </div>
                  )}

                  {form.category === 'PSU' && (
                    <div className="flex flex-col gap-3.5">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-psu-watt" className={LABEL_CLASS}>
                            Потужність (Вт)
                          </label>
                          <input
                            id="cc-psu-watt"
                            type="text"
                            inputMode="numeric"
                            aria-invalid={Boolean(fieldErrors.psuWattage)}
                            aria-describedby={
                              fieldErrors.psuWattage ? 'cc-psu-watt-error' : undefined
                            }
                            value={form.psuWattage}
                            onChange={(e) =>
                              patchForm({ psuWattage: e.target.value }, ['psuWattage'])
                            }
                            onBlur={() => handleFieldBlur('psuWattage')}
                            placeholder="850"
                            className={inputClass(Boolean(fieldErrors.psuWattage))}
                          />
                          <FieldErrorText
                            id="cc-psu-watt-error"
                            message={fieldErrors.psuWattage?.messageUk}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-psu-ff" className={LABEL_CLASS}>
                            Форм-фактор БЖ
                          </label>
                          <select
                            id="cc-psu-ff"
                            value={form.psuFormFactor}
                            onChange={(e) =>
                              patchForm({
                                psuFormFactor: e.target.value as '' | PsuFormFactorEnum,
                              })
                            }
                            className={inputClass()}
                          >
                            <option value="">Невідомо</option>
                            {PSU_FORM_FACTORS.map((ff) => (
                              <option key={ff} value={ff}>
                                {PSU_FF_LABELS[ff]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-psu-eff" className={LABEL_CLASS}>
                            Сертифікат ККД
                          </label>
                          <input
                            id="cc-psu-eff"
                            type="text"
                            value={form.psuEfficiency}
                            onChange={(e) => patchForm({ psuEfficiency: e.target.value })}
                            placeholder="80+ Gold"
                            className={inputClass()}
                          />
                        </div>
                      </div>

                      <div className="border-t border-[var(--border-subtle)] pt-3">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <span className={SUBGROUP_LABEL_CLASS}>Конектори живлення БЖ</span>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
                            <input
                              type="checkbox"
                              checked={form.psuConnectorsKnown}
                              onChange={(e) =>
                                patchForm({ psuConnectorsKnown: e.target.checked })
                              }
                              className="accent-[var(--accent)]"
                            />
                            Відомо (порожньо = 0 PCIe)
                          </label>
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          {POWER_CONNECTOR_TYPES.map((conn) => {
                            const key = `psuConn:${conn}`;
                            return (
                              <div key={conn} className="flex flex-col gap-1">
                                <label htmlFor={`cc-psu-conn-${conn}`} className={LABEL_CLASS}>
                                  {CONNECTOR_LABELS[conn]}
                                </label>
                                <input
                                  id={`cc-psu-conn-${conn}`}
                                  type="text"
                                  inputMode="numeric"
                                  aria-invalid={Boolean(fieldErrors[key])}
                                  aria-describedby={
                                    fieldErrors[key] ? `cc-psu-conn-${conn}-error` : undefined
                                  }
                                  value={form.psuConnectors[conn]}
                                  onChange={(e) =>
                                    patchForm(
                                      {
                                        psuConnectorsKnown:
                                          e.target.value.trim().length > 0
                                            ? true
                                            : form.psuConnectorsKnown,
                                        psuConnectors: {
                                          ...form.psuConnectors,
                                          [conn]: e.target.value,
                                        },
                                      },
                                      [key],
                                    )
                                  }
                                  onBlur={() => handleFieldBlur(key)}
                                  placeholder="—"
                                  className={inputClass(Boolean(fieldErrors[key]))}
                                />
                                <FieldErrorText
                                  id={`cc-psu-conn-${conn}-error`}
                                  message={fieldErrors[key]?.messageUk}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {form.category === 'CASE' && (
                    <div className="flex flex-col gap-3.5">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-case-gpu" className={LABEL_CLASS}>
                            Макс. довжина GPU (мм)
                          </label>
                          <input
                            id="cc-case-gpu"
                            type="text"
                            inputMode="numeric"
                            aria-invalid={Boolean(fieldErrors.caseMaxGpuLengthMm)}
                            aria-describedby={
                              fieldErrors.caseMaxGpuLengthMm ? 'cc-case-gpu-error' : undefined
                            }
                            value={form.caseMaxGpuLengthMm}
                            onChange={(e) =>
                              patchForm({ caseMaxGpuLengthMm: e.target.value }, [
                                'caseMaxGpuLengthMm',
                              ])
                            }
                            onBlur={() => handleFieldBlur('caseMaxGpuLengthMm')}
                            placeholder="380"
                            className={inputClass(Boolean(fieldErrors.caseMaxGpuLengthMm))}
                          />
                          <FieldErrorText
                            id="cc-case-gpu-error"
                            message={fieldErrors.caseMaxGpuLengthMm?.messageUk}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="cc-case-cooler" className={LABEL_CLASS}>
                            Макс. висота кулера (мм)
                          </label>
                          <input
                            id="cc-case-cooler"
                            type="text"
                            inputMode="numeric"
                            aria-invalid={Boolean(fieldErrors.caseMaxCoolerHeightMm)}
                            aria-describedby={
                              fieldErrors.caseMaxCoolerHeightMm ? 'cc-case-cooler-error' : undefined
                            }
                            value={form.caseMaxCoolerHeightMm}
                            onChange={(e) =>
                              patchForm({ caseMaxCoolerHeightMm: e.target.value }, [
                                'caseMaxCoolerHeightMm',
                              ])
                            }
                            onBlur={() => handleFieldBlur('caseMaxCoolerHeightMm')}
                            placeholder="170"
                            className={inputClass(Boolean(fieldErrors.caseMaxCoolerHeightMm))}
                          />
                          <FieldErrorText
                            id="cc-case-cooler-error"
                            message={fieldErrors.caseMaxCoolerHeightMm?.messageUk}
                          />
                        </div>
                        <div className="flex flex-col gap-1.5 sm:col-span-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label htmlFor="cc-case-rads" className={LABEL_CLASS}>
                              Підтримувані радіатори СВО (мм, через кому)
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
                              <input
                                type="checkbox"
                                checked={form.caseRadiatorsKnown}
                                onChange={(e) =>
                                  patchForm({ caseRadiatorsKnown: e.target.checked })
                                }
                                className="accent-[var(--accent)]"
                              />
                              Відомо (порожньо = без кріплень СВО)
                            </label>
                          </div>
                          <input
                            id="cc-case-rads"
                            type="text"
                            aria-invalid={Boolean(fieldErrors.caseRadiatorSizesMm)}
                            aria-describedby={
                              fieldErrors.caseRadiatorSizesMm ? 'cc-case-rads-error' : undefined
                            }
                            value={form.caseRadiatorSizesMm}
                            onChange={(e) =>
                              patchForm(
                                {
                                  caseRadiatorSizesMm: e.target.value,
                                  caseRadiatorsKnown:
                                    e.target.value.trim().length > 0
                                      ? true
                                      : form.caseRadiatorsKnown,
                                },
                                ['caseRadiatorSizesMm'],
                              )
                            }
                            onBlur={() => handleFieldBlur('caseRadiatorSizesMm')}
                            placeholder="240, 280, 360"
                            className={inputClass(Boolean(fieldErrors.caseRadiatorSizesMm))}
                          />
                          <FieldErrorText
                            id="cc-case-rads-error"
                            message={fieldErrors.caseRadiatorSizesMm?.messageUk}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] pt-3 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                          <span className={LABEL_CLASS}>Форм-фактори плат</span>
                          <div className="flex flex-wrap gap-1.5">
                            {FORM_FACTORS.map((ff) => (
                              <label
                                key={ff}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[13px] transition-colors hover:border-[var(--border-strong)]"
                              >
                                <input
                                  type="checkbox"
                                  checked={form.caseMotherboardFormFactors.includes(ff)}
                                  onChange={() =>
                                    patchForm({
                                      caseMotherboardFormFactors: toggleInArray(
                                        form.caseMotherboardFormFactors,
                                        ff,
                                      ),
                                    })
                                  }
                                  className="accent-[var(--accent)]"
                                />
                                {FORM_FACTOR_LABELS[ff]}
                              </label>
                            ))}
                          </div>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <span className={LABEL_CLASS}>Форм-фактори БЖ</span>
                          <div className="flex flex-wrap gap-1.5">
                            {PSU_FORM_FACTORS.map((ff) => (
                              <label
                                key={ff}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[13px] transition-colors hover:border-[var(--border-strong)]"
                              >
                                <input
                                  type="checkbox"
                                  checked={form.casePsuFormFactors.includes(ff)}
                                  onChange={() =>
                                    patchForm({
                                      casePsuFormFactors: toggleInArray(form.casePsuFormFactors, ff),
                                    })
                                  }
                                  className="accent-[var(--accent)]"
                                />
                                {PSU_FF_LABELS[ff]}
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {form.category === 'COOLER' && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cooler-type" className={LABEL_CLASS}>
                          Тип охолодження
                        </label>
                        <select
                          id="cc-cooler-type"
                          value={form.coolerType}
                          onChange={(e) =>
                            patchForm({ coolerType: e.target.value as '' | 'AIR' | 'AIO' })
                          }
                          className={inputClass()}
                        >
                          <option value="">Невідомо</option>
                          <option value="AIR">AIR (повітряне)</option>
                          <option value="AIO">AIO (рідинне СВО)</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cooler-sockets" className={LABEL_CLASS}>
                          Сокети (через кому)
                        </label>
                        <input
                          id="cc-cooler-sockets"
                          type="text"
                          value={form.coolerSockets}
                          onChange={(e) => patchForm({ coolerSockets: e.target.value })}
                          placeholder="AM5, AM4, LGA1700"
                          className={inputClass()}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cooler-height" className={LABEL_CLASS}>
                          Висота (мм)
                        </label>
                        <input
                          id="cc-cooler-height"
                          type="text"
                          inputMode="numeric"
                          aria-invalid={Boolean(fieldErrors.coolerHeightMm)}
                          aria-describedby={
                            fieldErrors.coolerHeightMm ? 'cc-cooler-height-error' : undefined
                          }
                          value={form.coolerHeightMm}
                          onChange={(e) =>
                            patchForm({ coolerHeightMm: e.target.value }, ['coolerHeightMm'])
                          }
                          onBlur={() => handleFieldBlur('coolerHeightMm')}
                          placeholder="159"
                          className={inputClass(Boolean(fieldErrors.coolerHeightMm))}
                        />
                        <FieldErrorText
                          id="cc-cooler-height-error"
                          message={fieldErrors.coolerHeightMm?.messageUk}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cooler-rad" className={LABEL_CLASS}>
                          Розмір радіатора AIO (мм)
                        </label>
                        <input
                          id="cc-cooler-rad"
                          type="text"
                          inputMode="numeric"
                          aria-invalid={Boolean(fieldErrors.coolerRadiatorSizeMm)}
                          aria-describedby={
                            fieldErrors.coolerRadiatorSizeMm ? 'cc-cooler-rad-error' : undefined
                          }
                          value={form.coolerRadiatorSizeMm}
                          onChange={(e) =>
                            patchForm({ coolerRadiatorSizeMm: e.target.value }, [
                              'coolerRadiatorSizeMm',
                            ])
                          }
                          onBlur={() => handleFieldBlur('coolerRadiatorSizeMm')}
                          placeholder="240 або 360 (лише для AIO)"
                          className={inputClass(Boolean(fieldErrors.coolerRadiatorSizeMm))}
                        />
                        <FieldErrorText
                          id="cc-cooler-rad-error"
                          message={fieldErrors.coolerRadiatorSizeMm?.messageUk}
                        />
                      </div>
                    </div>
                  )}
                </fieldset>

                {/* Section 3: Verification & Provenance */}
                <fieldset className="forge-surface flex flex-col gap-3 p-4">
                  <legend className="sr-only">Верифікація та джерело</legend>
                  <div className={SECTION_HEADING_CLASS}>Верифікація та джерело</div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="cc-verification" className={LABEL_CLASS}>
                        Статус верифікації
                      </label>
                      <select
                        id="cc-verification"
                        value={form.verification}
                        onChange={(e) =>
                          patchForm(
                            { verification: e.target.value as 'UNVERIFIED' | 'VERIFIED' },
                            ['sourceUrl'],
                          )
                        }
                        className={inputClass()}
                      >
                        <option value="UNVERIFIED">UNVERIFIED (неперевірено)</option>
                        <option value="VERIFIED">VERIFIED (потрібен https URL)</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="cc-source-url" className={LABEL_CLASS}>
                        Джерело специфікацій (https://)
                        {form.verification === 'VERIFIED' ? ' *' : ''}
                      </label>
                      <input
                        id="cc-source-url"
                        type="url"
                        aria-invalid={Boolean(fieldErrors.sourceUrl)}
                        aria-describedby={
                          fieldErrors.sourceUrl
                            ? 'cc-source-url-error'
                            : form.verification === 'VERIFIED'
                              ? 'cc-source-url-hint'
                              : undefined
                        }
                        value={form.sourceUrl}
                        onChange={(e) => patchForm({ sourceUrl: e.target.value }, ['sourceUrl'])}
                        onBlur={() => handleFieldBlur('sourceUrl')}
                        placeholder="https://manufacturer.example/spec"
                        className={inputClass(Boolean(fieldErrors.sourceUrl))}
                      />
                      <FieldErrorText
                        id="cc-source-url-error"
                        message={fieldErrors.sourceUrl?.messageUk}
                      />
                      {!fieldErrors.sourceUrl && form.verification === 'VERIFIED' && (
                        <p id="cc-source-url-hint" className="text-[12px] text-amber-200">
                          Для статусу «Перевірено» обов’язково вкажіть посилання на офіційну
                          специфікацію.
                        </p>
                      )}
                    </div>
                  </div>
                </fieldset>
              </form>
            ))}
        </div>

        {/* Sticky Footer — always visible at 1120×760 and 1440×900 */}
        {!pendingRefresh && (
          <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--bg-elevated)_96%,transparent)] px-5 py-3.5">
            {modal.type === 'delete' && (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="forge-btn forge-pressable"
                >
                  Скасувати
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirmDelete()}
                  className="forge-btn forge-pressable !border-red-400/45 !bg-red-500/18 !text-red-100 hover:!bg-red-500/28"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Підтвердити видалення</span>
                </button>
              </>
            )}

            {modal.type === 'import-export' && (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="forge-btn forge-pressable"
                >
                  Закрити
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleRunImport()}
                  className="forge-btn forge-btn-accent forge-pressable"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Імпортувати ({importMode})</span>
                </button>
              </>
            )}

            {(modal.type === 'create' || modal.type === 'edit') && editLoadFailed && (
              <button type="button" onClick={onClose} className="forge-btn forge-pressable">
                Закрити
              </button>
            )}

            {showFormBody && (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="forge-btn forge-pressable"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  form={FORM_ID}
                  disabled={submitting}
                  className="forge-btn forge-btn-accent forge-pressable"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{submitting ? 'Збереження…' : 'Зберегти'}</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
