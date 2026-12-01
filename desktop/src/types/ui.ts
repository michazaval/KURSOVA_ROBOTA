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
  maxLengthMm: number | null;
  socketFilter: 'ALL' | 'AM5' | 'LGA1700';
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
