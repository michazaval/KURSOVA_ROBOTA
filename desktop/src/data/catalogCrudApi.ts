import type {
  ComponentCategory,
  StorageInterface,
  VerificationStatus,
} from '../types/domain';

/**
 * FR02 Catalog CRUD, atomic JSON import (`ADD_ONLY | UPSERT`) and export client
 * aligned 1-to-1 with Java `CatalogController.java`, `Component.java`, and RFC 9457 `ApiExceptionHandler.java`.
 */

export type CatalogImportMode = 'ADD_ONLY' | 'UPSERT';
export type PowerConnectorType = 'PCIE_6PIN' | 'PCIE_8PIN' | 'PCIE_12V_2X6';
export type MotherboardFormFactor = 'E_ATX' | 'ATX' | 'MICRO_ATX' | 'MINI_ITX';
export type MemoryTypeEnum = 'DDR3' | 'DDR4' | 'DDR5';
export type PsuFormFactorEnum = 'ATX' | 'SFX' | 'SFX_L';
export type CoolerTypeEnum = 'AIR' | 'AIO';
export type TriBool = 'unknown' | 'true' | 'false';

export const POWER_CONNECTOR_TYPES: PowerConnectorType[] = [
  'PCIE_6PIN',
  'PCIE_8PIN',
  'PCIE_12V_2X6',
];
export const FORM_FACTORS: MotherboardFormFactor[] = ['E_ATX', 'ATX', 'MICRO_ATX', 'MINI_ITX'];
export const MEMORY_TYPES: MemoryTypeEnum[] = ['DDR5', 'DDR4', 'DDR3'];
export const PSU_FORM_FACTORS: PsuFormFactorEnum[] = ['ATX', 'SFX', 'SFX_L'];
export const STORAGE_INTERFACES: StorageInterface[] = ['NVME_M2', 'SATA_M2', 'SATA_25', 'SATA_35'];

export const MAX_CATALOG_JSON_BYTES = 16 * 1024 * 1024;

export interface CatalogApiError {
  ok: false;
  status: number;
  code: string;
  detail: string;
  messageUk: string;
}

export type CatalogApiResult<T> = ({ ok: true } & T) | CatalogApiError;

export interface CatalogComponentFormState {
  category: ComponentCategory;
  id: string;
  name: string;
  manufacturer: string;
  mpn: string;
  verification: VerificationStatus;
  sourceUrl: string;

  // CPU
  cpuSocket: string;
  cpuCores: string;
  cpuThreads: string;
  cpuBoostClockGhz: string;
  cpuTdpW: string;
  cpuMaxPowerW: string;
  cpuMemoryTypes: MemoryTypeEnum[];
  cpuIntegratedGraphics: TriBool;
  cpuBoxCoolerIncluded: TriBool;

  // MOTHERBOARD
  mbSocket: string;
  mbChipset: string;
  mbFormFactor: '' | MotherboardFormFactor;
  mbMemoryType: '' | MemoryTypeEnum;
  mbMemorySlots: string;
  mbMaxMemoryGb: string;
  mbM2Slots: string;
  mbSataPorts: string;
  mbM2SataSlots: string;
  mbSupportedCpuKnown: boolean;
  mbSupportedCpuIds: string;

  // MEMORY
  memType: '' | MemoryTypeEnum;
  memModules: string;
  memCapacityPerModuleGb: string;
  memSpeedMts: string;

  // GPU
  gpuChip: string;
  gpuVramGb: string;
  gpuLengthMm: string;
  gpuBoardPowerW: string;
  gpuConnectorsKnown: boolean;
  gpuConnectors: Record<PowerConnectorType, string>;

  // STORAGE
  storageInterface: '' | StorageInterface;
  storageCapacityGb: string;

  // PSU
  psuWattage: string;
  psuFormFactor: '' | PsuFormFactorEnum;
  psuEfficiency: string;
  psuConnectorsKnown: boolean;
  psuConnectors: Record<PowerConnectorType, string>;

  // CASE
  caseMotherboardFormFactors: MotherboardFormFactor[];
  casePsuFormFactors: PsuFormFactorEnum[];
  caseMaxGpuLengthMm: string;
  caseMaxCoolerHeightMm: string;
  caseRadiatorsKnown: boolean;
  caseRadiatorSizesMm: string;

  // COOLER
  coolerType: '' | CoolerTypeEnum;
  coolerSockets: string;
  coolerHeightMm: string;
  coolerRadiatorSizeMm: string;
}

const PROBLEM_CODE_LABELS_UK: Record<string, string> = {
  validation: 'Помилка валідації полів',
  'invalid-document': 'Некоректний документ каталогу',
  'malformed-request': 'Некоректний формат JSON-запиту',
  'duplicate-id': 'Компонент із таким ID уже існує',
  'not-found': 'Компонент не знайдено у каталозі',
  'payload-too-large': 'Файл перевищує ліміт 16 МБ',
  'unsupported-media-type': 'Непідтримуваний тип вмісту',
  storage: 'Помилка локального сховища',
  'bridge-rejected': 'Запит відхилено захистом IPC',
  'java-unavailable': 'Локальний Java API недоступний',
};

export function parseProblemDetail(
  status: number,
  bodyText: string,
  fallbackUk: string,
): CatalogApiError {
  let code = `http-${status}`;
  let detail = '';

  if (bodyText.trim().length > 0) {
    try {
      const parsed = JSON.parse(bodyText) as Record<string, unknown>;
      if (typeof parsed.code === 'string' && parsed.code.trim().length > 0) {
        code = parsed.code.trim();
      }
      if (typeof parsed.detail === 'string' && parsed.detail.trim().length > 0) {
        detail = parsed.detail.trim();
      } else if (typeof parsed.title === 'string' && parsed.title.trim().length > 0) {
        detail = parsed.title.trim();
      }
    } catch {
      // Non-JSON error body
    }
  }

  const prefix = PROBLEM_CODE_LABELS_UK[code] ?? fallbackUk;
  const messageUk = detail ? `${prefix}: ${detail}` : `${prefix} (HTTP ${status})`;
  return { ok: false, status, code, detail: detail || fallbackUk, messageUk };
}

async function callBridge(req: {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  body?: string;
  contentType?: string;
}): Promise<{ ok: true; status: number; body: string } | CatalogApiError> {
  const apiRequest = typeof window !== 'undefined' ? window.forgeBridge?.apiRequest : undefined;
  if (!apiRequest) {
    const messageUk = 'Міст Electron (forgeBridge) недоступний — запустіть FORGE через Electron.';
    return {
      ok: false,
      status: 503,
      code: 'java-unavailable',
      detail: messageUk,
      messageUk,
    };
  }
  try {
    const res = await apiRequest({
      method: req.method,
      path: req.path,
      body: req.body,
      contentType: req.contentType ?? (req.body !== undefined ? 'application/json' : undefined),
    });
    if (res.status < 200 || res.status >= 300) {
      return parseProblemDetail(
        res.status,
        res.body,
        `Помилка локального Java API (HTTP ${res.status})`,
      );
    }
    return { ok: true, status: res.status, body: res.body };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: 'bridge-error',
      detail: err instanceof Error ? err.message : String(err),
      messageUk: 'Збій обміну з локальним сервісом Java Core.',
    };
  }
}

export function createEmptyComponentForm(category: ComponentCategory): CatalogComponentFormState {
  return {
    category,
    id: '',
    name: '',
    manufacturer: '',
    mpn: '',
    verification: 'UNVERIFIED',
    sourceUrl: '',

    cpuSocket: '',
    cpuCores: '',
    cpuThreads: '',
    cpuBoostClockGhz: '',
    cpuTdpW: '',
    cpuMaxPowerW: '',
    cpuMemoryTypes: [],
    cpuIntegratedGraphics: 'unknown',
    cpuBoxCoolerIncluded: 'unknown',

    mbSocket: '',
    mbChipset: '',
    mbFormFactor: '',
    mbMemoryType: '',
    mbMemorySlots: '',
    mbMaxMemoryGb: '',
    mbM2Slots: '',
    mbSataPorts: '',
    mbM2SataSlots: '',
    mbSupportedCpuKnown: false,
    mbSupportedCpuIds: '',

    memType: '',
    memModules: '',
    memCapacityPerModuleGb: '',
    memSpeedMts: '',

    gpuChip: '',
    gpuVramGb: '',
    gpuLengthMm: '',
    gpuBoardPowerW: '',
    gpuConnectorsKnown: false,
    gpuConnectors: { PCIE_6PIN: '', PCIE_8PIN: '', PCIE_12V_2X6: '' },

    storageInterface: '',
    storageCapacityGb: '',

    psuWattage: '',
    psuFormFactor: '',
    psuEfficiency: '',
    psuConnectorsKnown: false,
    psuConnectors: { PCIE_6PIN: '', PCIE_8PIN: '', PCIE_12V_2X6: '' },

    caseMotherboardFormFactors: [],
    casePsuFormFactors: [],
    caseMaxGpuLengthMm: '',
    caseMaxCoolerHeightMm: '',
    caseRadiatorsKnown: false,
    caseRadiatorSizesMm: '',

    coolerType: '',
    coolerSockets: '',
    coolerHeightMm: '',
    coolerRadiatorSizeMm: '',
  };
}

function strVal(v: unknown): string {
  return typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
}

function triBoolVal(v: unknown): TriBool {
  if (v === true) return 'true';
  if (v === false) return 'false';
  return 'unknown';
}

function connectorMapToForm(raw: unknown): Record<PowerConnectorType, string> {
  const out: Record<PowerConnectorType, string> = {
    PCIE_6PIN: '',
    PCIE_8PIN: '',
    PCIE_12V_2X6: '',
  };
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    for (const k of POWER_CONNECTOR_TYPES) {
      if (typeof obj[k] === 'number' && Number.isFinite(obj[k])) {
        out[k] = String(obj[k]);
      }
    }
  }
  return out;
}

/**
 * Hydrates the typed form state from an authoritative raw Java component JSON object
 * (`GET /api/v1/catalog/components/{id}`), preserving every typed attribute without loss.
 */
export function rawJavaComponentToForm(raw: Record<string, unknown>): CatalogComponentFormState {
  const cat = (typeof raw.category === 'string' ? raw.category : 'CPU') as ComponentCategory;
  const form = createEmptyComponentForm(cat);
  form.id = strVal(raw.id);
  form.name = strVal(raw.name);
  form.manufacturer = strVal(raw.manufacturer);
  form.mpn = strVal(raw.mpn);
  form.verification = raw.verification === 'VERIFIED' ? 'VERIFIED' : 'UNVERIFIED';
  form.sourceUrl = strVal(raw.sourceUrl);

  switch (cat) {
    case 'CPU':
      form.cpuSocket = strVal(raw.socket);
      form.cpuCores = strVal(raw.cores);
      form.cpuThreads = strVal(raw.threads);
      form.cpuBoostClockGhz = strVal(raw.boostClockGhz);
      form.cpuTdpW = strVal(raw.tdpW);
      form.cpuMaxPowerW = strVal(raw.maxPowerW);
      if (Array.isArray(raw.memoryTypes)) {
        form.cpuMemoryTypes = raw.memoryTypes.filter((x): x is MemoryTypeEnum =>
          MEMORY_TYPES.includes(x as MemoryTypeEnum),
        );
      }
      form.cpuIntegratedGraphics = triBoolVal(raw.integratedGraphics);
      form.cpuBoxCoolerIncluded = triBoolVal(raw.boxCoolerIncluded);
      break;
    case 'MOTHERBOARD':
      form.mbSocket = strVal(raw.socket);
      form.mbChipset = strVal(raw.chipset);
      if (FORM_FACTORS.includes(raw.formFactor as MotherboardFormFactor)) {
        form.mbFormFactor = raw.formFactor as MotherboardFormFactor;
      }
      if (MEMORY_TYPES.includes(raw.memoryType as MemoryTypeEnum)) {
        form.mbMemoryType = raw.memoryType as MemoryTypeEnum;
      }
      form.mbMemorySlots = strVal(raw.memorySlots);
      form.mbMaxMemoryGb = strVal(raw.maxMemoryGb);
      form.mbM2Slots = strVal(raw.m2Slots);
      form.mbSataPorts = strVal(raw.sataPorts);
      form.mbM2SataSlots = strVal(raw.m2SataSlots);
      if (Array.isArray(raw.supportedCpuIds)) {
        form.mbSupportedCpuKnown = true;
        form.mbSupportedCpuIds = raw.supportedCpuIds
          .filter((x): x is string => typeof x === 'string')
          .join(', ');
      }
      break;
    case 'MEMORY':
      if (MEMORY_TYPES.includes(raw.memoryType as MemoryTypeEnum)) {
        form.memType = raw.memoryType as MemoryTypeEnum;
      }
      form.memModules = strVal(raw.modules);
      form.memCapacityPerModuleGb = strVal(raw.capacityPerModuleGb);
      form.memSpeedMts = strVal(raw.speedMts);
      break;
    case 'GPU':
      form.gpuChip = strVal(raw.gpuChip);
      form.gpuVramGb = strVal(raw.vramGb);
      form.gpuLengthMm = strVal(raw.lengthMm);
      form.gpuBoardPowerW = strVal(raw.boardPowerW);
      if (raw.powerConnectors && typeof raw.powerConnectors === 'object' && !Array.isArray(raw.powerConnectors)) {
        form.gpuConnectorsKnown = true;
      }
      form.gpuConnectors = connectorMapToForm(raw.powerConnectors);
      break;
    case 'STORAGE':
      if (STORAGE_INTERFACES.includes(raw.storageInterface as StorageInterface)) {
        form.storageInterface = raw.storageInterface as StorageInterface;
      }
      form.storageCapacityGb = strVal(raw.capacityGb);
      break;
    case 'PSU':
      form.psuWattage = strVal(raw.wattage);
      if (PSU_FORM_FACTORS.includes(raw.formFactor as PsuFormFactorEnum)) {
        form.psuFormFactor = raw.formFactor as PsuFormFactorEnum;
      }
      form.psuEfficiency = strVal(raw.efficiency);
      if (raw.connectors && typeof raw.connectors === 'object' && !Array.isArray(raw.connectors)) {
        form.psuConnectorsKnown = true;
      }
      form.psuConnectors = connectorMapToForm(raw.connectors);
      break;
    case 'CASE':
      if (Array.isArray(raw.motherboardFormFactors)) {
        form.caseMotherboardFormFactors = raw.motherboardFormFactors.filter(
          (x): x is MotherboardFormFactor => FORM_FACTORS.includes(x as MotherboardFormFactor),
        );
      }
      if (Array.isArray(raw.psuFormFactors)) {
        form.casePsuFormFactors = raw.psuFormFactors.filter((x): x is PsuFormFactorEnum =>
          PSU_FORM_FACTORS.includes(x as PsuFormFactorEnum),
        );
      }
      form.caseMaxGpuLengthMm = strVal(raw.maxGpuLengthMm);
      form.caseMaxCoolerHeightMm = strVal(raw.maxCoolerHeightMm);
      if (Array.isArray(raw.radiatorSizesMm)) {
        form.caseRadiatorsKnown = true;
        form.caseRadiatorSizesMm = raw.radiatorSizesMm
          .filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
          .join(', ');
      }
      break;
    case 'COOLER':
      if (raw.coolerType === 'AIR' || raw.coolerType === 'AIO') {
        form.coolerType = raw.coolerType;
      }
      if (Array.isArray(raw.sockets)) {
        form.coolerSockets = raw.sockets
          .filter((x): x is string => typeof x === 'string')
          .join(', ');
      }
      form.coolerHeightMm = strVal(raw.heightMm);
      form.coolerRadiatorSizeMm = strVal(raw.radiatorSizeMm);
      break;
  }
  return form;
}

function parseOptionalInt(
  raw: string,
  fieldLabelUk: string,
): { ok: true; value: number | undefined } | { ok: false; errorUk: string } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: true, value: undefined };
  if (!/^-?\d+$/.test(trimmed)) {
    return {
      ok: false,
      errorUk: `Поле «${fieldLabelUk}» має бути цілим числом (отримано «${trimmed}»).`,
    };
  }
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n)) {
    return { ok: false, errorUk: `Поле «${fieldLabelUk}» виходить за межі цілих чисел.` };
  }
  return { ok: true, value: n };
}

function parseOptionalFloat(
  raw: string,
  fieldLabelUk: string,
): { ok: true; value: number | undefined } | { ok: false; errorUk: string } {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed.length === 0) return { ok: true, value: undefined };
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return {
      ok: false,
      errorUk: `Поле «${fieldLabelUk}» має бути числом (отримано «${raw.trim()}»).`,
    };
  }
  const n = Number(trimmed);
  if (!Number.isFinite(n)) {
    return { ok: false, errorUk: `Некоректне число у полі «${fieldLabelUk}».` };
  }
  return { ok: true, value: n };
}

function parseConnectorMap(
  raw: Record<PowerConnectorType, string>,
  labelPrefixUk: string,
  knownWhenEmpty: boolean,
): { ok: true; value: Partial<Record<PowerConnectorType, number>> | undefined } | { ok: false; errorUk: string } {
  const map: Partial<Record<PowerConnectorType, number>> = {};
  let hasAny = false;
  for (const k of POWER_CONNECTOR_TYPES) {
    const parsed = parseOptionalInt(raw[k] ?? '', `${labelPrefixUk} (${k})`);
    if (!parsed.ok) return parsed;
    if (parsed.value !== undefined) {
      map[k] = parsed.value;
      hasAny = true;
    }
  }
  return { ok: true, value: hasAny || knownWhenEmpty ? map : undefined };
}

function parseCsvList(raw: string): string[] | undefined {
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return parts.length > 0 ? parts : undefined;
}

/**
 * Serializes form inputs into a strict Java `Component` JSON payload matching `Component.java`
 * and its 8 concrete subclasses. Omitted fields stay omitted (= unknown).
 * Numeric/enum/cross-field bounds (e.g. `VERIFIED` without `sourceUrl`, `threads < cores`,
 * `AIR` with `radiatorSizeMm`, duplicate IDs) are sent as strict JSON types so Java returns
 * authoritative RFC 9457 `code` + `detail` errors inline.
 */
export function buildJavaComponentPayload(
  form: CatalogComponentFormState,
): { ok: true; payload: Record<string, unknown> } | { ok: false; errorUk: string } {
  const payload: Record<string, unknown> = {
    category: form.category,
    id: form.id.trim(),
    name: form.name.trim(),
    manufacturer: form.manufacturer.trim(),
    verification: form.verification,
  };
  if (form.mpn.trim().length > 0) payload.mpn = form.mpn.trim();
  if (form.sourceUrl.trim().length > 0) payload.sourceUrl = form.sourceUrl.trim();

  const setInt = (key: string, raw: string, labelUk: string): string | null => {
    const r = parseOptionalInt(raw, labelUk);
    if (!r.ok) return r.errorUk;
    if (r.value !== undefined) payload[key] = r.value;
    return null;
  };

  switch (form.category) {
    case 'CPU': {
      if (form.cpuSocket.trim()) payload.socket = form.cpuSocket.trim();
      const err =
        setInt('cores', form.cpuCores, 'Ядра') ??
        setInt('threads', form.cpuThreads, 'Потоки') ??
        setInt('tdpW', form.cpuTdpW, 'TDP (Вт)') ??
        setInt('maxPowerW', form.cpuMaxPowerW, 'Макс. споживання PPT/PL2 (Вт)');
      if (err) return { ok: false, errorUk: err };
      const boost = parseOptionalFloat(form.cpuBoostClockGhz, 'Boost-частота (ГГц)');
      if (!boost.ok) return boost;
      if (boost.value !== undefined) payload.boostClockGhz = boost.value;
      if (form.cpuMemoryTypes.length > 0) payload.memoryTypes = form.cpuMemoryTypes;
      if (form.cpuIntegratedGraphics !== 'unknown') {
        payload.integratedGraphics = form.cpuIntegratedGraphics === 'true';
      }
      if (form.cpuBoxCoolerIncluded !== 'unknown') {
        payload.boxCoolerIncluded = form.cpuBoxCoolerIncluded === 'true';
      }
      break;
    }
    case 'MOTHERBOARD': {
      if (form.mbSocket.trim()) payload.socket = form.mbSocket.trim();
      if (form.mbChipset.trim()) payload.chipset = form.mbChipset.trim();
      if (form.mbFormFactor) payload.formFactor = form.mbFormFactor;
      if (form.mbMemoryType) payload.memoryType = form.mbMemoryType;
      const err =
        setInt('memorySlots', form.mbMemorySlots, 'Слоти ОЗП (шт)') ??
        setInt('maxMemoryGb', form.mbMaxMemoryGb, 'Макс. ОЗП (ГБ)') ??
        setInt('m2Slots', form.mbM2Slots, 'Слоти M.2 (шт)') ??
        setInt('sataPorts', form.mbSataPorts, 'Порти SATA (шт)') ??
        setInt('m2SataSlots', form.mbM2SataSlots, 'M.2 з підтримкою SATA (шт)');
      if (err) return { ok: false, errorUk: err };
      const cpuIds = parseCsvList(form.mbSupportedCpuIds);
      if (cpuIds) payload.supportedCpuIds = cpuIds;
      else if (form.mbSupportedCpuKnown) payload.supportedCpuIds = [];
      break;
    }
    case 'MEMORY': {
      if (form.memType) payload.memoryType = form.memType;
      const err =
        setInt('modules', form.memModules, 'Кількість модулів (шт)') ??
        setInt('capacityPerModuleGb', form.memCapacityPerModuleGb, 'Обсяг 1 модуля (ГБ)') ??
        setInt('speedMts', form.memSpeedMts, 'Швидкість (MT/s)');
      if (err) return { ok: false, errorUk: err };
      break;
    }
    case 'GPU': {
      if (form.gpuChip.trim()) payload.gpuChip = form.gpuChip.trim();
      const err =
        setInt('vramGb', form.gpuVramGb, 'VRAM (ГБ)') ??
        setInt('lengthMm', form.gpuLengthMm, 'Довжина (мм)') ??
        setInt('boardPowerW', form.gpuBoardPowerW, 'Енергоспоживання (Вт)');
      if (err) return { ok: false, errorUk: err };
      const conns = parseConnectorMap(
        form.gpuConnectors,
        'Конектори живлення GPU',
        form.gpuConnectorsKnown,
      );
      if (!conns.ok) return conns;
      if (conns.value !== undefined) payload.powerConnectors = conns.value;
      break;
    }
    case 'STORAGE': {
      if (form.storageInterface) payload.storageInterface = form.storageInterface;
      const err = setInt('capacityGb', form.storageCapacityGb, 'Обсяг (ГБ)');
      if (err) return { ok: false, errorUk: err };
      break;
    }
    case 'PSU': {
      const err = setInt('wattage', form.psuWattage, 'Потужність (Вт)');
      if (err) return { ok: false, errorUk: err };
      if (form.psuFormFactor) payload.formFactor = form.psuFormFactor;
      if (form.psuEfficiency.trim()) payload.efficiency = form.psuEfficiency.trim();
      const conns = parseConnectorMap(
        form.psuConnectors,
        'Конектори БЖ',
        form.psuConnectorsKnown,
      );
      if (!conns.ok) return conns;
      if (conns.value !== undefined) payload.connectors = conns.value;
      break;
    }
    case 'CASE': {
      if (form.caseMotherboardFormFactors.length > 0) {
        payload.motherboardFormFactors = form.caseMotherboardFormFactors;
      }
      if (form.casePsuFormFactors.length > 0) {
        payload.psuFormFactors = form.casePsuFormFactors;
      }
      const err =
        setInt('maxGpuLengthMm', form.caseMaxGpuLengthMm, 'Макс. довжина GPU (мм)') ??
        setInt('maxCoolerHeightMm', form.caseMaxCoolerHeightMm, 'Макс. висота кулера (мм)');
      if (err) return { ok: false, errorUk: err };
      const radTokens = parseCsvList(form.caseRadiatorSizesMm);
      if (radTokens) {
        const nums: number[] = [];
        for (const tok of radTokens) {
          const parsed = parseOptionalInt(tok, 'Розміри радіаторів (мм)');
          if (!parsed.ok || parsed.value === undefined) {
            return {
              ok: false,
              errorUk: `Поле «Розміри радіаторів (мм)» має містити цілі числа через кому (напр. 240, 360).`,
            };
          }
          nums.push(parsed.value);
        }
        payload.radiatorSizesMm = nums;
      } else if (form.caseRadiatorsKnown) {
        payload.radiatorSizesMm = [];
      }
      break;
    }
    case 'COOLER': {
      if (form.coolerType) payload.coolerType = form.coolerType;
      const sockets = parseCsvList(form.coolerSockets);
      if (sockets) payload.sockets = sockets;
      const err =
        setInt('heightMm', form.coolerHeightMm, 'Висота (мм)') ??
        setInt('radiatorSizeMm', form.coolerRadiatorSizeMm, 'Розмір радіатора (мм)');
      if (err) return { ok: false, errorUk: err };
      break;
    }
  }

  return { ok: true, payload };
}

export async function fetchRawJavaComponent(
  id: string,
): Promise<CatalogApiResult<{ component: Record<string, unknown> }>> {
  const res = await callBridge({
    method: 'GET',
    path: `/api/v1/catalog/components/${encodeURIComponent(id)}`,
  });
  if (!res.ok) return res;
  try {
    const parsed = JSON.parse(res.body) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      const messageUk = 'Отримано некоректний формат компонента від Java API.';
      return {
        ok: false,
        status: 500,
        code: 'invalid-response',
        detail: messageUk,
        messageUk,
      };
    }
    return { ok: true, component: parsed as Record<string, unknown> };
  } catch {
    const messageUk = 'Не вдалося розібрати JSON компонента від Java API.';
    return {
      ok: false,
      status: 500,
      code: 'invalid-response',
      detail: messageUk,
      messageUk,
    };
  }
}

export async function createJavaCatalogComponent(
  payload: Record<string, unknown>,
): Promise<CatalogApiResult<{ component: Record<string, unknown> }>> {
  const res = await callBridge({
    method: 'POST',
    path: '/api/v1/catalog/components',
    body: JSON.stringify(payload),
    contentType: 'application/json',
  });
  if (!res.ok) return res;
  try {
    return { ok: true, component: JSON.parse(res.body) as Record<string, unknown> };
  } catch {
    return { ok: true, component: payload };
  }
}

export async function updateJavaCatalogComponent(
  id: string,
  payload: Record<string, unknown>,
): Promise<CatalogApiResult<{ component: Record<string, unknown> }>> {
  const res = await callBridge({
    method: 'PUT',
    path: `/api/v1/catalog/components/${encodeURIComponent(id)}`,
    body: JSON.stringify(payload),
    contentType: 'application/json',
  });
  if (!res.ok) return res;
  try {
    return { ok: true, component: JSON.parse(res.body) as Record<string, unknown> };
  } catch {
    return { ok: true, component: payload };
  }
}

export async function deleteJavaCatalogComponent(id: string): Promise<CatalogApiResult<object>> {
  const res = await callBridge({
    method: 'DELETE',
    path: `/api/v1/catalog/components/${encodeURIComponent(id)}`,
  });
  if (!res.ok) return res;
  return { ok: true };
}

export async function importJavaCatalogJson(
  rawJson: string,
  mode: CatalogImportMode,
): Promise<CatalogApiResult<{ imported: number; catalogSize: number }>> {
  if (rawJson.trim().length === 0) {
    const messageUk = 'Порожній JSON-документ каталогу.';
    return {
      ok: false,
      status: 400,
      code: 'invalid-document',
      detail: messageUk,
      messageUk,
    };
  }
  const bytes = new TextEncoder().encode(rawJson).byteLength;
  if (bytes > MAX_CATALOG_JSON_BYTES) {
    const messageUk = 'Файл перевищує максимальний розмір 16 МБ.';
    return {
      ok: false,
      status: 413,
      code: 'payload-too-large',
      detail: messageUk,
      messageUk,
    };
  }
  const res = await callBridge({
    method: 'POST',
    path: `/api/v1/catalog/import?mode=${mode}`,
    body: rawJson,
    contentType: 'application/json',
  });
  if (!res.ok) return res;
  try {
    const parsed = JSON.parse(res.body) as { imported?: unknown; catalogSize?: unknown };
    return {
      ok: true,
      imported: typeof parsed.imported === 'number' ? parsed.imported : 0,
      catalogSize: typeof parsed.catalogSize === 'number' ? parsed.catalogSize : 0,
    };
  } catch {
    return { ok: true, imported: 0, catalogSize: 0 };
  }
}

export async function exportJavaCatalogJson(): Promise<
  CatalogApiResult<{ json: string; count: number }>
> {
  const res = await callBridge({
    method: 'GET',
    path: '/api/v1/catalog/export',
  });
  if (!res.ok) return res;
  try {
    const parsed = JSON.parse(res.body) as { components?: unknown };
    const count = Array.isArray(parsed.components) ? parsed.components.length : 0;
    return { ok: true, json: JSON.stringify(parsed, null, 2), count };
  } catch {
    const messageUk = 'Отримано пошкоджений JSON під час експорту каталогу.';
    return {
      ok: false,
      status: 500,
      code: 'invalid-response',
      detail: messageUk,
      messageUk,
    };
  }
}
