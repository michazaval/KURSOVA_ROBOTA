import type { ComponentCategory } from '../types/domain';

export const EXPLODE_DURATION_MS = 760;
export const GLASS_DURATION_MS = 300;
export const GLASS_CLEAR_PHASE = 0.34;
export const INSTALL_DURATION_MS = 520;
export const RETIRE_DURATION_MS = 220;
export const CAMERA_DURATION_MS = 480;
export const STUDIO_INTRO_DURATION_MS = 2500;
export const STUDIO_INTRO_FRAME = 'forge:studio-intro-frame';

/** Shared DOM contract between StudioView overlay panels and ForgeViewport3D safe-area camera framing. */
export const STUDIO_OVERLAY_ATTR = 'data-studio-overlay';
export const STUDIO_OVERLAY_ROLE = {
  leftRail: 'left-rail',
  rightInspector: 'right-inspector',
  bottomDock: 'bottom-dock',
} as const;

// Elapsed time drives one reversible playhead so reversing a command preserves the current pose.
export function advanceStage(progress: number, active: boolean, elapsedMs: number, durationMs: number) {
  const step = Math.max(0, elapsedMs) / durationMs;
  return active ? Math.min(1, progress + step) : Math.max(0, progress - step);
}

export function stagePhase(progress: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (progress - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

/**
 * Editorial ease-out curve aligned with docs/DESIGN.md (`cubic-bezier(0.22, 1, 0.36, 1)`):
 * brisk departure with a long, weighted settle.
 */
export function easeEditorial(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - u, 3.2);
}

export interface StudioIntroState {
  /** Normalized 0..1 progress of the full ~2.5s intro sequence. */
  progress: number;
  /** Tone-mapping exposure ramp (0.06 darkness -> targetExposure). */
  exposure: number;
  /** Rim light wakes first to carve the chassis silhouette out of darkness. */
  rimGain: number;
  /** Key & fill studio lights sweep on after the silhouette appears. */
  keyGain: number;
  /** Soft fill follows key light to lift the graphite midtones. */
  fillGain: number;
  /** Interior accent light fades in once the main studio rig is lit. */
  interiorGain: number;
  /** Camera arrival progress (0..1) from dramatic silhouette pose to working isometric pose. */
  cameraProgress: number;
  done: boolean;
}

export function computeIntroState(elapsedMs: number, targetExposure = 1.16): StudioIntroState {
  const progress = Math.max(0, Math.min(1, elapsedMs / STUDIO_INTRO_DURATION_MS));
  const rimGain = stagePhase(progress, 0.04, 0.42);
  const keyGain = stagePhase(progress, 0.2, 0.72);
  const fillGain = stagePhase(progress, 0.28, 0.78);
  const interiorGain = stagePhase(progress, 0.44, 0.88);
  const exposureRamp = stagePhase(progress, 0.0, 0.76);
  const exposure = 0.06 + (targetExposure - 0.06) * exposureRamp;
  const cameraProgress = easeEditorial(stagePhase(progress, 0.02, 1.0));
  return {
    progress,
    exposure,
    rimGain,
    keyGain,
    fillGain,
    interiorGain,
    cameraProgress,
    done: progress >= 1,
  };
}

/**
 * Per-slot physical installation travel vectors [dx, dy, dz] in meters:
 * - GPU: slides horizontally from the side into the PCIe slot
 * - MEMORY: drops straight down from above into the DIMM slots
 * - COOLER: seats onto the CPU socket from the front/above
 * - PSU: slides into the lower PSU bay from the rear
 * - CPU / MOTHERBOARD / STORAGE: seat along their mounting normal
 */
export const INSTALL_TRAVEL: Partial<Record<ComponentCategory, readonly [number, number, number]>> = {
  CPU: [0, 0.022, 0.058],
  MOTHERBOARD: [0, 0.02, 0.095],
  MEMORY: [0, 0.09, 0.022],
  STORAGE: [0, 0.036, 0.052],
  GPU: [0.014, 0.008, 0.145],
  COOLER: [0, 0.036, 0.115],
  PSU: [-0.15, 0, 0],
};

export function installSeatFraction(elapsedMs: number): number {
  const t = Math.max(0, Math.min(1, elapsedMs / INSTALL_DURATION_MS));
  if (t >= 1) return 0;
  // Two-beat mechanical seating: approach (0..42%) then final lock-in (42..100%) with editorial ease.
  const approach = easeEditorial(Math.min(1, t / 0.42));
  const lockIn = easeEditorial(Math.max(0, (t - 0.42) / 0.58));
  return Math.max(0, 1 - (0.32 * approach + 0.68 * lockIn));
}

export function computeInstallOffset(
  slot: ComponentCategory,
  elapsedMs: number,
): readonly [number, number, number] {
  const travel = INSTALL_TRAVEL[slot];
  if (!travel) return [0, 0, 0];
  const frac = installSeatFraction(elapsedMs);
  return [travel[0] * frac, travel[1] * frac, travel[2] * frac];
}

export function computeRetireOffset(
  slot: ComponentCategory,
  elapsedMs: number,
): { offset: readonly [number, number, number]; opacity: number; done: boolean } {
  const travel = INSTALL_TRAVEL[slot];
  const t = Math.max(0, Math.min(1, elapsedMs / RETIRE_DURATION_MS));
  const eased = easeEditorial(t);
  if (!travel) return { offset: [0, 0, 0], opacity: 1 - eased, done: t >= 1 };
  const scale = 0.85 * eased;
  return {
    offset: [travel[0] * scale, travel[1] * scale, travel[2] * scale],
    opacity: Math.max(0, 1 - eased),
    done: t >= 1,
  };
}

/** Adaptive studio quality ladder (no user toggle per docs/DESIGN.md). */
export interface AdaptiveQualityTierConfig {
  readonly tier: 0 | 1 | 2 | 3;
  readonly label: 'FULL' | 'NO_REFLECTION' | 'NO_SHADOWS' | 'LOW_DPR';
  readonly reflection: boolean;
  readonly shadows: boolean;
  readonly pixelRatioScale: number;
}

export const ADAPTIVE_QUALITY_TIERS: readonly AdaptiveQualityTierConfig[] = [
  { tier: 0, label: 'FULL', reflection: true, shadows: true, pixelRatioScale: 1.0 },
  { tier: 1, label: 'NO_REFLECTION', reflection: false, shadows: true, pixelRatioScale: 1.0 },
  { tier: 2, label: 'NO_SHADOWS', reflection: false, shadows: false, pixelRatioScale: 1.0 },
  { tier: 3, label: 'LOW_DPR', reflection: false, shadows: false, pixelRatioScale: 0.75 },
] as const;

export const ADAPTIVE_DOWNGRADE_P95_MS = 25;
export const ADAPTIVE_DOWNGRADE_HOLD_MS = 2500;
export const ADAPTIVE_UPGRADE_P95_MS = 18;
export const ADAPTIVE_UPGRADE_HOLD_MS = 8000;

export interface AdaptiveQualityState {
  tier: 0 | 1 | 2 | 3;
  highMsAccum: number;
  lowMsAccum: number;
}

export function createAdaptiveQualityState(): AdaptiveQualityState {
  return { tier: 0, highMsAccum: 0, lowMsAccum: 0 };
}

export function getAdaptiveQualityConfig(tier: number): AdaptiveQualityTierConfig {
  const clamped = Math.max(0, Math.min(ADAPTIVE_QUALITY_TIERS.length - 1, Math.round(tier)));
  return ADAPTIVE_QUALITY_TIERS[clamped];
}

export function stepAdaptiveQuality(
  state: AdaptiveQualityState,
  p95Ms: number,
  sampleWindowMs: number,
): AdaptiveQualityState {
  const dt = Math.max(0, sampleWindowMs);
  if (p95Ms > ADAPTIVE_DOWNGRADE_P95_MS) {
    const highMsAccum = state.highMsAccum + dt;
    if (highMsAccum >= ADAPTIVE_DOWNGRADE_HOLD_MS && state.tier < 3) {
      return {
        tier: (state.tier + 1) as 0 | 1 | 2 | 3,
        highMsAccum: 0,
        lowMsAccum: 0,
      };
    }
    return { tier: state.tier, highMsAccum, lowMsAccum: 0 };
  }

  if (p95Ms < ADAPTIVE_UPGRADE_P95_MS && state.tier > 0) {
    const lowMsAccum = state.lowMsAccum + dt;
    if (lowMsAccum >= ADAPTIVE_UPGRADE_HOLD_MS) {
      return {
        tier: (state.tier - 1) as 0 | 1 | 2 | 3,
        highMsAccum: 0,
        lowMsAccum: 0,
      };
    }
    return { tier: state.tier, highMsAccum: 0, lowMsAccum };
  }

  return { tier: state.tier, highMsAccum: 0, lowMsAccum: 0 };
}
