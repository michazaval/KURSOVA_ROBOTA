import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  BudgetEvaluationDto,
  BuildEntryDto,
  BuildSlots,
  BuildValidationDto,
  ComponentCategory,
  ComponentDto,
  LocalPriceRecord,
  ManualPriceEntry,
  PCBuildDto,
  RecommendationPurpose,
  RecommendationResultDto,
  UpgradeProposalDto,
  UpgradeSuggestionsResultDto,
} from '../types/domain';
import type {
  CameraPreset,
  CatalogFilters,
  ExperienceMode,
  LayoutMode,
  SavedCameraState,
  SceneControlsState,
} from '../types/ui';
import {
  createEmptyBuild,
  DEFAULT_BUILD_NAME,
  STARTUP_BUILD_ID,
  entriesToSlots,
  parseBuildJson,
  serializeBuildJson,
  slotsToEntries,
} from '../data/buildSchema';
import { MAX_PRICE_UAH, parsePriceCsv } from '../data/localPrices';
import { evaluateOfflineBudget, resolveEffectiveComponentPrice } from '../data/budget';
import {
  deleteSavedBuild,
  duplicateSavedBuild,
  getJavaBuildId,
  loadSavedBuild,
  type SavedBuildResult,
  fetchJavaBuildBudget,
  fetchJavaCompatibleIds,
  fetchJavaComponentPrices,
  importJavaPricesCsv,
  loadJavaCatalog,
  loadJavaLocalPrices,
  probeLocalJavaCoreDetailed,
  readPersistedBuildView,
  type PersistedBuildView,
  requestJavaRecommendation,
  requestJavaUpgradeSuggestions,
  syncBuildAndFetchCompatibility,
} from '../data/apiClient';

const STORAGE_KEY_BUILD = 'forge.build.v1';
const STORAGE_KEY_BUDGET = 'forge.budget.v1';
const STORAGE_KEY_REDUCED_MOTION = 'forge.reducedMotion.v1';

export type JavaApiState = 'connecting' | 'ready' | 'unavailable';

function pruneManualPrices(
  manualPrices: Record<string, ManualPriceEntry>,
  entries: BuildEntryDto[],
): Record<string, ManualPriceEntry> {
  const activeIds = new Set(entries.map((e) => e.componentId));
  const next: Record<string, ManualPriceEntry> = {};
  for (const [id, entry] of Object.entries(manualPrices)) {
    if (activeIds.has(id)) {
      next[id] = entry;
    }
  }
  return next;
}

export interface AppliedUpgrade {
  from: BuildEntryDto;
  toComponentId: string;
  toName: string;
  previousManualPrice?: ManualPriceEntry;
}

interface ForgeStateContextValue {
  layout: LayoutMode;
  setLayout: (layout: LayoutMode) => void;
  experience: ExperienceMode;
  setExperience: (mode: ExperienceMode) => void;
  reducedMotion: boolean;
  setReducedMotion: (val: boolean) => void;
  introVisible: boolean;
  dismissIntro: () => void;

  javaApiState: JavaApiState;
  javaApiErrorUk: string | null;
  javaApiLogPath: string | null;
  retryJavaConnection: () => void;

  catalog: ComponentDto[];
  reloadCatalog: () => Promise<{ ok: true } | { ok: false; errorUk: string }>;
  build: PCBuildDto;
  activeSavedBuildId: string;
  openBuildFromLibrary: (id: string) => Promise<SavedBuildResult<void>>;
  duplicateBuildInLibrary: (id: string) => Promise<SavedBuildResult<void>>;
  deleteBuildFromLibrary: (id: string) => Promise<SavedBuildResult<void>>;
  validation: BuildValidationDto | null;
  validationErrorUk: string | null;
  remoteBuildId: string | null;
  remoteSyncSeq: number;
  localPrices: LocalPriceRecord[];
  selectedComponentPrices: LocalPriceRecord[];
  csvImportErrorUk: string | null;
  setCsvImportErrorUk: (err: string | null) => void;
  clearCsvImportError: () => void;
  buildImportErrorUk: string | null;
  setBuildImportErrorUk: (err: string | null) => void;
  clearBuildImportError: () => void;
  importPricesCsv: (
    raw: string,
  ) => Promise<{ ok: true; count: number } | { ok: false; errorUk: string }>;
  budgetEvaluation: BudgetEvaluationDto;
  selectedSlot: ComponentCategory;
  setSelectedSlot: (slot: ComponentCategory) => void;
  selectComponent: (category: ComponentCategory, componentId: string | null) => void;
  applyPresetSlots: (name: string, slots: BuildSlots) => void;
  applyRecommendedEntries: (name: string, entries: BuildEntryDto[]) => void;
  requestRecommendation: (
    purpose: RecommendationPurpose,
    budgetUah?: number | null,
    signal?: AbortSignal,
  ) => Promise<{ ok: true; data: RecommendationResultDto } | { ok: false; errorUk: string }>;
  upgradeLoading: boolean;
  upgradeErrorUk: string | null;
  upgradeResult: UpgradeSuggestionsResultDto | null;
  lastAppliedUpgrade: AppliedUpgrade | null;
  requestUpgradeSuggestions: (
    extraBudgetUah?: number | null,
  ) => Promise<{ ok: true; data: UpgradeSuggestionsResultDto } | { ok: false; errorUk: string }>;
  cancelUpgradeSuggestions: () => void;
  applyUpgradeProposal: (proposal: UpgradeProposalDto) => Promise<void>;
  undoLastUpgrade: () => void;
  renameBuild: (name: string) => void;
  commitBuildName: () => void;
  setBudgetUah: (budgetUah: number | null) => void;
  setManualPrice: (componentId: string, priceUah: number | null) => void;
  lastInstalledSlot: { slot: ComponentCategory; timestamp: number } | null;

  filters: CatalogFilters;
  updateFilters: (patch: Partial<CatalogFilters>) => void;
  resetFilters: () => void;
  filteredCatalog: ComponentDto[];
  javaCompatibleIds: Set<string> | null;

  compareIds: string[];
  toggleCompare: (componentId: string) => void;
  clearCompare: () => void;

  sceneControls: SceneControlsState;
  updateSceneControls: (patch: Partial<SceneControlsState>) => void;
  focusSlotIn3D: (slot: ComponentCategory) => void;
  cameraPresetVersion: number;
  savedCameraRef: React.MutableRefObject<SavedCameraState | null>;

  studioInspectorOpen: boolean;
  setStudioInspectorOpen: (open: boolean) => void;
  studioInspectorTab: 'swap' | 'diagnostics' | 'upgrades';
  setStudioInspectorTab: (tab: 'swap' | 'diagnostics' | 'upgrades') => void;

  guideOpen: boolean;
  setGuideOpen: (open: boolean) => void;

  exportBuildJson: () => string;
  importBuildJson: (raw: string) => { ok: true } | { ok: false; errorUk: string };
  toast: string | null;
  showToast: (msg: string) => void;
}

export const DEFAULT_FILTERS: CatalogFilters = {
  category: 'GPU',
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
  compatibleOnly: false,
  sortBy: 'name_asc',
};

const DEFAULT_SCENE_CONTROLS: SceneControlsState = {
  cameraPreset: 'hero',
  glassRemoved: false,
  exploded: false,
  accentLighting: true,
  showTelemetry: false,
};

const ForgeContext = createContext<ForgeStateContextValue | null>(null);

function isUntouchedDraft(build: PCBuildDto, name = build.name): boolean {
  return build.revision === 0 && build.entries.length === 0 && name === DEFAULT_BUILD_NAME;
}

function loadInitialBudget(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_BUDGET);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
  } catch {
    return null;
  }
}

function loadInitialBuild(): PCBuildDto {
  const savedBudget = loadInitialBudget();
  if (typeof window === 'undefined') return createEmptyBuild();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_BUILD);
    if (!raw) {
      return { ...createEmptyBuild(), budgetUah: savedBudget };
    }
    const parsed = parseBuildJson(raw, [], { allowUnknownCatalogIds: true });
    if (parsed.ok) {
      return {
        ...parsed.build,
        budgetUah: parsed.build.budgetUah ?? savedBudget,
      };
    }
    return { ...createEmptyBuild(), budgetUah: savedBudget };
  } catch {
    return { ...createEmptyBuild(), budgetUah: savedBudget };
  }
}

function loadInitialReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  const saved = window.localStorage.getItem(STORAGE_KEY_REDUCED_MOTION);
  if (saved === 'true') return true;
  if (saved === 'false') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
}

export function filterAndSortCatalog(
  catalog: ComponentDto[],
  filters: CatalogFilters,
  options?: {
    javaCompatibleIds?: Set<string> | null;
    manualPrices?: PCBuildDto['manualPrices'];
    localPrices?: LocalPriceRecord[];
  },
): ComponentDto[] {
  const q = filters.query.trim().toLowerCase();
  const manualPrices = options?.manualPrices ?? {};
  const localPrices = options?.localPrices ?? [];
  const javaCompat = options?.javaCompatibleIds ?? null;

  const matches = catalog.filter((item) => {
    if (item.category !== filters.category) return false;
    if (q.length > 0) {
      const hay = `${item.name} ${item.brand} ${item.summaryUk} ${item.tierUk}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (
      filters.socketFilter !== 'ALL' &&
      (item.category === 'CPU' || item.category === 'MOTHERBOARD') &&
      item.specs.socket !== filters.socketFilter
    ) {
      return false;
    }
    if (
      filters.maxTdpW !== null &&
      item.category === 'CPU' &&
      (item.specs.tdpW ?? Number.MAX_SAFE_INTEGER) > filters.maxTdpW
    ) {
      return false;
    }
    if (
      filters.minM2Slots !== null &&
      item.category === 'MOTHERBOARD' &&
      (item.specs.m2Slots ?? 0) < filters.minM2Slots
    ) {
      return false;
    }
    if (
      filters.maxLengthMm !== null &&
      item.category === 'GPU' &&
      (item.specs.lengthMm ?? Number.MAX_SAFE_INTEGER) > filters.maxLengthMm
    ) {
      return false;
    }
    if (
      filters.minVramGb !== null &&
      item.category === 'GPU' &&
      (item.specs.vramGb ?? 0) < filters.minVramGb
    ) {
      return false;
    }
    if (
      filters.memoryTypeFilter !== 'ALL' &&
      item.category === 'MEMORY' &&
      item.specs.memoryType !== filters.memoryTypeFilter
    ) {
      return false;
    }
    if (
      filters.minRamCapacityGb !== null &&
      item.category === 'MEMORY' &&
      (item.specs.capacityGb ?? 0) < filters.minRamCapacityGb
    ) {
      return false;
    }
    if (
      filters.minStorageCapacityGb !== null &&
      item.category === 'STORAGE' &&
      (item.specs.capacityGb ?? 0) < filters.minStorageCapacityGb
    ) {
      return false;
    }
    if (
      filters.storageInterfaceFilter !== 'ALL' &&
      item.category === 'STORAGE' &&
      item.specs.storageInterface !== filters.storageInterfaceFilter
    ) {
      return false;
    }
    if (
      filters.minWattageW !== null &&
      item.category === 'PSU' &&
      (item.specs.wattageW ?? 0) < filters.minWattageW
    ) {
      return false;
    }
    if (filters.atx31Only && item.category === 'PSU' && !item.specs.atx31) {
      return false;
    }
    if (
      filters.minGpuClearanceMm !== null &&
      item.category === 'CASE' &&
      (item.specs.maxGpuLengthMm ?? 0) < filters.minGpuClearanceMm
    ) {
      return false;
    }
    if (
      filters.minRadiatorMm !== null &&
      item.category === 'CASE' &&
      (item.specs.maxRadiatorMm ?? 0) < filters.minRadiatorMm
    ) {
      return false;
    }
    if (filters.coolerTypeFilter !== 'ALL' && item.category === 'COOLER') {
      const wantAio = filters.coolerTypeFilter === 'AIO_360';
      const isAio = item.specs.coolerType === 'AIO_360' || item.specs.coolerType === 'AIO';
      if (wantAio && !isAio) return false;
      if (!wantAio && item.specs.coolerType !== filters.coolerTypeFilter) return false;
    }
    if (
      filters.maxCoolerHeightMm !== null &&
      item.category === 'COOLER' &&
      (item.specs.coolerHeightMm ?? Number.MAX_SAFE_INTEGER) > filters.maxCoolerHeightMm
    ) {
      return false;
    }
    if (filters.compatibleOnly && javaCompat !== null) {
      if (!javaCompat.has(item.id)) return false;
    }
    return true;
  });

  return [...matches].sort((a, b) => {
    switch (filters.sortBy) {
      case 'price_asc': {
        const pa = resolveEffectiveComponentPrice(a, manualPrices, localPrices).unitPriceUah;
        const pb = resolveEffectiveComponentPrice(b, manualPrices, localPrices).unitPriceUah;
        return (pa ?? Number.MAX_SAFE_INTEGER) - (pb ?? Number.MAX_SAFE_INTEGER);
      }
      case 'price_desc': {
        const pa = resolveEffectiveComponentPrice(a, manualPrices, localPrices).unitPriceUah;
        const pb = resolveEffectiveComponentPrice(b, manualPrices, localPrices).unitPriceUah;
        return (pb ?? -1) - (pa ?? -1);
      }
      case 'power_desc':
        return (b.specs.tdpW ?? b.specs.wattageW ?? 0) - (a.specs.tdpW ?? a.specs.wattageW ?? 0);
      case 'name_asc':
        return a.name.localeCompare(b.name, 'uk');
    }
  });
}

export const ForgeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [layout, setLayout] = useState<LayoutMode>('studio');
  const [experience, setExperience] = useState<ExperienceMode>('expert');
  const [reducedMotion, setReducedMotionState] = useState<boolean>(loadInitialReducedMotion);
  const [introVisible, setIntroVisible] = useState<boolean>(() => !loadInitialReducedMotion());

  const [javaApiState, setJavaApiState] = useState<JavaApiState>('connecting');
  const [javaApiErrorUk, setJavaApiErrorUk] = useState<string | null>(null);
  const [javaApiLogPath, setJavaApiLogPath] = useState<string | null>(null);
  const [connectionAttempt, setConnectionAttempt] = useState<number>(0);

  const [catalog, setCatalog] = useState<ComponentDto[]>([]);
  const [build, setBuild] = useState<PCBuildDto>(loadInitialBuild);
  const buildRef = useRef<PCBuildDto>(build);
  const deletingBuildId = useRef<string | null>(null);
  buildRef.current = build;
  // Committed non-blank name prevents live-keystroke HTTP 400 rename churn (P0-2)
  const [committedBuildName, setCommittedBuildName] = useState<string>(() => {
    const init = build.name.trim().slice(0, 120);
    return init.length > 0 ? init : 'Нова збірка FORGE';
  });
  // Java `GET /api/v1/prices` is the sole authoritative source for LOCAL prices (P1-3)
  const [localPrices, setLocalPrices] = useState<LocalPriceRecord[]>([]);
  const [componentPriceResult, setComponentPriceResult] = useState<{
    componentId: string;
    rows: LocalPriceRecord[];
  } | null>(null);
  const [csvImportErrorUk, setCsvImportErrorUk] = useState<string | null>(null);
  const [buildImportErrorUk, setBuildImportErrorUk] = useState<string | null>(null);
  const [javaBudgetEvaluation, setJavaBudgetEvaluation] = useState<BudgetEvaluationDto | null>(null);
  const [selectedSlot, setSelectedSlotState] = useState<ComponentCategory>('GPU');
  const [lastInstalledSlot, setLastInstalledSlot] = useState<{
    slot: ComponentCategory;
    timestamp: number;
  } | null>(null);

  const [filters, setFilters] = useState<CatalogFilters>(DEFAULT_FILTERS);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [sceneControls, setSceneControls] = useState<SceneControlsState>(DEFAULT_SCENE_CONTROLS);
  const [cameraPresetVersion, setCameraPresetVersion] = useState<number>(0);
  const savedCameraRef = useRef<SavedCameraState | null>(null);

  const [studioInspectorOpen, setStudioInspectorOpen] = useState<boolean>(true);
  const [studioInspectorTab, setStudioInspectorTab] = useState<'swap' | 'diagnostics' | 'upgrades'>(
    'swap',
  );

  const [validation, setValidation] = useState<BuildValidationDto | null>(null);
  const [validationErrorUk, setValidationErrorUk] = useState<string | null>(null);
  const [remoteSyncState, setRemoteSyncState] = useState<{
    remoteBuildId: string;
    remoteRevision: number;
    snapshot: PCBuildDto;
    seq: number;
  } | null>(null);
  const [javaCompatibleState, setJavaCompatibleState] = useState<{
    category: ComponentCategory;
    ids: Set<string>;
  } | null>(null);

  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);
  const [upgradeLoading, setUpgradeLoading] = useState<boolean>(false);
  const [upgradeErrorUk, setUpgradeErrorUk] = useState<string | null>(null);
  const [upgradeResult, setUpgradeResult] = useState<UpgradeSuggestionsResultDto | null>(null);
  const [lastAppliedUpgrade, setLastAppliedUpgrade] = useState<AppliedUpgrade | null>(null);
  const upgradeAbortRef = useRef<AbortController | null>(null);
  const upgradeSeqRef = useRef<number>(0);
  const preserveLastAppliedRef = useRef<boolean>(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  const clearCsvImportError = useCallback(() => {
    setCsvImportErrorUk(null);
  }, []);

  const retryJavaConnection = useCallback(() => {
    setConnectionAttempt((n) => n + 1);
  }, []);

  const reloadCatalog = useCallback(async (): Promise<
    { ok: true } | { ok: false; errorUk: string }
  > => {
    const res = await loadJavaCatalog();
    if (!res.ok) return { ok: false, errorUk: res.errorUk };
    setCatalog(res.items);
    const validIds = new Set(res.items.map((c) => c.id));
    setCompareIds((prev) => prev.filter((id) => validIds.has(id)));
    return { ok: true };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    document.documentElement.setAttribute('data-reduced-motion', reducedMotion ? 'true' : 'false');
    try {
      window.localStorage.setItem(STORAGE_KEY_REDUCED_MOTION, String(reducedMotion));
    } catch {
      // Ignore storage quota errors
    }
  }, [reducedMotion]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_BUILD, serializeBuildJson(build));
      if (build.budgetUah !== null) {
        window.localStorage.setItem(STORAGE_KEY_BUDGET, String(build.budgetUah));
      } else {
        window.localStorage.removeItem(STORAGE_KEY_BUDGET);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [build]);

  // 1. Connect to local Java desktop-api (offline-only, zero demo fallback per PRD v1.2 / Issue #2)
  useEffect(() => {
    const controller = new AbortController();
    setJavaApiState('connecting');
    setJavaApiErrorUk(null);
    setJavaApiLogPath(null);

    void (async () => {
      try {
        const probe = await probeLocalJavaCoreDetailed(controller.signal);
        if (controller.signal.aborted) return;
        if (!probe.ok) {
          setCatalog([]);
          setValidation(null);
          setRemoteSyncState(null);
          setJavaCompatibleState(null);
          setJavaApiLogPath(probe.logPath ?? null);
          setJavaApiState('unavailable');
          setJavaApiErrorUk(
            probe.detailUk ??
              'Локальний сервіс FORGE не відповів. Перевірте файли програми та спробуйте ще раз.',
          );
          return;
        }

        const catalogRes = await loadJavaCatalog(controller.signal);
        if (controller.signal.aborted) return;
        if (!catalogRes.ok) {
          setCatalog([]);
          setValidation(null);
          setRemoteSyncState(null);
          setJavaCompatibleState(null);
          setJavaApiState('unavailable');
          setJavaApiErrorUk(catalogRes.errorUk);
          return;
        }

        const items = catalogRes.items;
        setCatalog(items);

        // Load authoritative LOCAL prices directly from Java `GET /api/v1/prices` (FR10 / P1-3)
        const javaPricesRes = await loadJavaLocalPrices(controller.signal);
        if (controller.signal.aborted) return;
        if (javaPricesRes.ok) {
          setLocalPrices(javaPricesRes.records);
        }

        const current = buildRef.current;
        if (current.id === STARTUP_BUILD_ID && isUntouchedDraft(current) && items.length > 0) {
          const recRes = await requestJavaRecommendation('BALANCED', null, controller.signal);
          if (controller.signal.aborted) return;
          if (buildRef.current.id !== current.id || !isUntouchedDraft(buildRef.current)) {
            setJavaApiState('ready');
            setJavaApiErrorUk(null);
            return;
          }
          if (recRes.ok && recRes.data.entries.length > 0) {
            const starterEntries = recRes.data.entries;
            const starterSlots = entriesToSlots(starterEntries);
            const nowIso = new Date().toISOString();
            const starterName = 'Стартова збірка FORGE';
            setCommittedBuildName(starterName);
            setBuild((prev) => {
              if (!isUntouchedDraft(prev)) return prev;
              return {
                ...prev,
                id: 'build-forge-starter-01',
                name: starterName,
                updatedAt: nowIso,
                slots: starterSlots,
                entries: starterEntries,
                manualPrices: pruneManualPrices(prev.manualPrices, starterEntries),
              };
            });
          } else {
            showToast('Стартову збірку не підібрано. Додайте компоненти або повторіть підбір у гіді.');
          }
        }

        setJavaApiState('ready');
        setJavaApiErrorUk(null);
      } catch (err) {
        if (controller.signal.aborted) return;
        setCatalog([]);
        setValidation(null);
        setRemoteSyncState(null);
        setJavaCompatibleState(null);
        setJavaApiState('unavailable');
        setJavaApiErrorUk(
          err instanceof Error && err.message
            ? `Помилка ініціалізації локального сервісу: ${err.message}`
            : 'Не вдалося завершити підключення до локального сервісу FORGE.',
        );
      }
    })();

    return () => controller.abort();
  }, [connectionAttempt, showToast]);

  // Memoize build sync payload: includes entries, committed name, and manualPrices (serialized via queue — P1-4),
  // excluding UI-only budgetUah and draft name keystrokes.
  const buildEntriesSignature = useMemo(() => JSON.stringify(build.entries), [build.entries]);
  const manualPricesSignature = useMemo(
    () =>
      JSON.stringify(
        Object.entries(build.manualPrices)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => [k, v.priceUah]),
      ),
    [build.manualPrices],
  );
  const syncBuildSnapshot = useMemo<PCBuildDto>(
    () => ({
      ...build,
      name: committedBuildName,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [build.id, committedBuildName, buildEntriesSignature, manualPricesSignature],
  );

  const syncBuildSnapshotRef = useRef(syncBuildSnapshot);
  syncBuildSnapshotRef.current = syncBuildSnapshot;
  const upgradeApplicationPending = useRef(false);
  const adoptedRemoteBuild = useRef<{
    localBuild: PCBuildDto;
    remoteId: string;
    revision: number;
    validation: BuildValidationDto;
  } | null>(null);
  const [remoteRefresh, setRemoteRefresh] = useState(0);

  // The untouched startup draft is local until the user adds parts or commits a name.
  const hasBuildToSync = !isUntouchedDraft(build, committedBuildName);

  // 2. Sync active build with local Java Core and receive authoritative CompatibilityReport
  useEffect(() => {
    if (javaApiState !== 'ready' || catalog.length === 0 || !hasBuildToSync) {
      setValidation(null);
      setValidationErrorUk(null);
      setRemoteSyncState(null);
      setJavaCompatibleState(null);
      return;
    }
    if (deletingBuildId.current === getJavaBuildId(syncBuildSnapshot.id)) return;
    // Used once: a later catalog change or reconnect must be re-checked by Java.
    const adopted = adoptedRemoteBuild.current;
    adoptedRemoteBuild.current = null;
    if (adopted && adopted.localBuild === buildRef.current) {
      // The Java view is already persisted. Updating the renderer must not echo any write back.
      setValidation(adopted.validation);
      setValidationErrorUk(null);
      setJavaBudgetEvaluation(null);
      setRemoteSyncState((prev) => ({
        remoteBuildId: adopted.remoteId,
        remoteRevision: adopted.revision,
        snapshot: syncBuildSnapshot,
        seq: (prev?.seq ?? 0) + 1,
      }));
      return;
    }
    setJavaBudgetEvaluation(null);
    const controller = new AbortController();
    void syncBuildAndFetchCompatibility(syncBuildSnapshot, catalog, controller.signal).then(
      (res) => {
        if (controller.signal.aborted) return;
        if (res.ok) {
          setValidation(res.validation);
          setValidationErrorUk(null);
          setRemoteSyncState((prev) => ({
            remoteBuildId: res.remoteBuildId,
            remoteRevision: res.remoteRevision,
            snapshot: syncBuildSnapshot,
            seq: (prev?.seq ?? 0) + 1,
          }));
        } else if (res.bridgeUnavailable) {
          // Post-ready Java crash recovery (P1-2): surface JavaCoreUnavailableView with Retry button while keeping build
          setValidation(null);
          setValidationErrorUk(res.errorUk);
          setRemoteSyncState(null);
          setJavaApiErrorUk(res.errorUk);
          setJavaApiState('unavailable');
        } else {
          setValidation(null);
          setValidationErrorUk(res.errorUk);
          setRemoteSyncState(null);
        }
      },
    );
    return () => controller.abort();
  }, [syncBuildSnapshot, catalog, javaApiState, hasBuildToSync, remoteRefresh]);

  // 3. Query Java SearchService What-If (`compatibleWith=<remoteBuildId>`) for active category
  useEffect(() => {
    if (javaApiState !== 'ready' || !remoteSyncState) {
      setJavaCompatibleState(null);
      return;
    }
    setJavaCompatibleState(null);
    const controller = new AbortController();
    const targetCategory = filters.category;
    void fetchJavaCompatibleIds(
      targetCategory,
      remoteSyncState.remoteBuildId,
      controller.signal,
    ).then((ids) => {
      if (!controller.signal.aborted && ids !== null) {
        setJavaCompatibleState({ category: targetCategory, ids });
      }
    });
    return () => controller.abort();
  }, [javaApiState, remoteSyncState, filters.category]);

  const javaCompatibleIds =
    javaCompatibleState && javaCompatibleState.category === filters.category
      ? javaCompatibleState.ids
      : null;

  // 4. Query authoritative Java `GET /api/v1/builds/{id}/budget?budgetUah=` whenever a budget is set (#26 / FR09)
  useEffect(() => {
    if (
      javaApiState !== 'ready' ||
      !remoteSyncState ||
      build.budgetUah === null ||
      build.budgetUah <= 0
    ) {
      setJavaBudgetEvaluation(null);
      return;
    }
    const controller = new AbortController();
    void fetchJavaBuildBudget(
      remoteSyncState.remoteBuildId,
      build.budgetUah,
      controller.signal,
    ).then((res) => {
      if (controller.signal.aborted) return;
      if (res.ok) {
        setJavaBudgetEvaluation(res.evaluation);
      } else if (res.bridgeUnavailable) {
        setJavaBudgetEvaluation(null);
        setJavaApiErrorUk(res.errorUk);
        setJavaApiState('unavailable');
      } else {
        setJavaBudgetEvaluation(null);
      }
    });
    return () => controller.abort();
  }, [javaApiState, remoteSyncState, build.budgetUah, localPrices]);

  // 5. Query per-component seller offers from Java `GET /api/v1/prices/{componentId}` (#26 / FR10)
  const inspectedComponentId = build.slots[selectedSlot];
  const selectedComponentPrices = useMemo(
    () => javaApiState === 'ready' && componentPriceResult?.componentId === inspectedComponentId
      ? componentPriceResult?.rows ?? []
      : [],
    [javaApiState, componentPriceResult, inspectedComponentId],
  );
  useEffect(() => {
    if (javaApiState !== 'ready' || !inspectedComponentId) {
      setComponentPriceResult(null);
      return;
    }
    const controller = new AbortController();
    void fetchJavaComponentPrices(inspectedComponentId, controller.signal).then((rows) => {
      if (!controller.signal.aborted) {
        setComponentPriceResult({ componentId: inspectedComponentId, rows });
      }
    });
    return () => controller.abort();
  }, [javaApiState, inspectedComponentId, localPrices]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (introVisible) setIntroVisible(false);
        else if (guideOpen) setGuideOpen(false);
      } else if (e.key === ' ' && introVisible) {
        e.preventDefault();
        setIntroVisible(false);
      } else if (e.altKey && e.key === '1') {
        e.preventDefault();
        setLayout('studio');
      } else if (e.altKey && e.key === '2') {
        e.preventDefault();
        setLayout('workspace');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [introVisible, guideOpen]);

  const setReducedMotion = useCallback((val: boolean) => {
    setReducedMotionState(val);
    if (val) setIntroVisible(false);
  }, []);

  const dismissIntro = useCallback(() => setIntroVisible(false), []);

  const setSelectedSlot = useCallback((slot: ComponentCategory) => {
    setSelectedSlotState(slot);
    setFilters((prev) => (prev.category === slot ? prev : { ...prev, category: slot }));
  }, []);

  const selectComponent = useCallback(
    (category: ComponentCategory, componentId: string | null) => {
      setBuild((prev) => {
        const nextSlots: BuildSlots = { ...prev.slots, [category]: componentId };
        const existingIdx = prev.entries.findIndex((e) => e.category === category);
        const nextEntries = [...prev.entries];
        if (componentId === null) {
          for (let i = nextEntries.length - 1; i >= 0; i -= 1) {
            if (nextEntries[i].category === category) nextEntries.splice(i, 1);
          }
        } else {
          const dupIdx = nextEntries.findIndex((e) => e.componentId === componentId);
          if (dupIdx !== -1) {
            const preserved = nextEntries[dupIdx];
            if (existingIdx !== -1 && dupIdx !== existingIdx) {
              nextEntries.splice(dupIdx, 1);
              const adjustedPrimary = dupIdx < existingIdx ? existingIdx - 1 : existingIdx;
              nextEntries[adjustedPrimary] = preserved;
            }
          } else if (existingIdx !== -1) {
            nextEntries[existingIdx] = { componentId, category, quantity: 1 };
          } else {
            nextEntries.push({ componentId, category, quantity: 1 });
          }
        }
        return {
          ...prev,
          revision: prev.revision + 1,
          updatedAt: new Date().toISOString(),
          slots: nextSlots,
          entries: nextEntries,
          // Purge manualPrices for removed/replaced parts (Claude PCBuild.java contract P0-1)
          manualPrices: pruneManualPrices(prev.manualPrices, nextEntries),
        };
      });
      setSelectedSlotState(category);
      if (componentId !== null) {
        setLastInstalledSlot({ slot: category, timestamp: Date.now() });
      }
    },
    [],
  );

  const applyPresetSlots = useCallback(
    (name: string, slots: BuildSlots) => {
      const cleanName = name.trim().slice(0, 120) || 'Нова збірка FORGE';
      const nextEntries = slotsToEntries(slots);
      setCommittedBuildName(cleanName);
      setBuild((prev) => ({
        ...prev,
        name: cleanName,
        revision: prev.revision + 1,
        updatedAt: new Date().toISOString(),
        slots: { ...slots },
        entries: nextEntries,
        manualPrices: pruneManualPrices(prev.manualPrices, nextEntries),
      }));
      setLastInstalledSlot({ slot: 'GPU', timestamp: Date.now() });
      showToast(`Застосовано збірку «${cleanName}»`);
    },
    [showToast],
  );

  const applyRecommendedEntries = useCallback(
    (name: string, entries: BuildEntryDto[]) => {
      const cleanName = name.trim().slice(0, 120) || 'Рекомендована збірка FORGE';
      const nextSlots = entriesToSlots(entries);
      setCommittedBuildName(cleanName);
      setBuild((prev) => ({
        ...prev,
        name: cleanName,
        revision: prev.revision + 1,
        updatedAt: new Date().toISOString(),
        slots: nextSlots,
        entries: [...entries],
        manualPrices: pruneManualPrices(prev.manualPrices, entries),
      }));
      setLastInstalledSlot({ slot: 'GPU', timestamp: Date.now() });
      showToast(`Застосовано рекомендацію «${cleanName}»`);
    },
    [showToast],
  );

  const requestRecommendation = useCallback(
    async (purpose: RecommendationPurpose, budgetUah?: number | null, signal?: AbortSignal) => {
      return requestJavaRecommendation(purpose, budgetUah, signal);
    },
    [],
  );

  const buildUpgradeEpoch = useMemo(
    () =>
      `${build.id}:${build.revision}:${build.entries.map((e) => `${e.componentId}:${e.quantity}`).join(',')}`,
    [build.id, build.revision, build.entries],
  );
  const buildUpgradeEpochRef = useRef<string>(buildUpgradeEpoch);
  buildUpgradeEpochRef.current = buildUpgradeEpoch;

  // Invalidate any in-flight or stale upgrade proposals whenever build identity/composition changes (#54 P1-1/P1-2)
  useEffect(() => {
    upgradeAbortRef.current?.abort();
    upgradeAbortRef.current = null;
    upgradeSeqRef.current += 1;
    setUpgradeLoading(false);
    setUpgradeResult(null);
    setUpgradeErrorUk(null);
    if (preserveLastAppliedRef.current) {
      preserveLastAppliedRef.current = false;
    } else {
      setLastAppliedUpgrade(null);
    }
  }, [buildUpgradeEpoch, syncBuildSnapshot]);

  const cancelUpgradeSuggestions = useCallback(() => {
    upgradeAbortRef.current?.abort();
    upgradeAbortRef.current = null;
    upgradeSeqRef.current += 1;
    setUpgradeLoading(false);
    setUpgradeResult(null);
    setUpgradeErrorUk(null);
  }, []);

  const adoptPersistedBuild = useCallback(({ build: newer, validation }: PersistedBuildView) => {
    const current = buildRef.current;
    const localBuild = {
      ...newer,
      id: current.id,
      name: current.name === committedBuildName ? newer.name : current.name,
      budgetUah: current.budgetUah,
    };
    adoptedRemoteBuild.current = {
      localBuild,
      remoteId: newer.id,
      revision: newer.revision,
      validation,
    };
    setCommittedBuildName(newer.name);
    setBuild(localBuild);
    setRemoteRefresh((n) => n + 1);
  }, [committedBuildName]);

  const requestUpgradeSuggestions = useCallback(
    async (
      extraBudgetUah?: number | null,
    ): Promise<{ ok: true; data: UpgradeSuggestionsResultDto } | { ok: false; errorUk: string }> => {
      const cleanBudget =
        typeof extraBudgetUah === 'number' &&
        Number.isFinite(extraBudgetUah) &&
        extraBudgetUah > 0 &&
        extraBudgetUah <= MAX_PRICE_UAH
          ? Math.round(extraBudgetUah * 100) / 100
          : null;

      if (javaApiState !== 'ready' || remoteSyncState?.snapshot !== syncBuildSnapshot) {
        const errorUk = 'Зачекайте завершення синхронізації збірки з локальним Java Core.';
        setUpgradeErrorUk(errorUk);
        return { ok: false, errorUk };
      }

      upgradeAbortRef.current?.abort();
      const controller = new AbortController();
      upgradeAbortRef.current = controller;
      const reqSeq = ++upgradeSeqRef.current;
      const snapshotEpoch = buildUpgradeEpochRef.current;
      const remoteBuildId = remoteSyncState.remoteBuildId;

      const isStale = () =>
        controller.signal.aborted ||
        reqSeq !== upgradeSeqRef.current ||
        buildUpgradeEpochRef.current !== snapshotEpoch ||
        syncBuildSnapshotRef.current !== syncBuildSnapshot;

      setUpgradeLoading(true);
      setUpgradeErrorUk(null);

      const javaRes = await requestJavaUpgradeSuggestions(
        remoteBuildId,
        cleanBudget,
        controller.signal,
      );
      if (isStale()) {
        return { ok: false, errorUk: 'Пошук апгрейдів скасовано через зміну збірки.' };
      }

      if (javaRes.ok) {
        if (javaRes.data.buildId !== remoteBuildId
          || javaRes.data.buildRevision !== remoteSyncState.remoteRevision) {
          const newer = await readPersistedBuildView(remoteBuildId, catalog);
          if (isStale()) return { ok: false, errorUk: 'Пошук апгрейдів скасовано через зміну збірки.' };
          const errorUk = 'Збірка Java змінилася. Повторіть пошук апгрейдів.';
          setUpgradeLoading(false);
          setUpgradeResult(null);
          setUpgradeErrorUk(errorUk);
          if (newer && newer.build.revision !== remoteSyncState.remoteRevision) {
            adoptPersistedBuild(newer);
            showToast(errorUk);
          }
          return { ok: false, errorUk };
        }
        setUpgradeLoading(false);
        setUpgradeResult(javaRes.data);
        return javaRes;
      }
      setUpgradeLoading(false);
      setUpgradeResult(null);
      setUpgradeErrorUk(javaRes.errorUk);
      if (javaRes.bridgeUnavailable) {
        setJavaApiErrorUk(javaRes.errorUk);
        setJavaApiState('unavailable');
      }
      return { ok: false, errorUk: javaRes.errorUk };
    },
    [adoptPersistedBuild, catalog, javaApiState, remoteSyncState, showToast, syncBuildSnapshot],
  );

  const renameBuild = useCallback((name: string) => {
    setBuild((prev) => ({
      ...prev,
      name: name.slice(0, 120),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const commitBuildName = useCallback(() => {
    const trimmed = buildRef.current.name.trim().slice(0, 120);
    const nextName = trimmed.length > 0 ? trimmed : DEFAULT_BUILD_NAME;
    setCommittedBuildName(nextName);
    setBuild((prev) => {
      if (nextName === prev.name) return prev;
      return {
        ...prev,
        name: nextName,
        revision: prev.revision + 1,
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const setBudgetUah = useCallback((budgetUah: number | null) => {
    const clean =
      budgetUah !== null && Number.isFinite(budgetUah) && budgetUah > 0 && budgetUah <= MAX_PRICE_UAH
        ? Math.round(budgetUah * 100) / 100
        : null;
    setBuild((prev) => ({
      ...prev,
      budgetUah: clean,
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const setManualPrice = useCallback((componentId: string, priceUah: number | null) => {
    const inBuild = buildRef.current.entries.some((e) => e.componentId === componentId);
    const validPrice =
      inBuild &&
      priceUah !== null &&
      Number.isFinite(priceUah) &&
      priceUah > 0 &&
      priceUah <= MAX_PRICE_UAH
        ? Math.round(priceUah * 100) / 100
        : null;

    setBuild((prev) => {
      const nextManual = { ...prev.manualPrices };
      if (validPrice === null) {
        delete nextManual[componentId];
      } else {
        // Preserve up to 2 kopiyka decimal places (Claude Money.java & CONTRACT.md)
        nextManual[componentId] = {
          priceUah: validPrice,
          enteredAt: new Date().toISOString(),
        };
      }
      return {
        ...prev,
        manualPrices: nextManual,
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const importPricesCsv = useCallback(
    async (
      raw: string,
    ): Promise<{ ok: true; count: number } | { ok: false; errorUk: string }> => {
      const validIds = new Set(catalog.map((c) => c.id));
      const parsed = parsePriceCsv(raw, validIds, { requireUrl: false });
      if (!parsed.ok) {
        setCsvImportErrorUk(parsed.errorUk);
        return parsed;
      }
      // Atomic cross-tier import (#26 / FR10): await Java `POST /api/v1/prices/import` and adopt Java's authoritative `GET /api/v1/prices`
      const javaRes = await importJavaPricesCsv(raw);
      if (!javaRes.ok) {
        setCsvImportErrorUk(javaRes.errorUk);
        return { ok: false, errorUk: javaRes.errorUk };
      }
      const authoritativeRes = await loadJavaLocalPrices();
      if (!authoritativeRes.ok) {
        if (authoritativeRes.bridgeUnavailable) {
          setJavaApiErrorUk(authoritativeRes.errorUk);
          setJavaApiState('unavailable');
        }
        setCsvImportErrorUk(authoritativeRes.errorUk);
        return { ok: false, errorUk: authoritativeRes.errorUk };
      }
      setCsvImportErrorUk(null);
      setLocalPrices(authoritativeRes.records);
      showToast(`Імпортовано цін: ${parsed.records.length} записів`);
      return { ok: true, count: parsed.records.length };
    },
    [catalog, showToast],
  );

  const updateFilters = useCallback((patch: Partial<CatalogFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    if (patch.category) {
      setSelectedSlotState(patch.category);
    }
  }, []);

  const resetFilters = useCallback(() => {
    setFilters((prev) => ({
      ...DEFAULT_FILTERS,
      category: prev.category,
    }));
  }, []);

  const toggleCompare = useCallback((componentId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(componentId)) {
        return prev.filter((id) => id !== componentId);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), componentId];
      }
      return [...prev, componentId];
    });
  }, []);

  const clearCompare = useCallback(() => setCompareIds([]), []);

  const updateSceneControls = useCallback((patch: Partial<SceneControlsState>) => {
    setSceneControls((prev) => ({ ...prev, ...patch }));
    if (patch.cameraPreset) {
      setCameraPresetVersion((v) => v + 1);
    }
  }, []);

  const focusSlotIn3D = useCallback((slot: ComponentCategory) => {
    setSelectedSlotState(slot);
    setFilters((prev) => ({ ...prev, category: slot }));
    const presetMap: Record<ComponentCategory, CameraPreset> = {
      CPU: 'cpu',
      COOLER: 'cpu',
      MEMORY: 'cpu',
      MOTHERBOARD: 'interior',
      STORAGE: 'interior',
      GPU: 'gpu',
      PSU: 'interior',
      CASE: 'hero',
    };
    setSceneControls((prev) => ({
      ...prev,
      cameraPreset: presetMap[slot],
      glassRemoved: slot === 'CASE' ? prev.glassRemoved : true,
    }));
    setCameraPresetVersion((v) => v + 1);
  }, []);

  const replaceUpgradeEntry = useCallback(
    (from: BuildEntryDto, toComponentId: string, restoredPrice?: ManualPriceEntry) => {
      setBuild((prev) => {
        if (!prev.entries.some((entry) => entry.componentId === from.componentId
          && entry.category === from.category && entry.quantity === from.quantity)
          || prev.entries.some((entry) => entry.componentId === toComponentId)) return prev;

        const entries = prev.entries.map((entry) => entry.componentId === from.componentId
          ? { ...entry, componentId: toComponentId }
          : entry);
        const manualPrices = pruneManualPrices(prev.manualPrices, entries);
        if (restoredPrice) manualPrices[toComponentId] = restoredPrice;
        return {
          ...prev,
          revision: prev.revision + 1,
          updatedAt: new Date().toISOString(),
          slots: entriesToSlots(entries),
          entries,
          manualPrices,
        };
      });
      setLastInstalledSlot({ slot: from.category, timestamp: Date.now() });
      focusSlotIn3D(from.category);
    },
    [focusSlotIn3D],
  );

  const persistUpgradeReplacement = useCallback(
    async (from: BuildEntryDto, toId: string, restoredPrice?: ManualPriceEntry) => {
      if (upgradeApplicationPending.current) return null;
      if (remoteSyncState?.snapshot !== syncBuildSnapshot) {
        showToast('Склад збірки змінився або ще зберігається. Повторіть дію.');
        return null;
      }
      const current = buildRef.current;
      if (!current.entries.some((entry) => entry.componentId === from.componentId
        && entry.category === from.category && entry.quantity === from.quantity)
        || current.entries.some((entry) => entry.componentId === toId)) {
        showToast('Склад збірки змінився. Повторіть пошук апгрейдів.');
        return null;
      }
      const entries = current.entries.map((entry) => entry.componentId === from.componentId
        ? { ...entry, componentId: toId }
        : entry);
      upgradeApplicationPending.current = true;
      const synced = await syncBuildAndFetchCompatibility({
        ...syncBuildSnapshot,
        entries,
        slots: entriesToSlots(entries),
      }, catalog, undefined, {
        ...remoteSyncState,
        fromId: from.componentId,
        toId,
        restoredManualPrice: restoredPrice,
      });
      upgradeApplicationPending.current = false;
      if (syncBuildSnapshotRef.current !== syncBuildSnapshot) return null;
      if (!synced.ok) {
        if (synced.newerBuild) adoptPersistedBuild(synced.newerBuild);
        setUpgradeResult(null);
        setUpgradeErrorUk(synced.errorUk);
        showToast(synced.errorUk);
        if (synced.bridgeUnavailable) {
          setJavaApiErrorUk(synced.errorUk);
          setJavaApiState('unavailable');
        }
        return null;
      }
      setUpgradeErrorUk(null);
      return synced;
    },
    [adoptPersistedBuild, catalog, remoteSyncState, showToast, syncBuildSnapshot],
  );

  const applyUpgradeProposal = useCallback(async (proposal: UpgradeProposalDto) => {
    if (!proposal.fromComponentId || !upgradeResult?.proposals.includes(proposal)) {
      showToast('Склад збірки змінився. Повторіть пошук апгрейдів.');
      return;
    }
    const from = {
      componentId: proposal.fromComponentId,
      category: proposal.category,
      quantity: proposal.quantity,
    };
    const synced = await persistUpgradeReplacement(from, proposal.toComponentId);
    if (!synced) return;
    const toName = catalog.find((c) => c.id === proposal.toComponentId)?.name ?? proposal.toComponentId;
    preserveLastAppliedRef.current = true;
    setLastAppliedUpgrade({
      from,
      toComponentId: proposal.toComponentId,
      toName,
      previousManualPrice: synced.replacedManualPrice,
    });
    setUpgradeResult(null);
    replaceUpgradeEntry(from, proposal.toComponentId);
    showToast(`Застосовано апгрейд: ${toName}`);
  }, [catalog, persistUpgradeReplacement, upgradeResult, replaceUpgradeEntry, showToast]);

  const undoLastUpgrade = useCallback(async () => {
    if (!lastAppliedUpgrade) return;
    const { from, toComponentId, toName, previousManualPrice } = lastAppliedUpgrade;
    const replaced = { ...from, componentId: toComponentId };
    if (!await persistUpgradeReplacement(replaced, from.componentId, previousManualPrice)) return;
    setLastAppliedUpgrade(null);
    replaceUpgradeEntry(replaced, from.componentId, previousManualPrice);
    showToast(`Скасовано заміну «${toName}» — повернуто попередній компонент`);
  }, [lastAppliedUpgrade, persistUpgradeReplacement, replaceUpgradeEntry, showToast]);

  const localBudgetSummary = useMemo(
    () =>
      evaluateOfflineBudget(
        build.entries,
        catalog,
        build.manualPrices,
        build.budgetUah,
        localPrices,
      ),
    [build.entries, catalog, build.manualPrices, build.budgetUah, localPrices],
  );

  // Authoritative Java `/builds/{id}/budget` takes precedence whenever budgetUah is set (#26)
  const budgetEvaluation =
    build.budgetUah !== null &&
    javaBudgetEvaluation !== null &&
    javaBudgetEvaluation.budgetUah === build.budgetUah
      ? javaBudgetEvaluation
      : localBudgetSummary;

  const filteredCatalog = useMemo(
    () =>
      filterAndSortCatalog(catalog, filters, {
        javaCompatibleIds,
        manualPrices: build.manualPrices,
        localPrices,
      }),
    [catalog, filters, javaCompatibleIds, build.manualPrices, localPrices],
  );

  const exportBuildJson = useCallback(() => serializeBuildJson(build), [build]);

  const clearBuildImportError = useCallback(() => setBuildImportErrorUk(null), []);

  const importBuildJson = useCallback(
    (raw: string): { ok: true } | { ok: false; errorUk: string } => {
      const result = parseBuildJson(raw, catalog);
      if (!result.ok) {
        setBuildImportErrorUk(result.errorUk);
        return result;
      }
      setBuildImportErrorUk(null);
      setCommittedBuildName(result.build.name);
      // As in the Java contract, an import is always a new build: keeping the file id would
      // overwrite the saved build the file was exported from.
      const id = `build-import-${crypto.randomUUID()}`;
      setBuild((prev) => ({
        ...result.build,
        id,
        budgetUah: result.build.budgetUah ?? prev.budgetUah,
      }));
      showToast(`Збірку «${result.build.name}» імпортовано`);
      return { ok: true };
    },
    [catalog, showToast],
  );

  const switchActiveBuild = useCallback((target: PCBuildDto) => {
    // The budget is UI input that Java builds do not store: keep it across a switch.
    const next = { ...target, budgetUah: target.budgetUah ?? buildRef.current.budgetUah };
    buildRef.current = next;
    setCommittedBuildName(next.name);
    setValidation(null);
    setValidationErrorUk(null);
    setRemoteSyncState(null);
    setJavaCompatibleState(null);
    setJavaBudgetEvaluation(null);
    setLastInstalledSlot(null);
    setBuild(next);
  }, []);

  const saveActiveBuild = useCallback(async (): Promise<SavedBuildResult<string | null>> => {
    if (!hasBuildToSync) return { ok: true, data: null };
    const saved = await syncBuildAndFetchCompatibility(syncBuildSnapshot, catalog);
    if (!saved.ok) return saved;
    if (syncBuildSnapshotRef.current !== syncBuildSnapshot) {
      return { ok: false, errorUk: 'Поточну збірку змінено. Повторіть дію після її збереження.' };
    }
    return { ok: true, data: saved.remoteBuildId };
  }, [hasBuildToSync, syncBuildSnapshot, catalog]);

  const openBuildFromLibrary = useCallback(async (id: string): Promise<SavedBuildResult<void>> => {
    const saved = await saveActiveBuild();
    if (!saved.ok) return saved;
    const result = await loadSavedBuild(id, catalog);
    if (!result.ok) return result;
    if (syncBuildSnapshotRef.current !== syncBuildSnapshot) {
      return { ok: false, errorUk: 'Поточну збірку змінено. Повторіть дію після її збереження.' };
    }
    switchActiveBuild(result.data);
    return { ok: true, data: undefined };
  }, [catalog, saveActiveBuild, switchActiveBuild, syncBuildSnapshot]);

  const duplicateBuildInLibrary = useCallback(async (id: string): Promise<SavedBuildResult<void>> => {
    if (getJavaBuildId(syncBuildSnapshot.id) === id) {
      const saved = await saveActiveBuild();
      if (!saved.ok) return saved;
      return duplicateSavedBuild(saved.data ?? id);
    }
    return duplicateSavedBuild(id);
  }, [saveActiveBuild, syncBuildSnapshot]);

  const deleteBuildFromLibrary = useCallback(async (id: string): Promise<SavedBuildResult<void>> => {
    const current = buildRef.current;
    const deletingActive = getJavaBuildId(current.id) === id;
    deletingBuildId.current = id;
    try {
      const result = await deleteSavedBuild(id, deletingActive ? current.id : undefined);
      if (result.ok && deletingActive && buildRef.current.id === current.id) {
        switchActiveBuild({ ...createEmptyBuild(), id: `build-${crypto.randomUUID()}` });
      }
      return result;
    } finally {
      deletingBuildId.current = null;
    }
  }, [switchActiveBuild]);

  const activeSavedBuildId = getJavaBuildId(build.id);
  const remoteBuildId = remoteSyncState?.remoteBuildId ?? null;
  const remoteSyncSeq = remoteSyncState?.seq ?? 0;

  const value = useMemo<ForgeStateContextValue>(
    () => ({
      layout,
      setLayout,
      experience,
      setExperience,
      reducedMotion,
      setReducedMotion,
      introVisible,
      dismissIntro,
      javaApiState,
      javaApiErrorUk,
      javaApiLogPath,
      retryJavaConnection,
      catalog,
      reloadCatalog,
      build,
      activeSavedBuildId,
      openBuildFromLibrary,
      duplicateBuildInLibrary,
      deleteBuildFromLibrary,
      validation,
      validationErrorUk,
      remoteBuildId,
      remoteSyncSeq,
      localPrices,
      selectedComponentPrices,
      csvImportErrorUk,
      setCsvImportErrorUk,
      clearCsvImportError,
      buildImportErrorUk,
      setBuildImportErrorUk,
      clearBuildImportError,
      importPricesCsv,
      budgetEvaluation,
      selectedSlot,
      setSelectedSlot,
      selectComponent,
      applyPresetSlots,
      applyRecommendedEntries,
      requestRecommendation,
      upgradeLoading,
      upgradeErrorUk,
      upgradeResult,
      lastAppliedUpgrade,
      requestUpgradeSuggestions,
      cancelUpgradeSuggestions,
      applyUpgradeProposal,
      undoLastUpgrade,
      renameBuild,
      commitBuildName,
      setBudgetUah,
      setManualPrice,
      lastInstalledSlot,
      filters,
      updateFilters,
      resetFilters,
      filteredCatalog,
      javaCompatibleIds,
      compareIds,
      toggleCompare,
      clearCompare,
      sceneControls,
      updateSceneControls,
      focusSlotIn3D,
      cameraPresetVersion,
      savedCameraRef,
      studioInspectorOpen,
      setStudioInspectorOpen,
      studioInspectorTab,
      setStudioInspectorTab,
      guideOpen,
      setGuideOpen,
      exportBuildJson,
      importBuildJson,
      toast,
      showToast,
    }),
    [
      layout,
      experience,
      reducedMotion,
      setReducedMotion,
      introVisible,
      dismissIntro,
      javaApiState,
      javaApiErrorUk,
      javaApiLogPath,
      retryJavaConnection,
      catalog,
      reloadCatalog,
      build,
      activeSavedBuildId,
      openBuildFromLibrary,
      duplicateBuildInLibrary,
      deleteBuildFromLibrary,
      validation,
      validationErrorUk,
      remoteBuildId,
      remoteSyncSeq,
      localPrices,
      selectedComponentPrices,
      csvImportErrorUk,
      setCsvImportErrorUk,
      clearCsvImportError,
      buildImportErrorUk,
      setBuildImportErrorUk,
      clearBuildImportError,
      importPricesCsv,
      budgetEvaluation,
      selectedSlot,
      setSelectedSlot,
      selectComponent,
      applyPresetSlots,
      applyRecommendedEntries,
      requestRecommendation,
      upgradeLoading,
      upgradeErrorUk,
      upgradeResult,
      lastAppliedUpgrade,
      requestUpgradeSuggestions,
      cancelUpgradeSuggestions,
      applyUpgradeProposal,
      undoLastUpgrade,
      renameBuild,
      commitBuildName,
      setBudgetUah,
      setManualPrice,
      lastInstalledSlot,
      filters,
      updateFilters,
      resetFilters,
      filteredCatalog,
      javaCompatibleIds,
      compareIds,
      toggleCompare,
      clearCompare,
      sceneControls,
      updateSceneControls,
      focusSlotIn3D,
      cameraPresetVersion,
      studioInspectorOpen,
      studioInspectorTab,
      guideOpen,
      exportBuildJson,
      importBuildJson,
      toast,
      showToast,
    ],
  );

  return <ForgeContext.Provider value={value}>{children}</ForgeContext.Provider>;
};

export function useForge(): ForgeStateContextValue {
  const ctx = useContext(ForgeContext);
  if (!ctx) {
    throw new Error('useForge must be used within ForgeProvider');
  }
  return ctx;
}
