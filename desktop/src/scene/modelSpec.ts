import type { ComponentSpecs } from '../types/domain';

/**
 * Spec-driven geometry parameters for the 3D scene (Design 1.0, #102).
 * Pure functions: catalog specs in, millimetres and counts out, so each model
 * matches the selected part (a 240 mm AIO shows a 240 mm radiator).
 */

export interface CoolerGeometry {
  kind: 'AIO' | 'AIR';
  /** Radiator length in mm (AIO only; 0 for air coolers). */
  radiatorMm: number;
  /** Fan frame size in mm: 140 for 280/420 radiators, otherwise 120. */
  fanMm: number;
  fanCount: number;
  /** Air cooler height in mm (0 for AIO). */
  heightMm: number;
}

const AIO_SIZES = [120, 240, 280, 360, 420] as const;

export function coolerGeometry(specs: ComponentSpecs): CoolerGeometry {
  const isAio = specs.coolerType === 'AIO' || specs.coolerType === 'AIO_360';
  if (!isAio) {
    const heightMm = clamp(specs.coolerHeightMm ?? 155, 40, 170);
    return { kind: 'AIR', radiatorMm: 0, fanMm: 120, fanCount: heightMm >= 150 ? 2 : 1, heightMm };
  }
  const fallback = specs.coolerType === 'AIO_360' ? 360 : 240;
  const radiatorMm = nearest(specs.radiatorSizeMm ?? fallback, AIO_SIZES);
  const fanMm = radiatorMm % 140 === 0 ? 140 : 120;
  return { kind: 'AIO', radiatorMm, fanMm, fanCount: Math.max(1, Math.round(radiatorMm / fanMm)), heightMm: 0 };
}

/** Number of memory sticks from the kit's module count (1–4, default 2). */
export function memoryStickCount(specs: ComponentSpecs): number {
  return Math.round(clamp(specs.memorySticks ?? 2, 1, 4));
}

/** Board slots populated for a stick count, following the usual A2/B2-first order. */
export function memorySlotIndices(count: number): number[] {
  switch (count) {
    case 1:
      return [1];
    case 2:
      return [1, 3];
    case 3:
      return [0, 1, 3];
    default:
      return [0, 1, 2, 3];
  }
}

/**
 * GPU fan count: taken from the model name when it states it ("VENTUS 2X", "3X", "TRIO", "DUAL"),
 * otherwise estimated from card length (short cards dual-fan, long ones triple-fan).
 */
export function gpuFanCount(name: string, specs: ComponentSpecs): number {
  const n = name.toUpperCase();
  const stated = /\b([123])X\b/.exec(n);
  if (stated) return Number(stated[1]);
  if (/\bTRIO\b/.test(n)) return 3;
  if (/\bDUAL\b|\bTWIN\b/.test(n)) return 2;
  return (specs.lengthMm ?? 300) < 240 ? 2 : 3;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function nearest(v: number, options: readonly number[]): number {
  return options.reduce((best, o) => (Math.abs(o - v) < Math.abs(best - v) ? o : best), options[0]);
}
