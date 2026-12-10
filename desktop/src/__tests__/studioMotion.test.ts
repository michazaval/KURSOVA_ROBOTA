import { describe, expect, it } from 'vitest';
import {
  ADAPTIVE_DOWNGRADE_HOLD_MS,
  ADAPTIVE_QUALITY_TIERS,
  ADAPTIVE_UPGRADE_HOLD_MS,
  advanceStage,
  computeInstallOffset,
  computeIntroState,
  computeRetireOffset,
  createAdaptiveQualityState,
  EXPLODE_DURATION_MS,
  getAdaptiveQualityConfig,
  GLASS_CLEAR_PHASE,
  INSTALL_DURATION_MS,
  RETIRE_DURATION_MS,
  stagePhase,
  stepAdaptiveQuality,
  STUDIO_INTRO_DURATION_MS,
} from '../scene/studioMotion';

const advance = (progress: number, exploded: boolean, elapsedMs: number) =>
  advanceStage(progress, exploded, elapsedMs, EXPLODE_DURATION_MS);
const glass = (progress: number) => stagePhase(progress, 0, GLASS_CLEAR_PHASE);
const parts = (progress: number) => stagePhase(progress, GLASS_CLEAR_PHASE, 1);

describe('Studio disassembly', () => {
  it('clears the glass before moving the parts and seats the parts before returning the glass', () => {
    const opening = advance(0, true, 150);
    expect(glass(opening)).toBeGreaterThan(0);
    expect(glass(opening)).toBeLessThan(1);
    expect(parts(opening)).toBe(0);
    const separating = advance(opening, true, 250);
    expect(glass(separating)).toBe(1);
    expect(parts(separating)).toBeGreaterThan(0);
    const reassembling = advance(1, false, 300);
    expect(glass(reassembling)).toBe(1);
    expect(parts(reassembling)).toBeLessThan(1);
    expect(parts(reassembling)).toBeGreaterThan(0);
    const closing = advance(reassembling, false, 300);
    expect(parts(closing)).toBe(0);
    expect(glass(closing)).toBeLessThan(1);
  });

  it('reverses from the same playhead and lands at exact endpoints', () => {
    const opening = advance(0, true, 400);
    expect(advance(opening, false, 0)).toBe(opening);
    const reversing = advance(opening, false, 160);
    expect(advance(reversing, true, 160)).toBeCloseTo(opening);
    expect(advance(reversing, true, 1000)).toBe(1);
    expect(advance(reversing, false, 1000)).toBe(0);
  });
});

describe('3D studio intro (~2.5s) and install/retire trajectories (#128)', () => {
  it('stages rim -> key -> fill -> interior light activation across ~2.5s intro', () => {
    expect(STUDIO_INTRO_DURATION_MS).toBeGreaterThanOrEqual(2200);
    expect(STUDIO_INTRO_DURATION_MS).toBeLessThanOrEqual(2800);

    const start = computeIntroState(0, 1.16);
    expect(start.exposure).toBeLessThan(0.15);
    expect(start.rimGain).toBe(0);
    expect(start.keyGain).toBe(0);
    expect(start.done).toBe(false);

    // Rim light wakes before key & interior lights
    const early = computeIntroState(STUDIO_INTRO_DURATION_MS * 0.22, 1.16);
    expect(early.rimGain).toBeGreaterThan(early.keyGain);
    expect(early.interiorGain).toBe(0);

    const end = computeIntroState(STUDIO_INTRO_DURATION_MS, 1.16);
    expect(end.done).toBe(true);
    expect(end.exposure).toBeCloseTo(1.16);
    expect(end.rimGain).toBe(1);
    expect(end.keyGain).toBe(1);
    expect(end.fillGain).toBe(1);
    expect(end.interiorGain).toBe(1);
    expect(end.cameraProgress).toBe(1);
  });

  it('animates GPU from side, RAM from above, PSU from rear within 400-600 ms and retires old parts', () => {
    expect(INSTALL_DURATION_MS).toBeGreaterThanOrEqual(400);
    expect(INSTALL_DURATION_MS).toBeLessThanOrEqual(600);

    const gpuStart = computeInstallOffset('GPU', 0);
    expect(gpuStart[2]).toBeGreaterThan(0.08);
    expect(computeInstallOffset('GPU', INSTALL_DURATION_MS)).toEqual([0, 0, 0]);

    const ramStart = computeInstallOffset('MEMORY', 0);
    expect(ramStart[1]).toBeGreaterThan(0.05); // drops from above

    const psuStart = computeInstallOffset('PSU', 0);
    expect(psuStart[0]).toBeLessThan(-0.08); // slides in from rear

    const retMid = computeRetireOffset('GPU', RETIRE_DURATION_MS * 0.5);
    expect(retMid.done).toBe(false);
    expect(retMid.offset[2]).toBeGreaterThan(0);
    expect(computeRetireOffset('GPU', RETIRE_DURATION_MS).done).toBe(true);
  });
});

describe('Adaptive quality ladder (p95 > 25 ms) (#128)', () => {
  it('steps down reflection -> shadows -> pixel ratio when p95 > 25 ms is sustained', () => {
    expect(ADAPTIVE_QUALITY_TIERS).toHaveLength(4);
    expect(getAdaptiveQualityConfig(0)).toMatchObject({ reflection: true, shadows: true, pixelRatioScale: 1 });
    expect(getAdaptiveQualityConfig(1)).toMatchObject({ reflection: false, shadows: true, pixelRatioScale: 1 });
    expect(getAdaptiveQualityConfig(2)).toMatchObject({ reflection: false, shadows: false, pixelRatioScale: 1 });
    expect(getAdaptiveQualityConfig(3)).toMatchObject({ reflection: false, shadows: false, pixelRatioScale: 0.75 });

    let state = createAdaptiveQualityState();
    // Brief single spike must NOT downgrade
    state = stepAdaptiveQuality(state, 32, 500);
    expect(state.tier).toBe(0);
    state = stepAdaptiveQuality(state, 16, 500);
    expect(state.tier).toBe(0);
    expect(state.highMsAccum).toBe(0);

    // Sustained > 25 ms steps down tier by tier: 0 -> 1 -> 2 -> 3
    for (let expectedTier = 1; expectedTier <= 3; expectedTier++) {
      for (let elapsed = 0; elapsed < ADAPTIVE_DOWNGRADE_HOLD_MS; elapsed += 500) {
        state = stepAdaptiveQuality(state, 29, 500);
      }
      expect(state.tier).toBe(expectedTier);
    }

    // Never drops below tier 3
    state = stepAdaptiveQuality(state, 40, ADAPTIVE_DOWNGRADE_HOLD_MS * 2);
    expect(state.tier).toBe(3);

    // Sustained < 18 ms upgrades back step by step with hysteresis
    for (let expectedTier = 2; expectedTier >= 0; expectedTier--) {
      for (let elapsed = 0; elapsed < ADAPTIVE_UPGRADE_HOLD_MS; elapsed += 500) {
        state = stepAdaptiveQuality(state, 14, 500);
      }
      expect(state.tier).toBe(expectedTier);
    }
  });
});
