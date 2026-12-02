import type { ComponentCategory, StorageInterface } from './domain';

export type LayoutMode = 'studio' | 'workspace';

export type ExperienceMode = 'beginner' | 'expert';

export type CameraPreset = 'hero' | 'front' | 'interior' | 'gpu' | 'cpu';

/**
 * Catalog filters aligned with Claude PR #6 (`GET /api/v1/catalog/components`):
 * Components carry typed technical specifications only (no prices on Component; local prices are separate).
 * Every category provides >= 2 category-specific spec filters/ranges (FR03).
 */
export interface CatalogFilters {
  category: ComponentCategory;
  query: string;
  socketFilter: 'ALL' | 'AM5' | 'AM4' | 'LGA1700';
  maxTdpW: number | null;
  minM2Slots: number | null;
  maxLengthMm: number | null;
  minVramGb: number | null;
  memoryTypeFilter: 'ALL' | 'DDR5' | 'DDR4';
  minRamCapacityGb: number | null;
  minStorageCapacityGb: number | null;
  storageInterfaceFilter: 'ALL' | StorageInterface;
  minWattageW: number | null;
  atx31Only: boolean;
  minGpuClearanceMm: number | null;
  minRadiatorMm: number | null;
  coolerTypeFilter: 'ALL' | 'AIR' | 'AIO_360';
  maxCoolerHeightMm: number | null;
  compatibleOnly: boolean;
  sortBy: 'name_asc' | 'power_desc' | 'price_asc' | 'price_desc';
}

export interface SceneTelemetry {
  fps: number;
  frameTimeMs: number;
  p95FrameTimeMs: number;
  drawCalls: number;
  triangles: number;
  width: number;
  height: number;
  dpr: number;
  gpuRenderer: string;
  modeLabel: 'ULTRA';
}

/** PRD v1.2 FR07/FR13: airflow & cables removed from scope; Ultra-only (no quality presets) */
export interface SceneControlsState {
  cameraPreset: CameraPreset;
  glassRemoved: boolean;
  exploded: boolean;
  accentLighting: boolean;
  showTelemetry: boolean;
}

export interface SavedCameraState {
  pos: [number, number, number];
  target: [number, number, number];
}
