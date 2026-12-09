import type { ComponentCategory } from '../types/domain';

export const EXPLODE_DURATION_MS = 760;
export const GLASS_DURATION_MS = 300;
export const GLASS_CLEAR_PHASE = 0.34;
export const INSTALL_DURATION_MS = 540;

// Elapsed time drives one reversible playhead so reversing a command preserves the current pose.
export function advanceStage(progress: number, active: boolean, elapsedMs: number, durationMs: number) {
  const step = Math.max(0, elapsedMs) / durationMs;
  return active ? Math.min(1, progress + step) : Math.max(0, progress - step);
}

export function stagePhase(progress: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (progress - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// CPU, DIMMs and the GPU seat toward the board. The PSU slides in from the rear.
export const INSTALL_TRAVEL: Partial<Record<ComponentCategory, readonly [number, number]>> = {
  CPU: [0, 0.032],
  MOTHERBOARD: [0, 0.054],
  MEMORY: [0, 0.046],
  STORAGE: [0, 0.035],
  GPU: [0, 0.094],
  COOLER: [0, 0.064],
  PSU: [-0.08, 0],
};
