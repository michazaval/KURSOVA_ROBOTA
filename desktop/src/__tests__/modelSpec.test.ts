import { describe, expect, it } from 'vitest';
import { coolerGeometry, gpuFanCount, memorySlotIndices, memoryStickCount } from '../scene/modelSpec';

describe('spec-driven 3D geometry (#102)', () => {
  it.each([
    [240, 120, 2],
    [280, 140, 2],
    [360, 120, 3],
    [420, 140, 3],
    [120, 120, 1],
  ])('AIO %i mm shows a %i mm fan frame x%i', (radiatorSizeMm, fanMm, fanCount) => {
    const g = coolerGeometry({ coolerType: 'AIO', radiatorSizeMm });
    expect(g).toMatchObject({ kind: 'AIO', radiatorMm: radiatorSizeMm, fanMm, fanCount });
  });

  it('an AIO without a size falls back to 240 mm, not 360', () => {
    expect(coolerGeometry({ coolerType: 'AIO' }).radiatorMm).toBe(240);
  });

  it('air coolers keep their real height', () => {
    expect(coolerGeometry({ coolerType: 'AIR', coolerHeightMm: 159 })).toMatchObject({ kind: 'AIR', heightMm: 159, radiatorMm: 0 });
  });

  it('memory stick count follows the kit modules', () => {
    expect(memoryStickCount({ memorySticks: 1 })).toBe(1);
    expect(memoryStickCount({ memorySticks: 4 })).toBe(4);
    expect(memoryStickCount({})).toBe(2);
    expect(memorySlotIndices(2)).toEqual([1, 3]);
    expect(memorySlotIndices(4)).toEqual([0, 1, 2, 3]);
  });

  it('GPU fan count comes from the model name, else from length', () => {
    expect(gpuFanCount('MSI GeForce RTX 5050 8G VENTUS 2X OC', { lengthMm: 197 })).toBe(2);
    expect(gpuFanCount('MSI GeForce RTX 5070 Ti 16G VENTUS 3X OC', { lengthMm: 303 })).toBe(3);
    expect(gpuFanCount('MSI GeForce RTX 5080 16G GAMING TRIO', { lengthMm: 338 })).toBe(3);
    expect(gpuFanCount('Some GPU', { lengthMm: 230 })).toBe(2);
    expect(gpuFanCount('Some GPU', { lengthMm: 320 })).toBe(3);
  });
});
