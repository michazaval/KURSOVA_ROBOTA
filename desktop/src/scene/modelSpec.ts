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

const AIO_SIZES = [120, 140, 240, 280, 360, 420] as const;

const liquidFreezerBodies = new Map<string, [nominal: number, body: number]>([
  ['arctic-acfre00134a', [240, 277]],
  ['arctic-acfre00135a', [280, 317]],
  ['arctic-acfre00136a', [360, 398]],
  ['arctic-acfre00137a', [420, 458]],
]);

/** Mounting size describes the fan span. Radiator end tanks add to the enclosure length. */
export function radiatorBodyMm(componentId: string, nominalMm: number): number {
  const measured = liquidFreezerBodies.get(componentId);
  return measured?.[0] === nominalMm ? measured[1] : nominalMm + 30;
}

export function memoryModuleProfile(name: string) {
  // Kingston parts expose RGB either in the name or via the Beast DDR5 part number.
  const hasDiffuser = /\bRGB\b|\bKF5\d{2}C\d{2}BBEA(?:K\d+)?-\d+\b/i.test(name);
  const isFuryBeastDdr5 = /\bFURY\s+BEAST\b.*\bKF5/i.test(name);
  const heightMm = isFuryBeastDdr5 ? (hasDiffuser ? 42.23 : 34.9) : (hasDiffuser ? 44 : 35);
  return { hasDiffuser, heightMm };
}

export function motherboardProfile(formFactor: ComponentSpecs['formFactor']) {
  switch (formFactor) {
    case 'MINI_ITX':
      return { width: 0.17, height: 0.17, dimmSlots: 2, expansionSlots: 1 };
    case 'MICRO_ATX':
      return { width: 0.244, height: 0.244, dimmSlots: 4, expansionSlots: 2 };
    case 'E_ATX':
      return { width: 0.305, height: 0.305, dimmSlots: 4, expansionSlots: 3 };
    default:
      return { width: 0.244, height: 0.305, dimmSlots: 4, expansionSlots: 3 };
  }
}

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
