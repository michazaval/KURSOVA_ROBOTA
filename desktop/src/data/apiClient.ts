import type {
  BuildSlots,
  BuildValidationDto,
  ComponentCategory,
  ComponentDto,
  ComponentSpecs,
  DiagnosticIssueDto,
  ModelArchetype3D,
  PCBuildDto,
  RuleSeverity,
  ServiceHealthDto,
} from '../types/domain';
import { CATEGORY_ORDER } from '../types/domain';
import type { CatalogFilters } from '../types/ui';
import { DEMO_CATALOG, evaluateDemoFixturePreview } from './demoFixtures';
import {
  buildCombinedHealth,
  DEFAULT_REMOTE_SERVER_URL,
  probeRemoteServerHealth,
} from './connectivity';

export const HEALTH_TIMEOUT_MS = 3000;
export const INITIAL_RETRY_MS = 4000;
export const MAX_RETRY_MS = 60000;

const VALID_CATEGORIES = new Set<string>(CATEGORY_ORDER);
const VALID_SEVERITIES = new Set<string>([
  'PASS',
  'CONFLICT',
  'WARNING',
  'UNKNOWN',
  'NOT_APPLICABLE',
]);
const VALID_FRESHNESS = new Set<string>(['LIVE', 'STALE', 'UNAVAILABLE', 'DEMO_FIXTURE']);

declare global {
  interface Window {
    forgeBridge?: {
      getRemoteServerUrl?: () => Promise<string>;
      probeRemoteHealth?: () => Promise<{
        reachable: boolean;
        status: number;
        contentType: string | null;
        bodyText: string;
        isRedirect: boolean;
      }>;
      copilotChat?: (payload: {
        prompt: string;
        slots: Record<string, string | null>;
      }) => Promise<{ ok: boolean; status: number; bodyText: string }>;
      localApiRequest?: (req: {
        method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
        path: string;
        body?: unknown;
      }) => Promise<{ ok: boolean; status: number; bodyText: string; contentType: string | null }>;
      openExternalUrl: (url: string) => Promise<{ ok: boolean; reason?: string }>;
      platform: string;
    };
  }
}

export function normalizeApiBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

/**
 * Builds query string strictly aligned with Claude PR #6 (`openapi.json` & `Component.putSpecs()`):
 * `GET /api/v1/catalog/components?q=&category=&range=attr:min:max&eq=attr:value&sort=&desc=&compatibleWith=`
 * Only emits attribute keys actually populated by Java `Component.putSpecs()` so Java `AttributeFilter`
 * never returns false negatives.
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
      const javaCoolerType = filters.coolerTypeFilter === 'AIO_360' ? 'AIO' : filters.coolerTypeFilter;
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
  if (!id || !name || !manufacturer || typeof category !== 'string' || !VALID_CATEGORIES.has(category)) {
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
      if (obj.memoryType === 'DDR5' || obj.memoryType === 'DDR4') {
        specs.memoryType = obj.memoryType;
      }
      specs.m2Slots = asFiniteNumber(obj.m2Slots);
      if (Array.isArray(obj.supportedCpuIds)) {
        specs.supportedCpuIds = obj.supportedCpuIds.filter((x): x is string => typeof x === 'string');
      }
      break;
    }
    case 'MEMORY': {
      if (obj.memoryType === 'DDR5' || obj.memoryType === 'DDR4') {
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

  return {
    id,
    category: cat,
    name,
    brand: manufacturer,
    manufacturer,
    verification,
    sourceUrl: asNonEmptyString(obj.sourceUrl) ?? null,
    tierUk: `${manufacturer} · ${verification}`,
    summaryUk: `${manufacturer} (${cat}) — специфікації з Java Core`,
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
 * `{ overall, complete, missingCategories, results[{ruleId, status, message, affectedIds, evidence}], unverifiedComponentIds, verifiedCompatible }`
 * Strictly enforces `verifiedCompatible === (overall === 'PASS' && complete && unverifiedComponentIds.length === 0)`.
 */
export function parseClaudeCompatibilityReport(
  payload: unknown,
  slots: BuildSlots,
  catalog: ComponentDto[],
  entries?: PCBuildDto['entries'],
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
  if (entries) {
    for (const e of entries) {
      idToSlot.set(e.componentId, e.category);
    }
  }
  for (const cat of CATEGORY_ORDER) {
    const id = slots[cat];
    if (id) idToSlot.set(id, cat);
  }

  let javaPowerDrawW: number | null = null;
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
    if (r.ruleId === 'power' && r.evidence && typeof r.evidence === 'object' && !Array.isArray(r.evidence)) {
      const ev = r.evidence as Record<string, unknown>;
      const rawDraw = ev.estimatedDrawW ?? ev['estimatedDrawW(known)'];
      const parsedDraw = typeof rawDraw === 'number' ? rawDraw : Number(rawDraw);
      if (Number.isFinite(parsedDraw) && parsedDraw > 0) {
        javaPowerDrawW = Math.round(parsedDraw);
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

  const previewMeta = evaluateDemoFixturePreview(slots, catalog);
  const overallStatus = obj.overall as RuleSeverity;
  const strictlyVerifiedCompatible =
    overallStatus === 'PASS' && obj.complete && unverifiedComponentIds.length === 0;
  const estimatedPowerW = javaPowerDrawW ?? previewMeta.estimatedPowerW;
  const recommendedPsuW =
    javaPowerDrawW !== null ? Math.ceil((javaPowerDrawW * 1.25) / 50) * 50 : previewMeta.recommendedPsuW;

  return {
    overallStatus,
    complete: obj.complete,
    missingCategories,
    verifiedCompatible: strictlyVerifiedCompatible,
    unverifiedComponentIds,
    estimatedPowerW,
    recommendedPsuW,
    totalPriceUah: previewMeta.totalPriceUah,
    missingPriceCount: previewMeta.missingPriceCount,
    issues,
    authority: 'JAVA_API',
    evaluatedAt: new Date().toISOString(),
  };
}

export async function resolveRemoteServerUrl(): Promise<string> {
  if (typeof window !== 'undefined' && window.forgeBridge?.getRemoteServerUrl) {
    try {
      const url = await window.forgeBridge.getRemoteServerUrl();
      if (url) return normalizeApiBaseUrl(url);
    } catch {
      // Fallback
    }
  }
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_FORGE_REMOTE_URL;
  return normalizeApiBaseUrl(envUrl ?? DEFAULT_REMOTE_SERVER_URL);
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
 * Per PR #6 `HealthController.java` & `openapi.json`, `apiVersion` is serialized as string `"1"`
 * (also accepts integer `1` for forward tolerance).
 */
export async function probeLocalJavaCore(): Promise<boolean> {
  if (typeof window !== 'undefined' && window.forgeBridge?.localApiRequest) {
    try {
      const res = await window.forgeBridge.localApiRequest({
        method: 'GET',
        path: '/api/v1/health',
      });
      if (!res.ok) return false;
      const data = JSON.parse(res.bodyText) as { status?: unknown; apiVersion?: unknown };
      const validVersion = data.apiVersion === '1' || data.apiVersion === 1;
      return data.status === 'UP' && validVersion;
    } catch {
      return false;
    }
  }
  return false;
}

export async function probeServiceHealth(remoteOrigin?: string): Promise<ServiceHealthDto> {
  const targetRemote = remoteOrigin
    ? normalizeApiBaseUrl(remoteOrigin)
    : await resolveRemoteServerUrl();
  const [localOk, remote] = await Promise.all([
    probeLocalJavaCore(),
    probeRemoteServerHealth(targetRemote),
  ]);
  return buildCombinedHealth(localOk, remote, null);
}

export function startNonBlockingHealthMonitor(
  onUpdate: (health: ServiceHealthDto) => void,
): () => void {
  let stopped = false;
  let retryDelayMs = INITIAL_RETRY_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const tick = async () => {
    if (stopped) return;
    const health = await probeServiceHealth();
    if (stopped) return;

    if (health.retriesStopped) {
      onUpdate({ ...health, retryInSeconds: null });
      return;
    }

    if (health.networkMode === 'ONLINE') {
      retryDelayMs = INITIAL_RETRY_MS;
      onUpdate({ ...health, retryInSeconds: 30 });
      timer = setTimeout(() => void tick(), 30000);
    } else {
      const nextSeconds = Math.round(retryDelayMs / 1000);
      onUpdate({ ...health, retryInSeconds: nextSeconds });
      timer = setTimeout(() => void tick(), retryDelayMs);
      retryDelayMs = Math.min(retryDelayMs * 2, MAX_RETRY_MS);
    }
  };

  void tick();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}

export async function loadCatalog(
  localJavaAvailable: boolean,
  externalSignal?: AbortSignal,
): Promise<ComponentDto[]> {
  if (localJavaAvailable && !externalSignal?.aborted && window.forgeBridge?.localApiRequest) {
    try {
      const res = await window.forgeBridge.localApiRequest({
        method: 'GET',
        path: '/api/v1/catalog/components?limit=500',
      });
      if (res.ok && !externalSignal?.aborted) {
        const raw: unknown = JSON.parse(res.bodyText);
        const list =
          raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)
            ? (raw as { items: unknown[] }).items
            : null;
        if (list && list.length > 0) {
          const mapped: ComponentDto[] = [];
          for (const item of list) {
            const dto = parseJavaComponentToDto(item);
            if (!dto) return DEMO_CATALOG;
            mapped.push(dto);
          }
          return mapped;
        }
      }
    } catch {
      // Non-blocking fallback to labeled demo fixtures
    }
  }
  return DEMO_CATALOG;
}

const javaSyncedBuildMap = new Map<string, string>();
const javaSyncQueues = new Map<string, Promise<void>>();

export interface ParsedBuildView {
  build: {
    id: string;
    revision: number;
    entries: Array<{ componentId: string; quantity: number }>;
  };
  compatibility: unknown;
}

/**
 * Strictly parses Claude PR #6 `BuildView` (`{ build: PCBuild, compatibility: CompatibilityReport }`)
 * returned by `POST /api/v1/builds`, `GET /api/v1/builds/{id}`, and `/items` mutations.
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
  return {
    build: { id: b.id, revision: b.revision, entries },
    compatibility: root.compatibility,
  };
}

export interface SyncCompatibilityResult {
  validation: BuildValidationDto;
  remoteBuildId: string | null;
}

function shouldClearRemoteMapping(status: number): boolean {
  return status === 400 || status === 404 || status === 409;
}

async function runSerializedBuildSync(
  build: PCBuildDto,
  catalog: ComponentDto[],
  localJavaAvailable: boolean,
  externalSignal?: AbortSignal,
): Promise<SyncCompatibilityResult> {
  const fallback = (): SyncCompatibilityResult => ({
    validation: evaluateDemoFixturePreview(build.slots, catalog),
    remoteBuildId: null,
  });

  const proxy = typeof window !== 'undefined' ? window.forgeBridge?.localApiRequest : undefined;
  if (!localJavaAvailable || externalSignal?.aborted || !proxy) {
    return fallback();
  }

  try {
    let remoteId = javaSyncedBuildMap.get(build.id) ?? build.id;
    const existingRes = await proxy({
      method: 'GET',
      path: `/api/v1/builds/${encodeURIComponent(remoteId)}`,
    });
    if (externalSignal?.aborted) return fallback();

    let serverRevision = 0;
    let serverEntries: Array<{ componentId: string; quantity: number }> = [];
    let latestCompatibility: unknown = null;

    if (existingRes.status === 404) {
      javaSyncedBuildMap.delete(build.id);
      const created = await proxy({
        method: 'POST',
        path: '/api/v1/builds',
        body: { name: build.name },
      });
      if (!created.ok || externalSignal?.aborted) return fallback();
      const createdView = parseBuildView(JSON.parse(created.bodyText));
      if (!createdView) return fallback();
      remoteId = createdView.build.id;
      serverRevision = createdView.build.revision;
      serverEntries = createdView.build.entries;
      latestCompatibility = createdView.compatibility;
      javaSyncedBuildMap.set(build.id, remoteId);
    } else if (existingRes.ok) {
      const existingView = parseBuildView(JSON.parse(existingRes.bodyText));
      if (!existingView) return fallback();
      remoteId = existingView.build.id;
      serverRevision = existingView.build.revision;
      serverEntries = existingView.build.entries;
      latestCompatibility = existingView.compatibility;
    } else {
      if (shouldClearRemoteMapping(existingRes.status)) javaSyncedBuildMap.delete(build.id);
      return fallback();
    }

    const desiredMap = new Map(build.entries.map((e) => [e.componentId, e.quantity]));
    const serverMap = new Map(serverEntries.map((e) => [e.componentId, e.quantity]));
    let mutated = false;

    for (const [compId] of serverMap) {
      if (!desiredMap.has(compId)) {
        if (externalSignal?.aborted) return fallback();
        const del = await proxy({
          method: 'DELETE',
          path: `/api/v1/builds/${encodeURIComponent(remoteId)}/items/${encodeURIComponent(compId)}?expectedRevision=${serverRevision}`,
        });
        if (!del.ok) {
          if (shouldClearRemoteMapping(del.status)) javaSyncedBuildMap.delete(build.id);
          return fallback();
        }
        const delView = parseBuildView(JSON.parse(del.bodyText));
        if (!delView) return fallback();
        serverRevision = delView.build.revision;
        latestCompatibility = delView.compatibility;
        mutated = true;
      }
    }

    for (const [compId, qty] of desiredMap) {
      if (externalSignal?.aborted) return fallback();
      const prevQty = serverMap.get(compId);
      if (prevQty === undefined) {
        const add = await proxy({
          method: 'POST',
          path: `/api/v1/builds/${encodeURIComponent(remoteId)}/items`,
          body: { componentId: compId, quantity: qty, expectedRevision: serverRevision },
        });
        if (!add.ok) {
          if (shouldClearRemoteMapping(add.status)) javaSyncedBuildMap.delete(build.id);
          return fallback();
        }
        const addView = parseBuildView(JSON.parse(add.bodyText));
        if (!addView) return fallback();
        serverRevision = addView.build.revision;
        latestCompatibility = addView.compatibility;
        mutated = true;
      } else if (prevQty !== qty) {
        const put = await proxy({
          method: 'PUT',
          path: `/api/v1/builds/${encodeURIComponent(remoteId)}/items/${encodeURIComponent(compId)}`,
          body: { quantity: qty, expectedRevision: serverRevision },
        });
        if (!put.ok) {
          if (shouldClearRemoteMapping(put.status)) javaSyncedBuildMap.delete(build.id);
          return fallback();
        }
        const putView = parseBuildView(JSON.parse(put.bodyText));
        if (!putView) return fallback();
        serverRevision = putView.build.revision;
        latestCompatibility = putView.compatibility;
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
      if (mapped) return { validation: mapped, remoteBuildId: remoteId };
    }

    const compatRes = await proxy({
      method: 'GET',
      path: `/api/v1/builds/${encodeURIComponent(remoteId)}/compatibility`,
    });
    if (compatRes.ok && !externalSignal?.aborted) {
      const raw: unknown = JSON.parse(compatRes.bodyText);
      const mapped = parseClaudeCompatibilityReport(raw, build.slots, catalog, build.entries);
      if (mapped) return { validation: mapped, remoteBuildId: remoteId };
    }
  } catch {
    // Non-blocking fallback (FR12a)
  }
  return fallback();
}

/**
 * Serialized per-build sync into Claude PR #6 `desktop-api` parsing authentic `BuildView`
 * wrappers (`POST /api/v1/builds`, `GET /api/v1/builds/{id}`, `/items` with `expectedRevision`).
 * Serializing per `build.id` prevents overlapping IPC mutations from causing `409 stale-build` races.
 */
export async function fetchBuildCompatibilityWithFallback(
  build: PCBuildDto,
  catalog: ComponentDto[],
  localJavaAvailable: boolean,
  externalSignal?: AbortSignal,
): Promise<SyncCompatibilityResult> {
  const prev = javaSyncQueues.get(build.id) ?? Promise.resolve();
  let result: SyncCompatibilityResult = {
    validation: evaluateDemoFixturePreview(build.slots, catalog),
    remoteBuildId: null,
  };
  const next = prev.then(async () => {
    if (externalSignal?.aborted) return;
    result = await runSerializedBuildSync(build, catalog, localJavaAvailable, externalSignal);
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
 * via `buildCatalogSearchQuery()` (without client-only text search fields) so Java `SearchService.WhatIf`
 * drives candidate compatibility accurately across the entire category.
 */
export async function fetchJavaCompatibleIds(
  category: ComponentCategory,
  remoteBuildId: string,
  externalSignal?: AbortSignal,
): Promise<Set<string> | null> {
  const proxy = typeof window !== 'undefined' ? window.forgeBridge?.localApiRequest : undefined;
  if (!proxy || externalSignal?.aborted) return null;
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
      minReadSpeedMb: null,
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
    const res = await proxy({
      method: 'GET',
      path: `/api/v1/catalog/components?${qs}&limit=500`,
    });
    if (!res.ok || externalSignal?.aborted) return null;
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

export async function requestCopilotReply(
  prompt: string,
  slots: BuildSlots,
  signal: AbortSignal,
): Promise<{ ok: true; replyUk: string } | { ok: false; errorUk: string }> {
  try {
    if (typeof window !== 'undefined' && window.forgeBridge?.copilotChat) {
      if (signal.aborted) {
        return { ok: false, errorUk: 'Запит до Copilot скасовано користувачем.' };
      }
      const proxied = await window.forgeBridge.copilotChat({ prompt, slots });
      if (signal.aborted) {
        return { ok: false, errorUk: 'Запит до Copilot скасовано користувачем.' };
      }
      if (!proxied.ok) {
        return {
          ok: false,
          errorUk: `Сервер Copilot повернув помилку HTTP ${proxied.status || 'network'}.`,
        };
      }
      const payload = JSON.parse(proxied.bodyText) as { replyUk?: unknown; reply?: unknown };
      const text =
        typeof payload.replyUk === 'string'
          ? payload.replyUk
          : typeof payload.reply === 'string'
            ? payload.reply
            : null;
      return text
        ? { ok: true, replyUk: text }
        : { ok: false, errorUk: 'Отримано некоректну відповідь від сервера Copilot.' };
    }

    const remoteOrigin = await resolveRemoteServerUrl();
    const res = await fetch(`${remoteOrigin}/api/v1/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ prompt, slots }),
      signal,
    });
    if (!res.ok) {
      return { ok: false, errorUk: `Сервер Copilot повернув помилку HTTP ${res.status}.` };
    }
    const payload = (await res.json()) as { replyUk?: unknown; reply?: unknown };
    const text =
      typeof payload.replyUk === 'string'
        ? payload.replyUk
        : typeof payload.reply === 'string'
          ? payload.reply
          : null;
    if (!text) {
      return { ok: false, errorUk: 'Отримано некоректну відповідь від сервера Copilot.' };
    }
    return { ok: true, replyUk: text };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, errorUk: 'Запит до Copilot скасовано користувачем.' };
    }
    return { ok: false, errorUk: 'Не вдалося з’єднатися із серверним Copilot.' };
  }
}
