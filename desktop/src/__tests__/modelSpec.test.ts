import { describe, expect, it } from 'vitest';
import { coolerGeometry, gpuFanCount, memoryModuleProfile, memorySlotIndices, memoryStickCount, motherboardProfile, radiatorBodyMm } from '../scene/modelSpec';

describe('spec-driven 3D geometry (#102)', () => {
  it.each([
    [240, 120, 2],
    [280, 140, 2],
    [360, 120, 3],
    [420, 140, 3],
    [120, 120, 1],
    [140, 140, 1],
  ])('AIO %i mm shows a %i mm fan frame x%i', (radiatorSizeMm, fanMm, fanCount) => {
    const g = coolerGeometry({ coolerType: 'AIO', radiatorSizeMm });
    expect(g).toMatchObject({ kind: 'AIO', radiatorMm: radiatorSizeMm, fanMm, fanCount });
  });

  it('an AIO without a size falls back to 240 mm, not 360', () => {
    expect(coolerGeometry({ coolerType: 'AIO' }).radiatorMm).toBe(240);
  });

  it('distinguishes the Arctic radiator body from the nominal mounting size', () => {
    expect(radiatorBodyMm('arctic-acfre00134a', 240)).toBe(277);
    expect(radiatorBodyMm('arctic-acfre00137a', 420)).toBe(458);
    expect(radiatorBodyMm('arctic-acfre00134a', 280)).toBe(310);
  });

  it('distinguishes Kingston Beast RGB kits by part number', () => {
    expect(memoryModuleProfile('Kingston FURY Beast 32 GB (KF560C36BBE2K2-32)'))
      .toEqual({ hasDiffuser: false, heightMm: 34.9 });
    expect(memoryModuleProfile('Kingston FURY Beast 64 GB (KF560C30BBEAK2-64)'))
      .toEqual({ hasDiffuser: true, heightMm: 42.23 });
  });

  it('uses the narrower Mini-ITX board and its two memory positions', () => {
    expect(motherboardProfile('MINI_ITX')).toMatchObject({ width: 0.17, height: 0.17, dimmSlots: 2 });
    expect(motherboardProfile('MICRO_ATX').height).toBe(0.244);
    expect(motherboardProfile('ATX').height).toBe(0.305);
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
