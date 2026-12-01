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
  BuildSlots,
  BuildValidationDto,
  ComponentCategory,
  ComponentDto,
  PCBuildDto,
  ServiceHealthDto,
} from '../types/domain';
import type {
  CameraPreset,
  CatalogFilters,
  ExperienceMode,
  LayoutMode,
  SavedCameraState,
  SceneControlsState,
  VisualConcept,
} from '../types/ui';
import {
  DEFAULT_DEMO_BUILD,
  DEMO_CATALOG,
  evaluateCandidateSeverityInPreview,
  evaluateDemoFixturePreview,
  parseBuildJson,
  serializeBuildJson,
} from '../data/demoFixtures';
import {
  loadCatalog,
  startNonBlockingHealthMonitor,
  validateBuildWithFallback,
} from '../data/apiClient';

const STORAGE_KEY_BUILD = 'forge.build.v1';
const STORAGE_KEY_CONCEPT = 'forge.concept.v1';
const STORAGE_KEY_REDUCED_MOTION = 'forge.reducedMotion.v1';

export interface ForgeStateContextValue {
  layout: LayoutMode;
  setLayout: (layout: LayoutMode) => void;
  concept: VisualConcept;
  setConcept: (concept: VisualConcept) => void;
  experience: ExperienceMode;
  setExperience: (mode: ExperienceMode) => void;
  reducedMotion: boolean;
  setReducedMotion: (val: boolean) => void;
  introVisible: boolean;
  dismissIntro: () => void;

  catalog: ComponentDto[];
  build: PCBuildDto;
  validation: BuildValidationDto;
  selectedSlot: ComponentCategory;
  setSelectedSlot: (slot: ComponentCategory) => void;
  selectComponent: (category: ComponentCategory, componentId: string | null) => void;
  applyPresetSlots: (name: string, slots: BuildSlots) => void;
  renameBuild: (name: string) => void;
  commitBuildName: () => void;
  lastInstalledSlot: { slot: ComponentCategory; timestamp: number } | null;

  filters: CatalogFilters;
  updateFilters: (patch: Partial<CatalogFilters>) => void;
  resetFilters: () => void;
  filteredCatalog: ComponentDto[];

  compareIds: string[];
  toggleCompare: (componentId: string) => void;
  clearCompare: () => void;

  sceneControls: SceneControlsState;
  updateSceneControls: (patch: Partial<SceneControlsState>) => void;
  focusSlotIn3D: (slot: ComponentCategory) => void;
  cameraPresetVersion: number;
  savedCameraRef: React.MutableRefObject<SavedCameraState | null>;

  // Preserved Studio inspector state across Studio <-> Workspace switches (FR06)
  studioInspectorOpen: boolean;
  setStudioInspectorOpen: (open: boolean) => void;
  studioInspectorTab: 'swap' | 'diagnostics';
  setStudioInspectorTab: (tab: 'swap' | 'diagnostics') => void;

  health: ServiceHealthDto;
  copilotOpen: boolean;
  setCopilotOpen: (open: boolean) => void;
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
  minPriceUah: null,
  maxPriceUah: null,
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
  compatibleOnly: false,
  sortBy: 'price_asc',
};

const DEFAULT_SCENE_CONTROLS: SceneControlsState = {
  cameraPreset: 'hero',
  glassRemoved: false,
  exploded: false,
  accentLighting: true,
  showAirflow: false,
  showTelemetry: true,
};

const INITIAL_HEALTH: ServiceHealthDto = {
  networkMode: 'OFFLINE',
  localJavaAvailable: false,
  marketService: 'UNAVAILABLE',
  copilotService: 'UNAVAILABLE',
  lastCheckedAt: null,
  retryInSeconds: null,
  detailUk: 'Перевірка локального Java Core та з’єднання у фоновому режимі…',
};

const ForgeContext = createContext<ForgeStateContextValue | null>(null);

function loadInitialBuild(): PCBuildDto {
  if (typeof window === 'undefined') return DEFAULT_DEMO_BUILD;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_BUILD);
    if (!raw) return DEFAULT_DEMO_BUILD;
    const parsed = parseBuildJson(raw, DEMO_CATALOG);
    return parsed.ok ? parsed.build : DEFAULT_DEMO_BUILD;
  } catch {
    return DEFAULT_DEMO_BUILD;
  }
}

function loadInitialConcept(): VisualConcept {
  if (typeof window === 'undefined') return 'obsidian';
  const saved = window.localStorage.getItem(STORAGE_KEY_CONCEPT);
  if (saved === 'obsidian' || saved === 'titanium' || saved === 'kinetic') {
    return saved;
  }
  return 'obsidian';
}

function loadInitialReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  const saved = window.localStorage.getItem(STORAGE_KEY_REDUCED_MOTION);
  if (saved === 'true') return true;
  if (saved === 'false') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export function filterAndSortCatalog(
  catalog: ComponentDto[],
  filters: CatalogFilters,
  currentSlots: BuildSlots,
): ComponentDto[] {
  const q = filters.query.trim().toLowerCase();

  const matches = catalog.filter((item) => {
    if (item.category !== filters.category) return false;
    if (q.length > 0) {
      const hay = `${item.name} ${item.brand} ${item.summaryUk} ${item.tierUk}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    const price = item.offer.priceUah;
    if (filters.minPriceUah !== null && (price === null || price < filters.minPriceUah)) {
      return false;
    }
    if (filters.maxPriceUah !== null && (price === null || price > filters.maxPriceUah)) {
      return false;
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
      item.specs.tdpW !== undefined &&
      item.specs.tdpW > filters.maxTdpW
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
      item.category === 'RAM' &&
      item.specs.memoryType !== filters.memoryTypeFilter
    ) {
      return false;
    }
    if (
      filters.minRamCapacityGb !== null &&
      item.category === 'RAM' &&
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
      filters.minReadSpeedMb !== null &&
      item.category === 'STORAGE' &&
      (item.specs.readSpeedMb ?? 0) < filters.minReadSpeedMb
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
    if (
      filters.coolerTypeFilter !== 'ALL' &&
      item.category === 'COOLER' &&
      item.specs.coolerType !== filters.coolerTypeFilter
    ) {
      return false;
    }
    if (
      filters.maxCoolerHeightMm !== null &&
      item.category === 'COOLER' &&
      (item.specs.coolerHeightMm ?? Number.MAX_SAFE_INTEGER) > filters.maxCoolerHeightMm
    ) {
      return false;
    }
    if (filters.compatibleOnly) {
      const severity = evaluateCandidateSeverityInPreview(item, currentSlots, catalog);
      if (severity === 'CONFLICT') return false;
    }
    return true;
  });

  return [...matches].sort((a, b) => {
    switch (filters.sortBy) {
      case 'price_asc':
        return (
          (a.offer.priceUah ?? Number.MAX_SAFE_INTEGER) -
          (b.offer.priceUah ?? Number.MAX_SAFE_INTEGER)
        );
      case 'price_desc':
        return (b.offer.priceUah ?? -1) - (a.offer.priceUah ?? -1);
      case 'power_desc':
        return (b.specs.tdpW ?? b.specs.wattageW ?? 0) - (a.specs.tdpW ?? a.specs.wattageW ?? 0);
      case 'name_asc':
        return a.name.localeCompare(b.name, 'uk');
    }
  });
}

export const ForgeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [layout, setLayout] = useState<LayoutMode>('studio');
  const [concept, setConceptState] = useState<VisualConcept>(loadInitialConcept);
  const [experience, setExperience] = useState<ExperienceMode>('expert');
  const [reducedMotion, setReducedMotionState] = useState<boolean>(loadInitialReducedMotion);
  const [introVisible, setIntroVisible] = useState<boolean>(() => !loadInitialReducedMotion());

  const [catalog, setCatalog] = useState<ComponentDto[]>(DEMO_CATALOG);
  const [build, setBuild] = useState<PCBuildDto>(loadInitialBuild);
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
  const [studioInspectorTab, setStudioInspectorTab] = useState<'swap' | 'diagnostics'>('swap');

  const [health, setHealth] = useState<ServiceHealthDto>(INITIAL_HEALTH);
  const [remoteValidation, setRemoteValidation] = useState<BuildValidationDto | null>(null);
  const [copilotOpen, setCopilotOpen] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    document.documentElement.setAttribute('data-concept', concept);
    try {
      window.localStorage.setItem(STORAGE_KEY_CONCEPT, concept);
    } catch {
      // Ignore storage quota errors
    }
  }, [concept]);

  useEffect(() => {
    document.documentElement.setAttribute('data-reduced-motion', reducedMotion ? 'true' : 'false');
    try {
      window.localStorage.setItem(STORAGE_KEY_REDUCED_MOTION, String(reducedMotion));
    } catch {
      // Ignore
    }
  }, [reducedMotion]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_BUILD, serializeBuildJson(build));
    } catch {
      // Ignore
    }
  }, [build]);

  // Non-blocking background health probe (FR12 / NFR03)
  useEffect(() => {
    return startNonBlockingHealthMonitor(setHealth);
  }, []);

  // Sync catalog from local Java API automatically when available, canceling stale requests (NFR03)
  useEffect(() => {
    if (!health.localJavaAvailable) return;
    const controller = new AbortController();
    void loadCatalog(true, controller.signal).then((items) => {
      if (!controller.signal.aborted) {
        setCatalog(items);
      }
    });
    return () => controller.abort();
  }, [health.localJavaAvailable]);

  // Validate build against authoritative Java API when available, canceling stale calls (NFR03)
  useEffect(() => {
    if (!health.localJavaAvailable) {
      setRemoteValidation(null);
      return;
    }
    const controller = new AbortController();
    void validateBuildWithFallback(build.slots, catalog, true, controller.signal).then((res) => {
      if (!controller.signal.aborted) {
        setRemoteValidation(res);
      }
    });
    return () => controller.abort();
  }, [build.slots, catalog, health.localJavaAvailable]);

  // Keyboard shortcuts (NFR05): Alt+1 Studio, Alt+2 Workspace, Esc/Space closes intro/overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (introVisible) setIntroVisible(false);
        else if (copilotOpen) setCopilotOpen(false);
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
  }, [introVisible, copilotOpen, guideOpen]);

  const setConcept = useCallback((next: VisualConcept) => {
    setConceptState(next);
  }, []);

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
      setBuild((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        slots: {
          ...prev.slots,
          [category]: componentId,
        },
      }));
      setSelectedSlotState(category);
      if (componentId !== null) {
        setLastInstalledSlot({ slot: category, timestamp: Date.now() });
      }
    },
    [],
  );

  const applyPresetSlots = useCallback(
    (name: string, slots: BuildSlots) => {
      setBuild((prev) => ({
        ...prev,
        name,
        updatedAt: new Date().toISOString(),
        slots: { ...slots },
      }));
      setLastInstalledSlot({ slot: 'GPU', timestamp: Date.now() });
      showToast(`Застосовано збірку «${name}»`);
    },
    [showToast],
  );

  // Preserve spaces and empty intermediate state while typing; trim/fallback only on commitBuildName (blur/Enter)
  const renameBuild = useCallback((name: string) => {
    setBuild((prev) => ({
      ...prev,
      name: name.slice(0, 80),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const commitBuildName = useCallback(() => {
    setBuild((prev) => {
      const trimmed = prev.name.trim().slice(0, 80);
      const nextName = trimmed.length > 0 ? trimmed : DEFAULT_DEMO_BUILD.name;
      if (nextName === prev.name) return prev;
      return {
        ...prev,
        name: nextName,
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  // StrictMode-pure filter update (no nested setState inside updater)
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
      RAM: 'cpu',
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

  const previewValidation = useMemo(
    () => evaluateDemoFixturePreview(build.slots, catalog),
    [build.slots, catalog],
  );

  const validation = remoteValidation ?? previewValidation;

  const filteredCatalog = useMemo(
    () => filterAndSortCatalog(catalog, filters, build.slots),
    [catalog, filters, build.slots],
  );

  const exportBuildJson = useCallback(() => serializeBuildJson(build), [build]);

  const importBuildJson = useCallback(
    (raw: string): { ok: true } | { ok: false; errorUk: string } => {
      const result = parseBuildJson(raw, catalog);
      if (!result.ok) {
        return result;
      }
      setBuild(result.build);
      showToast(`Збірку «${result.build.name}» імпортовано`);
      return { ok: true };
    },
    [catalog, showToast],
  );

  const value = useMemo<ForgeStateContextValue>(
    () => ({
      layout,
      setLayout,
      concept,
      setConcept,
      experience,
      setExperience,
      reducedMotion,
      setReducedMotion,
      introVisible,
      dismissIntro,
      catalog,
      build,
      validation,
      selectedSlot,
      setSelectedSlot,
      selectComponent,
      applyPresetSlots,
      renameBuild,
      commitBuildName,
      lastInstalledSlot,
      filters,
      updateFilters,
      resetFilters,
      filteredCatalog,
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
      health,
      copilotOpen,
      setCopilotOpen,
      guideOpen,
      setGuideOpen,
      exportBuildJson,
      importBuildJson,
      toast,
      showToast,
    }),
    [
      layout,
      concept,
      experience,
      reducedMotion,
      introVisible,
      dismissIntro,
      catalog,
      build,
      validation,
      selectedSlot,
      setSelectedSlot,
      selectComponent,
      applyPresetSlots,
      renameBuild,
      commitBuildName,
      lastInstalledSlot,
      filters,
      updateFilters,
      resetFilters,
      filteredCatalog,
      compareIds,
      toggleCompare,
      clearCompare,
      sceneControls,
      updateSceneControls,
      focusSlotIn3D,
      cameraPresetVersion,
      studioInspectorOpen,
      studioInspectorTab,
      health,
      copilotOpen,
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
  if (!ctx) throw new Error('useForge must be used within ForgeProvider');
  return ctx;
}
