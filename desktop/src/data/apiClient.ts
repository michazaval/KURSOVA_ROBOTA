import type {
  BuildEntryDto,
  BuildSlots,
  BuildValidationDto,
  ComponentCategory,
  ComponentDto,
  ComponentSpecs,
  DiagnosticIssueDto,
  LocalPriceRecord,
  ModelArchetype3D,
  PCBuildDto,
  RecommendationPurpose,
  RecommendationResultDto,
  RuleSeverity,
  StorageInterface,
} from '../types/domain';
import { CATEGORY_META, CATEGORY_ORDER } from '../types/domain';
import type { CatalogFilters } from '../types/ui';

/**
 * Pure offline local Java `desktop-api` client aligned 1-to-1 with Claude PR #6 (`docs/api/CONTRACT.md`
 * & `openapi.json`), PR #21 (`window.forgeBridge.apiRequest`), and PRD v1.2 (zero external network calls,
 * zero DEMO_FIXTURE fallback in release).
 */

const VALID_CATEGORIES = new Set<string>(CATEGORY_ORDER);
const VALID_SEVERITIES = new Set<string>([
  'PASS',
  'CONFLICT',
  'WARNING',
  'UNKNOWN',
  'NOT_APPLICABLE',
]);
const VALID_FRESHNESS = new Set<string>(['LOCAL', 'LIVE', 'STALE', 'UNAVAILABLE']);

export interface BridgeApiRequest {
  method: string;
  path: string;
  body?: string;
  contentType?: string;
}

export interface BridgeApiResponse {
  status: number;
  contentType: string | null;
  body: string;
}

declare global {
  interface Window {
    forgeBridge?: {
      apiRequest?: (req: BridgeApiRequest) => Promise<BridgeApiResponse>;
      openExternalUrl: (url: string) => Promise<{ ok: boolean; reason?: string }>;
      platform: string;
    };
  }
}

interface NormalizedApiResponse {
  ok: boolean;
  status: number;
  bodyText: string;
  contentType: string | null;
}

async function invokeJavaBridge(req: {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  contentType?: string;
}): Promise<NormalizedApiResponse | null> {
  const apiRequest = typeof window !== 'undefined' ? window.forgeBridge?.apiRequest : undefined;
  if (!apiRequest) return null;
  const serializedBody =
    req.body === undefined
      ? undefined
      : typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body);
  const res = await apiRequest({
    method: req.method,
    path: req.path,
    body: serializedBody,
    contentType: req.contentType ?? (serializedBody !== undefined ? 'application/json' : undefined),
  });
  return {
    ok: res.status >= 200 && res.status < 300,
    status: res.status,
    bodyText: res.body,
    contentType: res.contentType,
  };
}

/**
 * Builds query string strictly aligned with Claude PR #6 (`openapi.json` & `Component.putSpecs()`):
 * `GET /api/v1/catalog/components?q=&category=&range=attr:min:max&eq=attr:value&sort=&desc=&compatibleWith=`
 */
export function buildCatalogSearchQuery(filters: CatalogFilters, buildId?: string): string {
  const params = new URLSearchParams();
  params.set('category', filters.category);
  if (filters.query.trim().length > 0) {
    params.set('q', filters.query.trim());
  }
  if (filters.category === 'CPU' || filters.category === 'MOTHERBOARD') {
    if (filters.socketFilter !== 'ALL') params.append('eq', `socket:${filters.socketFilter}`);
  }
  if (filters.category === 'CPU' && filters.maxTdpW !== null) {
    params.append('range', `tdpW::${filters.maxTdpW}`);
  }
  if (filters.category === 'MOTHERBOARD' && filters.minM2Slots !== null) {
    params.append('range', `m2Slots:${filters.minM2Slots}:`);
  }
  if (filters.category === 'GPU') {
    if (filters.maxLengthMm !== null) params.append('range', `lengthMm::${filters.maxLengthMm}`);
    if (filters.minVramGb !== null) params.append('range', `vramGb:${filters.minVramGb}:`);
  }
  if (filters.category === 'MEMORY') {
    if (filters.memoryTypeFilter !== 'ALL') {
      params.append('eq', `memoryType:${filters.memoryTypeFilter}`);
    }
    if (filters.minRamCapacityGb !== null) {
      params.append('range', `totalCapacityGb:${filters.minRamCapacityGb}:`);
    }
  }
  if (filters.category === 'STORAGE') {
    if (filters.minStorageCapacityGb !== null) {
      params.append('range', `capacityGb:${filters.minStorageCapacityGb}:`);
    }
    if (filters.storageInterfaceFilter !== 'ALL') {
      params.append('eq', `storageInterface:${filters.storageInterfaceFilter}`);
    }
  }
  if (filters.category === 'PSU') {
    if (filters.minWattageW !== null) params.append('range', `wattage:${filters.minWattageW}:`);
  }
  if (filters.category === 'CASE') {
    if (filters.minGpuClearanceMm !== null) {
      params.append('range', `maxGpuLengthMm:${filters.minGpuClearanceMm}:`);
    }
  }
  if (filters.category === 'COOLER') {
    if (filters.coolerTypeFilter !== 'ALL') {
      const javaCoolerType =
        filters.coolerTypeFilter === 'AIO_360' ? 'AIO' : filters.coolerTypeFilter;
      params.append('eq', `coolerType:${javaCoolerType}`);
    }
    if (filters.maxCoolerHeightMm !== null) {
      params.append('range', `heightMm::${filters.maxCoolerHeightMm}`);
    }
  }
  if (filters.compatibleOnly && buildId) {
    params.set('compatibleWith', buildId);
  }
  if (filters.sortBy === 'name_asc') {
    params.set('sort', 'name');
  } else if (filters.sortBy === 'power_desc') {
    if (filters.category === 'CPU') {
      params.set('sort', 'tdpW');
      params.set('desc', 'true');
    } else if (filters.category === 'GPU') {
      params.set('sort', 'boardPowerW');
      params.set('desc', 'true');
    } else if (filters.category === 'PSU') {
      params.set('sort', 'wattage');
      params.set('desc', 'true');
    }
  }
  return params.toString();
}

function asFiniteNumber(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
}

function asNonEmptyString(val: unknown): string | undefined {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
}

function deriveModel3D(category: ComponentCategory, specs: ComponentSpecs): ModelArchetype3D {
  switch (category) {
    case 'CPU':
      return specs.socket === 'LGA1700' ? 'cpu-lga1700' : 'cpu-am5';
    case 'MOTHERBOARD':
      return specs.socket === 'LGA1700' ? 'mobo-atx-lga1700' : 'mobo-atx-dark';
    case 'GPU':
      if ((specs.lengthMm ?? 0) >= 325) return 'gpu-tri-336';
      if ((specs.lengthMm ?? 0) >= 285) return 'gpu-tri-300';
      return 'gpu-dual-267';
    case 'MEMORY':
      return (specs.memorySticks ?? 2) >= 4 ? 'ram-4x' : 'ram-2x';
    case 'STORAGE':
      return 'nvme-heatsink';
    case 'PSU':
      return 'psu-modular';
    case 'CASE':
      if ((specs.maxGpuLengthMm ?? 350) >= 390) return 'case-panoramic';
      if ((specs.maxGpuLengthMm ?? 350) <= 320) return 'case-compact-atx';
      return 'case-mesh-atx';
    case 'COOLER':
      return specs.coolerType === 'AIO' || specs.coolerType === 'AIO_360'
        ? 'cooler-aio-360'
        : 'cooler-air-dual';
  }
}

export function isValidComponentDto(item: unknown): item is ComponentDto {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const obj = item as Record<string, unknown>;
  if (
    typeof obj.id !== 'string' ||
    typeof obj.name !== 'string' ||
    typeof obj.category !== 'string' ||
    !VALID_CATEGORIES.has(obj.category) ||
    typeof obj.specs !== 'object' ||
    obj.specs === null ||
    Array.isArray(obj.specs) ||
    typeof obj.offer !== 'object' ||
    obj.offer === null ||
    Array.isArray(obj.offer)
  ) {
    return false;
  }

  const offer = obj.offer as Record<string, unknown>;
  const validPrice =
    offer.priceUah === null ||
    (typeof offer.priceUah === 'number' && Number.isFinite(offer.priceUah) && offer.priceUah >= 0);
  const validFreshness = typeof offer.freshness === 'string' && VALID_FRESHNESS.has(offer.freshness);
  return validPrice && validFreshness;
}

/**
 * Maps Claude PR #6 flat polymorphic `Component` JSON (`openapi.json` / `Component.java`)
 * into the frontend `ComponentDto` shape. Components carry zero prices; offers start `UNAVAILABLE`.
 */
export function parseJavaComponentToDto(raw: unknown): ComponentDto | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (isValidComponentDto(raw)) return raw;

  const obj = raw as Record<string, unknown>;
  const id = asNonEmptyString(obj.id);
  const name = asNonEmptyString(obj.name);
  const manufacturer = asNonEmptyString(obj.manufacturer);
  const category = obj.category;
  if (
    !id ||
    !name ||
    !manufacturer ||
    typeof category !== 'string' ||
    !VALID_CATEGORIES.has(category)
  ) {
    return null;
  }
  const cat = category as ComponentCategory;
  const verification = obj.verification === 'VERIFIED' ? 'VERIFIED' : 'UNVERIFIED';
  const specs: ComponentSpecs = {};

  switch (cat) {
    case 'CPU': {
      specs.socket = asNonEmptyString(obj.socket);
      specs.cores = asFiniteNumber(obj.cores);
      specs.boostGhz = asFiniteNumber(obj.boostClockGhz);
      specs.tdpW = asFiniteNumber(obj.tdpW);
      specs.maxPowerW = asFiniteNumber(obj.maxPowerW);
      break;
    }
    case 'MOTHERBOARD': {
      specs.socket = asNonEmptyString(obj.socket);
      const ff = asNonEmptyString(obj.formFactor);
      if (ff === 'ATX' || ff === 'MICRO_ATX' || ff === 'MINI_ITX' || ff === 'E_ATX') {
        specs.formFactor = ff;
      }
      if (obj.memoryType === 'DDR5' || obj.memoryType === 'DDR4' || obj.memoryType === 'DDR3') {
        specs.memoryType = obj.memoryType;
      }
      specs.m2Slots = asFiniteNumber(obj.m2Slots);
      if (Array.isArray(obj.supportedCpuIds)) {
        specs.supportedCpuIds = obj.supportedCpuIds.filter((x): x is string => typeof x === 'string');
      }
      break;
    }
    case 'MEMORY': {
      if (obj.memoryType === 'DDR5' || obj.memoryType === 'DDR4' || obj.memoryType === 'DDR3') {
        specs.memoryType = obj.memoryType;
      }
      const modules = asFiniteNumber(obj.modules);
      const perMod = asFiniteNumber(obj.capacityPerModuleGb);
      if (modules && perMod) specs.capacityGb = modules * perMod;
      else specs.capacityGb = asFiniteNumber(obj.totalCapacityGb);
      specs.memorySticks = modules;
      specs.speedMhz = asFiniteNumber(obj.speedMts);
      break;
    }
    case 'GPU': {
      specs.vramGb = asFiniteNumber(obj.vramGb);
      specs.lengthMm = asFiniteNumber(obj.lengthMm);
      specs.tdpW = asFiniteNumber(obj.boardPowerW);
      break;
    }
    case 'STORAGE': {
      specs.capacityGb = asFiniteNumber(obj.capacityGb);
      const iface = asNonEmptyString(obj.storageInterface);
      if (
        iface === 'NVME_M2' ||
        iface === 'SATA_M2' ||
        iface === 'SATA_25' ||
        iface === 'SATA_35'
      ) {
        specs.storageInterface = iface as StorageInterface;
      }
      break;
    }
    case 'PSU': {
      specs.wattageW = asFiniteNumber(obj.wattage);
      specs.efficiency = asNonEmptyString(obj.efficiency);
      if (obj.connectors && typeof obj.connectors === 'object' && !Array.isArray(obj.connectors)) {
        const conns = obj.connectors as Record<string, unknown>;
        specs.atx31 = typeof conns.PCIE_12V_2X6 === 'number' && conns.PCIE_12V_2X6 > 0;
      }
      break;
    }
    case 'CASE': {
      specs.maxGpuLengthMm = asFiniteNumber(obj.maxGpuLengthMm);
      specs.maxCoolerHeightMm = asFiniteNumber(obj.maxCoolerHeightMm);
      if (Array.isArray(obj.radiatorSizesMm)) {
        const nums = obj.radiatorSizesMm.filter(
          (n): n is number => typeof n === 'number' && Number.isFinite(n),
        );
        if (nums.length > 0) specs.maxRadiatorMm = Math.max(...nums);
      }
      if (Array.isArray(obj.motherboardFormFactors) && obj.motherboardFormFactors.length > 0) {
        const ffs = obj.motherboardFormFactors;
        if (ffs.includes('E_ATX')) specs.formFactor = 'E_ATX';
        else if (ffs.includes('ATX')) specs.formFactor = 'ATX';
        else if (ffs.includes('MICRO_ATX')) specs.formFactor = 'MICRO_ATX';
        else if (ffs.includes('MINI_ITX')) specs.formFactor = 'MINI_ITX';
      }
      break;
    }
    case 'COOLER': {
      if (obj.coolerType === 'AIO') specs.coolerType = 'AIO';
      else if (obj.coolerType === 'AIR') specs.coolerType = 'AIR';
      specs.coolerHeightMm = asFiniteNumber(obj.heightMm);
      specs.radiatorSizeMm = asFiniteNumber(obj.radiatorSizeMm);
      break;
    }
  }

  const verificationLabelUk = verification === 'VERIFIED' ? 'Перевірено' : 'Неперевірено';
  return {
    id,
    category: cat,
    name,
    brand: manufacturer,
    manufacturer,
    verification,
    sourceUrl: asNonEmptyString(obj.sourceUrl) ?? null,
    tierUk: `${manufacturer} · ${verificationLabelUk}`,
    summaryUk: `${manufacturer} · ${CATEGORY_META[cat].labelUk}`,
    model3d: deriveModel3D(cat, specs),
    specs,
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'JAVA_API',
  };
}

/**
 * Validates Claude PR #6 `CompatibilityReport`:
 * Strictly enforces `verifiedCompatible === (overall === 'PASS' && complete && unverifiedComponentIds.length === 0)`
 * and reads authoritative Java `estimatedPowerDrawW` (`null` when any part's draw is unknown — NEVER fabricated).
 */
export function parseClaudeCompatibilityReport(
  payload: unknown,
  slots: BuildSlots,
  _catalog: ComponentDto[],
  entries: PCBuildDto['entries'] = [],
): BuildValidationDto | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const obj = payload as Record<string, unknown>;
  if (
    typeof obj.overall !== 'string' ||
    !VALID_SEVERITIES.has(obj.overall) ||
    typeof obj.complete !== 'boolean' ||
    typeof obj.verifiedCompatible !== 'boolean' ||
    !Array.isArray(obj.missingCategories) ||
    !Array.isArray(obj.results) ||
    !Array.isArray(obj.unverifiedComponentIds)
  ) {
    return null;
  }

  const missingCategories: ComponentCategory[] = [];
  for (const cat of obj.missingCategories) {
    if (typeof cat !== 'string' || !VALID_CATEGORIES.has(cat)) return null;
    missingCategories.push(cat as ComponentCategory);
  }

  const unverifiedComponentIds: string[] = [];
  for (const id of obj.unverifiedComponentIds) {
    if (typeof id !== 'string') return null;
    unverifiedComponentIds.push(id);
  }

  const idToSlot = new Map<string, ComponentCategory>();
  for (const e of entries) {
    idToSlot.set(e.componentId, e.category);
  }
  for (const cat of CATEGORY_ORDER) {
    const id = slots[cat];
    if (id) idToSlot.set(id, cat);
  }

  // Authoritative top-level `estimatedPowerDrawW` from Java PR #6 CompatibilityReport (`null` = unknown)
  const hasTopLevelPower = 'estimatedPowerDrawW' in obj;
  let javaPowerDrawW: number | null =
    typeof obj.estimatedPowerDrawW === 'number' &&
    Number.isFinite(obj.estimatedPowerDrawW) &&
    obj.estimatedPowerDrawW >= 0
      ? Math.round(obj.estimatedPowerDrawW)
      : null;

  const issues: DiagnosticIssueDto[] = [];
  for (const rawRule of obj.results) {
    if (!rawRule || typeof rawRule !== 'object' || Array.isArray(rawRule)) return null;
    const r = rawRule as Record<string, unknown>;
    if (
      typeof r.ruleId !== 'string' ||
      typeof r.status !== 'string' ||
      !VALID_SEVERITIES.has(r.status) ||
      typeof r.message !== 'string' ||
      !Array.isArray(r.affectedIds)
    ) {
      return null;
    }
    if (
      !hasTopLevelPower &&
      javaPowerDrawW === null &&
      r.ruleId === 'power' &&
      r.evidence &&
      typeof r.evidence === 'object' &&
      !Array.isArray(r.evidence)
    ) {
      const ev = r.evidence as Record<string, unknown>;
      // Only accept complete `estimatedDrawW` (NEVER partial `estimatedDrawW(known)`)
      if (ev.estimatedDrawW !== undefined) {
        const parsedDraw =
          typeof ev.estimatedDrawW === 'number' ? ev.estimatedDrawW : Number(ev.estimatedDrawW);
        if (Number.isFinite(parsedDraw) && parsedDraw > 0) {
          javaPowerDrawW = Math.round(parsedDraw);
        }
      }
    }
    const affectedIds = r.affectedIds.filter((x): x is string => typeof x === 'string');
    const affectedSlots = Array.from(
      new Set(
        affectedIds
          .map((id) => idToSlot.get(id))
          .filter((c): c is ComponentCategory => c !== undefined),
      ),
    );
    issues.push({
      ruleId: r.ruleId,
      severity: r.status as RuleSeverity,
      affectedSlots,
      affectedIds,
      titleUk: r.message,
      explanationUk: r.message,
      source: 'JAVA_API',
    });
  }

  const overallStatus = obj.overall as RuleSeverity;
  const strictlyVerifiedCompatible =
    overallStatus === 'PASS' && obj.complete && unverifiedComponentIds.length === 0;
  const estimatedPowerW = javaPowerDrawW;
  const recommendedPsuW =
    estimatedPowerW !== null && estimatedPowerW > 0
      ? Math.ceil((estimatedPowerW * 1.25) / 50) * 50
      : null;

  return {
    overallStatus,
    complete: obj.complete,
    missingCategories,
    verifiedCompatible: strictlyVerifiedCompatible,
    unverifiedComponentIds,
    estimatedPowerW,
    recommendedPsuW,
    issues,
    authority: 'JAVA_API',
    evaluatedAt: new Date().toISOString(),
  };
}

export async function openSafeExternalUrl(
  rawUrl: string,
): Promise<{ ok: boolean; reason?: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'INVALID_URL' };
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return { ok: false, reason: 'UNSAFE_URL' };
  }

  if (typeof window !== 'undefined' && window.forgeBridge) {
    return window.forgeBridge.openExternalUrl(rawUrl);
  }
  if (typeof window !== 'undefined') {
    window.open(rawUrl, '_blank', 'noopener,noreferrer');
    return { ok: true };
  }
  return { ok: false, reason: 'NO_WINDOW' };
}

/**
 * Probes Claude's local desktop-api health (`GET /api/v1/health`) via Electron IPC proxy.
 * Per PR #6 `HealthController.java`, requires `status === "UP"` and `apiVersion === "1"` (or `1`).
 */
export async function probeLocalJavaCore(externalSignal?: AbortSignal): Promise<boolean> {
  if (externalSignal?.aborted) return false;
  try {
    const res = await invokeJavaBridge({ method: 'GET', path: '/api/v1/health' });
    if (!res || !res.ok || externalSignal?.aborted) return false;
    const data = JSON.parse(res.bodyText) as { status?: unknown; apiVersion?: unknown };
    const validVersion = data.apiVersion === '1' || data.apiVersion === 1;
    return data.status === 'UP' && validVersion;
  } catch {
    return false;
  }
}

/**
 * Loads authoritative catalog from local Java `desktop-api` (`GET /api/v1/catalog/components?limit=500`).
 * Per PRD v1.2 / Issue #2: NEVER falls back to demo data; returns explicit error state when unavailable.
 */
export async function loadJavaCatalog(
  externalSignal?: AbortSignal,
): Promise<{ ok: true; items: ComponentDto[] } | { ok: false; errorUk: string }> {
  if (typeof window === 'undefined' || !window.forgeBridge?.apiRequest) {
    return {
      ok: false,
      errorUk: 'Міст Electron (forgeBridge) недоступний — запустіть застосунок FORGE через Electron.',
    };
  }
  if (externalSignal?.aborted) {
    return { ok: false, errorUk: 'Завантаження каталогу скасовано.' };
  }
  try {
    const res = await invokeJavaBridge({
      method: 'GET',
      path: '/api/v1/catalog/components?limit=500',
    });
    if (!res || !res.ok) {
      return {
        ok: false,
        errorUk: `Локальний Java API повернув помилку HTTP ${res?.status || 'network'} при завантаженні каталогу.`,
      };
    }
    const raw: unknown = JSON.parse(res.bodyText);
    const list =
      raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)
        ? (raw as { items: unknown[] }).items
        : null;
    if (!list) {
      return { ok: false, errorUk: 'Отримано некоректний формат каталогу від Java API.' };
    }
    const mapped: ComponentDto[] = [];
    for (const item of list) {
      const dto = parseJavaComponentToDto(item);
      if (!dto) {
        return { ok: false, errorUk: 'Пошкоджений запис компонента у відповіді Java API.' };
      }
      mapped.push(dto);
    }
    return { ok: true, items: mapped };
  } catch {
    return {
      ok: false,
      errorUk: 'Не вдалося підключитися до локального сервісу Java Core (desktop-api).',
    };
  }
}

/**
 * Loads best LOCAL prices from Java `GET /api/v1/prices` (`PriceController.java`, FR10).
 * Non-fatal if Java has no prices loaded yet (returns empty list).
 */
export async function loadJavaLocalPrices(
  externalSignal?: AbortSignal,
): Promise<LocalPriceRecord[]> {
  if (externalSignal?.aborted) return [];
  try {
    const res = await invokeJavaBridge({ method: 'GET', path: '/api/v1/prices' });
    if (!res || !res.ok || externalSignal?.aborted) return [];
    const raw: unknown = JSON.parse(res.bodyText);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
    const best = (raw as { best?: unknown }).best;
    if (!best || typeof best !== 'object' || Array.isArray(best)) return [];
    const out: LocalPriceRecord[] = [];
    for (const [componentId, val] of Object.entries(best as Record<string, unknown>)) {
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const p = val as Record<string, unknown>;
      const unitPrice = typeof p.unitPriceUah === 'number' ? p.unitPriceUah : Number(p.unitPriceUah);
      const asOf = typeof p.asOf === 'string' ? p.asOf : null;
      const merchant = typeof p.merchant === 'string' && p.merchant.trim().length > 0 ? p.merchant.trim() : 'Локальний файл';
      const url = typeof p.productUrl === 'string' && p.productUrl.startsWith('https://') ? p.productUrl : null;
      if (Number.isFinite(unitPrice) && unitPrice > 0 && asOf && !Number.isNaN(Date.parse(asOf))) {
        out.push({
          componentId,
          priceUah: Math.round(unitPrice * 100) / 100,
          seller: merchant,
          url,
          observedAt: asOf.slice(0, 10),
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Forwards user CSV price file to Java `POST /api/v1/prices/import` (`Content-Type: text/csv`, FR10).
 */
export async function importJavaPricesCsv(
  rawCsv: string,
): Promise<{ ok: true; imported: number } | { ok: false; errorUk: string }> {
  try {
    const imp = await invokeJavaBridge({
      method: 'POST',
      path: '/api/v1/prices/import',
      body: rawCsv,
      contentType: 'text/csv',
    });
    if (!imp) {
      return { ok: false, errorUk: 'Локальний Java API недоступний.' };
    }
    if (!imp.ok) {
      try {
        const problem = JSON.parse(imp.bodyText) as { detail?: unknown };
        if (typeof problem.detail === 'string' && problem.detail.trim().length > 0) {
          return { ok: false, errorUk: problem.detail };
        }
      } catch {
        // Fallback below
      }
      return { ok: false, errorUk: `Java API відхилив CSV-файл цін (HTTP ${imp.status}).` };
    }
    const data = JSON.parse(imp.bodyText) as { imported?: unknown };
    return { ok: true, imported: typeof data.imported === 'number' ? data.imported : 0 };
  } catch {
    return { ok: false, errorUk: 'Помилка передачі CSV-файлу цін до Java API.' };
  }
}

const STORAGE_KEY_REMOTE_BUILD_MAP = 'forge.remoteBuildMap.v1';

function loadPersistedBuildMap(): Map<string, string> {
  const map = new Map<string, string>();
  if (typeof window === 'undefined') return map;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_REMOTE_BUILD_MAP);
    if (!raw) return map;
    const obj = JSON.parse(raw) as unknown;
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim().length > 0) map.set(k, v);
      }
    }
  } catch {
    // Ignore storage errors
  }
  return map;
}

function persistBuildMap(map: Map<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY_REMOTE_BUILD_MAP,
      JSON.stringify(Object.fromEntries(map.entries())),
    );
  } catch {
    // Ignore storage quota errors
  }
}

const javaSyncedBuildMap = loadPersistedBuildMap();
const javaSyncQueues = new Map<string, Promise<void>>();

function setRemoteBuildMapping(localId: string, remoteId: string): void {
  javaSyncedBuildMap.set(localId, remoteId);
  persistBuildMap(javaSyncedBuildMap);
}

function deleteRemoteBuildMapping(localId: string): void {
  if (javaSyncedBuildMap.delete(localId)) {
    persistBuildMap(javaSyncedBuildMap);
  }
}

export function resetJavaSyncCacheForTests(): void {
  javaSyncedBuildMap.clear();
  javaSyncQueues.clear();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY_REMOTE_BUILD_MAP);
    } catch {
      // Ignore
    }
  }
}

export interface ParsedBuildView {
  build: {
    id: string;
    name?: string;
    revision: number;
    entries: Array<{ componentId: string; quantity: number }>;
    manualPrices: Record<string, number>;
  };
  compatibility: unknown;
}

/**
 * Strictly parses Claude PR #6 `BuildView` (`{ build: PCBuild, compatibility: CompatibilityReport }`).
 */
export function parseBuildView(raw: unknown): ParsedBuildView | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const root = raw as Record<string, unknown>;
  if (!root.build || typeof root.build !== 'object' || Array.isArray(root.build)) return null;
  const b = root.build as Record<string, unknown>;
  if (typeof b.id !== 'string' || b.id.trim().length === 0) return null;
  if (typeof b.revision !== 'number' || !Number.isInteger(b.revision) || b.revision < 0) return null;
  const entries: Array<{ componentId: string; quantity: number }> = [];
  if (Array.isArray(b.entries)) {
    for (const item of b.entries) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
      const e = item as Record<string, unknown>;
      if (typeof e.componentId !== 'string' || typeof e.quantity !== 'number') return null;
      entries.push({ componentId: e.componentId, quantity: e.quantity });
    }
  }
  const manualPrices: Record<string, number> = {};
  if (b.manualPrices && typeof b.manualPrices === 'object' && !Array.isArray(b.manualPrices)) {
    for (const [k, v] of Object.entries(b.manualPrices as Record<string, unknown>)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const mp = v as Record<string, unknown>;
        const price = typeof mp.priceUah === 'number' ? mp.priceUah : Number(mp.priceUah);
        if (Number.isFinite(price) && price > 0) {
          manualPrices[k] = Math.round(price * 100) / 100;
        }
      }
    }
  }
  return {
    build: {
      id: b.id,
      name: typeof b.name === 'string' ? b.name : undefined,
      revision: b.revision,
      entries,
      manualPrices,
    },
    compatibility: root.compatibility,
  };
}

export type SyncCompatibilityResult =
  | { ok: true; validation: BuildValidationDto; remoteBuildId: string }
  | { ok: false; errorUk: string; bridgeUnavailable?: boolean };

function isBridgeUnavailableStatus(status: number): boolean {
  return status === 0 || status === 502 || status === 503;
}

function shouldClearRemoteMapping(status: number): boolean {
  // Never clear mapping on HTTP 400 (validation error) to prevent orphan POST /api/v1/builds
  return status === 404 || status === 409;
}

async function runSerializedBuildSync(
  build: PCBuildDto,
  catalog: ComponentDto[],
  externalSignal?: AbortSignal,
): Promise<SyncCompatibilityResult> {
  if (typeof window === 'undefined' || !window.forgeBridge?.apiRequest || externalSignal?.aborted) {
    return { ok: false, errorUk: 'Локальний Java API недоступний.' };
  }
  const proxy = async (req: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    path: string;
    body?: unknown;
  }): Promise<NormalizedApiResponse> => {
    const res = await invokeJavaBridge(req);
    return res ?? { ok: false, status: 0, bodyText: '', contentType: null };
  };

  const catalogIds = new Set(catalog.map((c) => c.id));
  const unknownEntry = build.entries.find((e) => !catalogIds.has(e.componentId));
  if (unknownEntry) {
    return {
      ok: false,
      errorUk: `Компонент "${unknownEntry.componentId}" відсутній у завантаженому каталозі Java — приберіть його зі слота для перевірки сумісності.`,
    };
  }

  try {
    let remoteId = javaSyncedBuildMap.get(build.id) ?? build.id;
    const existingRes = await proxy({
      method: 'GET',
      path: `/api/v1/builds/${encodeURIComponent(remoteId)}`,
    });
    if (externalSignal?.aborted) return { ok: false, errorUk: 'Синхронізацію скасовано.' };

    let serverRevision = 0;
    let serverName: string | undefined;
    let serverEntries: Array<{ componentId: string; quantity: number }> = [];
    let serverManualPrices: Record<string, number> = {};
    let latestCompatibility: unknown = null;

    const safeBuildName = build.name.trim().slice(0, 120) || 'Нова збірка FORGE';

    if (existingRes.status === 404) {
      deleteRemoteBuildMapping(build.id);
      const created = await proxy({
        method: 'POST',
        path: '/api/v1/builds',
        body: { name: safeBuildName },
      });
      if (!created.ok) {
        return {
          ok: false,
          errorUk: `Не вдалося створити збірку в Java API (HTTP ${created.status}).`,
          bridgeUnavailable: isBridgeUnavailableStatus(created.status),
        };
      }
      const createdView = parseBuildView(JSON.parse(created.bodyText));
      if (!createdView) {
        return { ok: false, errorUk: 'Некоректна відповідь BuildView при створенні збірки.' };
      }
      remoteId = createdView.build.id;
      serverName = createdView.build.name;
      serverRevision = createdView.build.revision;
      serverEntries = createdView.build.entries;
      serverManualPrices = createdView.build.manualPrices;
      latestCompatibility = createdView.compatibility;
      setRemoteBuildMapping(build.id, remoteId);
      if (externalSignal?.aborted) return { ok: false, errorUk: 'Синхронізацію скасовано.' };
    } else if (existingRes.ok) {
      const existingView = parseBuildView(JSON.parse(existingRes.bodyText));
      if (!existingView) {
        return { ok: false, errorUk: 'Некоректна відповідь BuildView від Java API.' };
      }
      remoteId = existingView.build.id;
      serverName = existingView.build.name;
      serverRevision = existingView.build.revision;
      serverEntries = existingView.build.entries;
      serverManualPrices = existingView.build.manualPrices;
      latestCompatibility = existingView.compatibility;
    } else {
      if (shouldClearRemoteMapping(existingRes.status)) deleteRemoteBuildMapping(build.id);
      return {
        ok: false,
        errorUk: `Помилка читання збірки з Java API (HTTP ${existingRes.status}).`,
        bridgeUnavailable: isBridgeUnavailableStatus(existingRes.status),
      };
    }

    const desiredMap = new Map(build.entries.map((e) => [e.componentId, e.quantity]));
    const serverMap = new Map(serverEntries.map((e) => [e.componentId, e.quantity]));
    let mutated = false;

    if (serverName !== undefined && serverName !== safeBuildName) {
      if (externalSignal?.aborted) return { ok: false, errorUk: 'Синхронізацію скасовано.' };
      const patch = await proxy({
        method: 'PATCH',
        path: `/api/v1/builds/${encodeURIComponent(remoteId)}`,
        body: { name: safeBuildName, expectedRevision: serverRevision },
      });
      if (!patch.ok) {
        if (shouldClearRemoteMapping(patch.status)) deleteRemoteBuildMapping(build.id);
        return {
          ok: false,
          errorUk: `Помилка оновлення назви збірки (HTTP ${patch.status}).`,
          bridgeUnavailable: isBridgeUnavailableStatus(patch.status),
        };
      }
      const patchView = parseBuildView(JSON.parse(patch.bodyText));
      if (!patchView) return { ok: false, errorUk: 'Некоректна відповідь BuildView після PATCH.' };
      serverRevision = patchView.build.revision;
      serverManualPrices = patchView.build.manualPrices;
      latestCompatibility = patchView.compatibility;
      mutated = true;
    }

    // 1. Delete removed items first
    for (const [compId] of serverMap) {
      if (!desiredMap.has(compId)) {
        if (externalSignal?.aborted) return { ok: false, errorUk: 'Синхронізацію скасовано.' };
        const del = await proxy({
          method: 'DELETE',
          path: `/api/v1/builds/${encodeURIComponent(remoteId)}/items/${encodeURIComponent(compId)}?expectedRevision=${serverRevision}`,
        });
        if (!del.ok) {
          if (shouldClearRemoteMapping(del.status)) deleteRemoteBuildMapping(build.id);
          return {
            ok: false,
            errorUk: `Помилка видалення компонента (HTTP ${del.status}).`,
            bridgeUnavailable: isBridgeUnavailableStatus(del.status),
          };
        }
        const delView = parseBuildView(JSON.parse(del.bodyText));
        if (!delView) return { ok: false, errorUk: 'Некоректна відповідь BuildView після DELETE.' };
        serverRevision = delView.build.revision;
        serverManualPrices = delView.build.manualPrices;
        latestCompatibility = delView.compatibility;
        mutated = true;
      }
    }

    // 2. Apply quantity decreases before additions/increases
    for (const [compId, qty] of desiredMap) {
      const prevQty = serverMap.get(compId);
      if (prevQty !== undefined && qty < prevQty) {
        if (externalSignal?.aborted) return { ok: false, errorUk: 'Синхронізацію скасовано.' };
        const put = await proxy({
          method: 'PUT',
          path: `/api/v1/builds/${encodeURIComponent(remoteId)}/items/${encodeURIComponent(compId)}`,
          body: { quantity: qty, expectedRevision: serverRevision },
        });
        if (!put.ok) {
          if (shouldClearRemoteMapping(put.status)) deleteRemoteBuildMapping(build.id);
          return {
            ok: false,
            errorUk: `Помилка оновлення кількості (HTTP ${put.status}).`,
            bridgeUnavailable: isBridgeUnavailableStatus(put.status),
          };
        }
        const putView = parseBuildView(JSON.parse(put.bodyText));
        if (!putView) return { ok: false, errorUk: 'Некоректна відповідь BuildView після PUT.' };
        serverRevision = putView.build.revision;
        serverManualPrices = putView.build.manualPrices;
        latestCompatibility = putView.compatibility;
        mutated = true;
      }
    }

    // 3. Apply new additions and quantity increases
    for (const [compId, qty] of desiredMap) {
      if (externalSignal?.aborted) return { ok: false, errorUk: 'Синхронізацію скасовано.' };
      const prevQty = serverMap.get(compId);
      if (prevQty === undefined) {
        const add = await proxy({
          method: 'POST',
          path: `/api/v1/builds/${encodeURIComponent(remoteId)}/items`,
          body: { componentId: compId, quantity: qty, expectedRevision: serverRevision },
        });
        if (!add.ok) {
          if (shouldClearRemoteMapping(add.status)) deleteRemoteBuildMapping(build.id);
          return {
            ok: false,
            errorUk: `Помилка додавання компонента (HTTP ${add.status}).`,
            bridgeUnavailable: isBridgeUnavailableStatus(add.status),
          };
        }
        const addView = parseBuildView(JSON.parse(add.bodyText));
        if (!addView) return { ok: false, errorUk: 'Некоректна відповідь BuildView після POST.' };
        serverRevision = addView.build.revision;
        serverManualPrices = addView.build.manualPrices;
        latestCompatibility = addView.compatibility;
        mutated = true;
      } else if (qty > prevQty) {
        const put = await proxy({
          method: 'PUT',
          path: `/api/v1/builds/${encodeURIComponent(remoteId)}/items/${encodeURIComponent(compId)}`,
          body: { quantity: qty, expectedRevision: serverRevision },
        });
        if (!put.ok) {
          if (shouldClearRemoteMapping(put.status)) deleteRemoteBuildMapping(build.id);
          return {
            ok: false,
            errorUk: `Помилка оновлення кількості (HTTP ${put.status}).`,
            bridgeUnavailable: isBridgeUnavailableStatus(put.status),
          };
        }
        const putView = parseBuildView(JSON.parse(put.bodyText));
        if (!putView) return { ok: false, errorUk: 'Некоректна відповідь BuildView після PUT.' };
        serverRevision = putView.build.revision;
        serverManualPrices = putView.build.manualPrices;
        latestCompatibility = putView.compatibility;
        mutated = true;
      }
    }

    // 4. Sync manualPrices inside the same serialized queue using expectedRevision (P1-4)
    for (const serverCompId of Object.keys(serverManualPrices)) {
      if (desiredMap.has(serverCompId) && !(serverCompId in build.manualPrices)) {
        if (externalSignal?.aborted) return { ok: false, errorUk: 'Синхронізацію скасовано.' };
        const delMp = await proxy({
          method: 'DELETE',
          path: `/api/v1/builds/${encodeURIComponent(remoteId)}/manual-prices/${encodeURIComponent(serverCompId)}?expectedRevision=${serverRevision}`,
        });
        if (!delMp.ok) {
          if (shouldClearRemoteMapping(delMp.status)) deleteRemoteBuildMapping(build.id);
          return {
            ok: false,
            errorUk: `Помилка видалення ручної ціни (HTTP ${delMp.status}).`,
            bridgeUnavailable: isBridgeUnavailableStatus(delMp.status),
          };
        }
        const delMpView = parseBuildView(JSON.parse(delMp.bodyText));
        if (delMpView) {
          serverRevision = delMpView.build.revision;
          serverManualPrices = delMpView.build.manualPrices;
          latestCompatibility = delMpView.compatibility;
          mutated = true;
        }
      }
    }
    for (const [compId, mp] of Object.entries(build.manualPrices)) {
      if (!desiredMap.has(compId)) continue;
      const desiredPrice = Math.round(mp.priceUah * 100) / 100;
      if (serverManualPrices[compId] === desiredPrice) continue;
      if (externalSignal?.aborted) return { ok: false, errorUk: 'Синхронізацію скасовано.' };
      const putMp = await proxy({
        method: 'PUT',
        path: `/api/v1/builds/${encodeURIComponent(remoteId)}/manual-prices/${encodeURIComponent(compId)}`,
        body: { priceUah: desiredPrice, expectedRevision: serverRevision },
      });
      if (!putMp.ok) {
        if (shouldClearRemoteMapping(putMp.status)) deleteRemoteBuildMapping(build.id);
        return {
          ok: false,
          errorUk: `Помилка збереження ручної ціни (HTTP ${putMp.status}).`,
          bridgeUnavailable: isBridgeUnavailableStatus(putMp.status),
        };
      }
      const putMpView = parseBuildView(JSON.parse(putMp.bodyText));
      if (putMpView) {
        serverRevision = putMpView.build.revision;
        serverManualPrices = putMpView.build.manualPrices;
        latestCompatibility = putMpView.compatibility;
        mutated = true;
      }
    }

    if (mutated && latestCompatibility) {
      const mapped = parseClaudeCompatibilityReport(
        latestCompatibility,
        build.slots,
        catalog,
        build.entries,
      );
      if (mapped) return { ok: true, validation: mapped, remoteBuildId: remoteId };
    }

    const compatRes = await proxy({
      method: 'GET',
      path: `/api/v1/builds/${encodeURIComponent(remoteId)}/compatibility`,
    });
    if (compatRes.ok && !externalSignal?.aborted) {
      const raw: unknown = JSON.parse(compatRes.bodyText);
      const mapped = parseClaudeCompatibilityReport(raw, build.slots, catalog, build.entries);
      if (mapped) return { ok: true, validation: mapped, remoteBuildId: remoteId };
    }
    return {
      ok: false,
      errorUk: 'Не вдалося отримати звіт сумісності від Java API.',
      bridgeUnavailable: isBridgeUnavailableStatus(compatRes.status),
    };
  } catch {
    return {
      ok: false,
      errorUk: 'Збій обміну з локальним сервісом Java Core.',
      bridgeUnavailable: true,
    };
  }
}

/**
 * Serialized per-build sync into Claude PR #6 `desktop-api` parsing authentic `BuildView` wrappers.
 */
export async function syncBuildAndFetchCompatibility(
  build: PCBuildDto,
  catalog: ComponentDto[],
  externalSignal?: AbortSignal,
): Promise<SyncCompatibilityResult> {
  const prev = javaSyncQueues.get(build.id) ?? Promise.resolve();
  let result: SyncCompatibilityResult = { ok: false, errorUk: 'Синхронізацію скасовано.' };
  const next = prev.then(async () => {
    if (externalSignal?.aborted) return;
    result = await runSerializedBuildSync(build, catalog, externalSignal);
  });
  javaSyncQueues.set(build.id, next);
  try {
    await next;
  } finally {
    if (javaSyncQueues.get(build.id) === next) {
      javaSyncQueues.delete(build.id);
    }
  }
  return result;
}

/**
 * Queries Claude PR #6 `GET /api/v1/catalog/components?category=...&compatibleWith=<remoteBuildId>`
 * via `buildCatalogSearchQuery()` so Java `SearchService.WhatIf` drives candidate compatibility.
 */
export async function fetchJavaCompatibleIds(
  category: ComponentCategory,
  remoteBuildId: string,
  externalSignal?: AbortSignal,
): Promise<Set<string> | null> {
  if (externalSignal?.aborted) return null;
  try {
    const baseCategoryFilters: CatalogFilters = {
      category,
      query: '',
      socketFilter: 'ALL',
      maxTdpW: null,
      minM2Slots: null,
      maxLengthMm: null,
      minVramGb: null,
      memoryTypeFilter: 'ALL',
      minRamCapacityGb: null,
      minStorageCapacityGb: null,
      storageInterfaceFilter: 'ALL',
      minWattageW: null,
      atx31Only: false,
      minGpuClearanceMm: null,
      minRadiatorMm: null,
      coolerTypeFilter: 'ALL',
      maxCoolerHeightMm: null,
      compatibleOnly: true,
      sortBy: 'name_asc',
    };
    const qs = buildCatalogSearchQuery(baseCategoryFilters, remoteBuildId);
    const res = await invokeJavaBridge({
      method: 'GET',
      path: `/api/v1/catalog/components?${qs}&limit=500`,
    });
    if (!res || !res.ok || externalSignal?.aborted) return null;
    const raw: unknown = JSON.parse(res.bodyText);
    const items =
      raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)
        ? (raw as { items: unknown[] }).items
        : null;
    if (!items) return null;
    const ids = new Set<string>();
    for (const item of items) {
      if (item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string') {
        ids.add((item as { id: string }).id);
      }
    }
    return ids;
  } catch {
    return null;
  }
}

/**
 * Calls Claude PR #6 `POST /api/v1/recommendations` (FR08/FR09):
 * `{ purpose: GAMING | WORKSTATION | BALANCED, budgetUah? }` → `{ recommendation, savedBuildId }`.
 */
export async function requestJavaRecommendation(
  purpose: RecommendationPurpose,
  budgetUah?: number | null,
  externalSignal?: AbortSignal,
): Promise<{ ok: true; data: RecommendationResultDto } | { ok: false; errorUk: string }> {
  if (externalSignal?.aborted) {
    return { ok: false, errorUk: 'Локальний Java API недоступний для підбору рекомендації.' };
  }
  const body: Record<string, unknown> = { purpose };
  if (typeof budgetUah === 'number' && Number.isFinite(budgetUah) && budgetUah > 0) {
    body.budgetUah = Math.round(budgetUah * 100) / 100;
  }
  try {
    const res = await invokeJavaBridge({
      method: 'POST',
      path: '/api/v1/recommendations',
      body,
    });
    if (!res || !res.ok || externalSignal?.aborted) {
      return {
        ok: false,
        errorUk: `Не вдалося отримати рекомендацію від Java API (HTTP ${res?.status || 'network'}).`,
      };
    }
    const raw: unknown = JSON.parse(res.bodyText);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, errorUk: 'Некоректна відповідь від POST /api/v1/recommendations.' };
    }
    const root = raw as Record<string, unknown>;
    const rec =
      root.recommendation &&
      typeof root.recommendation === 'object' &&
      !Array.isArray(root.recommendation)
        ? (root.recommendation as Record<string, unknown>)
        : null;
    if (!rec || !Array.isArray(rec.entries)) {
      return { ok: false, errorUk: 'Відсутнє поле recommendation.entries у відповіді Java API.' };
    }

    const entries: BuildEntryDto[] = [];
    for (const item of rec.entries) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const e = item as Record<string, unknown>;
      if (
        typeof e.componentId === 'string' &&
        typeof e.category === 'string' &&
        VALID_CATEGORIES.has(e.category) &&
        typeof e.quantity === 'number' &&
        Number.isInteger(e.quantity) &&
        e.quantity >= 1
      ) {
        entries.push({
          componentId: e.componentId,
          category: e.category as ComponentCategory,
          quantity: e.quantity,
        });
      }
    }

    const candidates: Partial<Record<ComponentCategory, string[]>> = {};
    if (rec.candidates && typeof rec.candidates === 'object' && !Array.isArray(rec.candidates)) {
      for (const [k, v] of Object.entries(rec.candidates as Record<string, unknown>)) {
        if (VALID_CATEGORIES.has(k) && Array.isArray(v)) {
          candidates[k as ComponentCategory] = v.filter((x): x is string => typeof x === 'string');
        }
      }
    }

    const notes = Array.isArray(rec.notes)
      ? rec.notes.filter((x): x is string => typeof x === 'string')
      : [];
    const unpricedCandidateIds = Array.isArray(rec.unpricedCandidateIds)
      ? rec.unpricedCandidateIds.filter((x): x is string => typeof x === 'string')
      : [];

    let budget: RecommendationResultDto['budget'] = null;
    if (rec.budget && typeof rec.budget === 'object' && !Array.isArray(rec.budget)) {
      const b = rec.budget as Record<string, unknown>;
      budget = {
        status: typeof b.status === 'string' ? b.status : 'UNKNOWN',
        pricesAvailable: b.pricesAvailable === true,
        unpricedLineCount:
          typeof b.unpricedLineCount === 'number' && Number.isFinite(b.unpricedLineCount)
            ? b.unpricedLineCount
            : 0,
      };
    }

    return {
      ok: true,
      data: {
        purpose,
        entries,
        candidates,
        budget,
        budgetVerified: rec.budgetVerified === true,
        unpricedCandidateIds,
        notes,
        savedBuildId: typeof root.savedBuildId === 'string' ? root.savedBuildId : null,
      },
    };
  } catch {
    return { ok: false, errorUk: 'Помилка розбору відповіді Java-рекомендацій.' };
  }
}
