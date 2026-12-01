import type { ComponentCategory } from './domain';

export type LayoutMode = 'studio' | 'workspace';

export type VisualConcept = 'obsidian' | 'titanium' | 'kinetic';

export type ExperienceMode = 'beginner' | 'expert';

export type CameraPreset = 'hero' | 'front' | 'interior' | 'gpu' | 'cpu';

export interface CatalogFilters {
  category: ComponentCategory;
  query: string;
  minPriceUah: number | null;
  maxPriceUah: number | null;
  // Category-specific filters & ranges (FR03: >= 2 per category)
  socketFilter: 'ALL' | 'AM5' | 'LGA1700';
  maxTdpW: number | null;
  minM2Slots: number | null;
  maxLengthMm: number | null;
  minVramGb: number | null;
  memoryTypeFilter: 'ALL' | 'DDR5' | 'DDR4';
  minRamCapacityGb: number | null;
  minStorageCapacityGb: number | null;
  minReadSpeedMb: number | null;
  minWattageW: number | null;
  atx31Only: boolean;
  minGpuClearanceMm: number | null;
  minRadiatorMm: number | null;
  coolerTypeFilter: 'ALL' | 'AIR' | 'AIO_360';
  maxCoolerHeightMm: number | null;
  compatibleOnly: boolean;
  sortBy: 'price_asc' | 'price_desc' | 'name_asc' | 'power_desc';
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

export interface SceneControlsState {
  cameraPreset: CameraPreset;
  glassRemoved: boolean;
  exploded: boolean;
  accentLighting: boolean;
  showAirflow: boolean;
  showTelemetry: boolean;
}

export interface SavedCameraState {
  pos: [number, number, number];
  target: [number, number, number];
  azimuthDeg: number;
  elevationDeg: number;
}
