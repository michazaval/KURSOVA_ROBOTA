import { describe, expect, it } from 'vitest';
import { advanceStage, EXPLODE_DURATION_MS, GLASS_CLEAR_PHASE, stagePhase } from '../scene/studioMotion';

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
