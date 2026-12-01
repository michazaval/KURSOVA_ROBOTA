import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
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
  SceneControlsState,
  SceneTelemetry,
  VisualConcept,
} from '../types/ui';
import {
  DEFAULT_DEMO_BUILD,
  DEMO_CATALOG,
  evaluateDemoFixturePreview,
  isCandidateCompatibleInPreview,
  parseBuildJson,
  serializeBuildJson,
} from '../data/demoFixtures';
import { startNonBlockingHealthMonitor } from '../data/apiClient';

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
  telemetry: SceneTelemetry | null;
  setTelemetry: (t: SceneTelemetry) => void;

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

const DEFAULT_FILTERS: CatalogFilters = {
  category: 'GPU',
  query: '',
  minPriceUah: null,
  maxPriceUah: null,
  maxLengthMm: null,
  socketFilter: 'ALL',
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
      filters.maxLengthMm !== null &&
      item.specs.lengthMm !== undefined &&
      item.specs.lengthMm > filters.maxLengthMm
    ) {
      return false;
    }
    if (
      filters.socketFilter !== 'ALL' &&
      item.specs.socket !== undefined &&
      item.specs.socket !== filters.socketFilter
    ) {
      return false;
    }
    if (filters.compatibleOnly) {
      if (!isCandidateCompatibleInPreview(item, currentSlots, catalog)) {
        return false;
      }
    }
    return true;
  });

  return [...matches].sort((a, b) => {
    switch (filters.sortBy) {
      case 'price_asc':
        return (a.offer.priceUah ?? Number.MAX_SAFE_INTEGER) - (b.offer.priceUah ?? Number.MAX_SAFE_INTEGER);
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

  const [catalog] = useState<ComponentDto[]>(DEMO_CATALOG);
  const [build, setBuild] = useState<PCBuildDto>(loadInitialBuild);
  const [selectedSlot, setSelectedSlotState] = useState<ComponentCategory>('GPU');
  const [lastInstalledSlot, setLastInstalledSlot] = useState<{
    slot: ComponentCategory;
    timestamp: number;
  } | null>(null);

  const [filters, setFilters] = useState<CatalogFilters>(DEFAULT_FILTERS);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [sceneControls, setSceneControls] = useState<SceneControlsState>(DEFAULT_SCENE_CONTROLS);
  const [telemetry, setTelemetry] = useState<SceneTelemetry | null>(null);
  const [health, setHealth] = useState<ServiceHealthDto>(INITIAL_HEALTH);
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

  // Apply visual concept & reduced-motion data attributes on documentElement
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

  // Persist build locally across reloads (FR04)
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

  // Keyboard shortcuts (NFR05): Alt+1 Studio, Alt+2 Workspace, Esc closes overlays/intro
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (introVisible) setIntroVisible(false);
        else if (copilotOpen) setCopilotOpen(false);
        else if (guideOpen) setGuideOpen(false);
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
      setLastInstalledSlot({ slot: category, timestamp: Date.now() });
    },
    [],
  );

  const applyPresetSlots = useCallback((name: string, slots: BuildSlots) => {
    setBuild((prev) => ({
      ...prev,
      name,
      updatedAt: new Date().toISOString(),
      slots: { ...slots },
    }));
    setLastInstalledSlot({ slot: 'GPU', timestamp: Date.now() });
    showToast(`Застосовано збірку «${name}»`);
  }, [showToast]);

  const renameBuild = useCallback((name: string) => {
    setBuild((prev) => ({
      ...prev,
      name,
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const updateFilters = useCallback((patch: Partial<CatalogFilters>) => {
    setFilters((prev) => {
      const next = { ...prev, ...patch };
      if (patch.category && patch.category !== prev.category) {
        setSelectedSlotState(patch.category);
      }
      return next;
    });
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
  }, []);

  const validation = useMemo(
    () => evaluateDemoFixturePreview(build.slots, catalog),
    [build.slots, catalog],
  );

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
      telemetry,
      setTelemetry,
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
      telemetry,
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
