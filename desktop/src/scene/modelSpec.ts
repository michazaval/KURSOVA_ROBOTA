import type { ComponentSpecs } from '../types/domain';

/**
 * Spec-driven geometry parameters for the 3D scene (Design 1.0, #102 & Pass 2, #111).
 * Pure functions: catalog specs in, millimetres, profiles and counts out, so each model
 * matches the selected part (form factor, socket package, RGB profile, storage type, PSU depth, case family).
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

export interface CoolerVisualProfile {
  /** Tower/shroud finish: silver aluminum (Freezer 36) vs stealth matte black (Black / A-RGB Black / LF III). */
  finish: 'silver' | 'black';
  /** Whether cooler fans / top accent have A-RGB lighting. */
  hasRgb: boolean;
  /** Whether heatpipes on air towers are bare copper (silver Freezer 36) or black-coated (Black / A-RGB Black). */
  copperHeatpipes: boolean;
}

export interface CaseRadiatorSupport {
  /** Maximum radiator size (mm) supported in the roof mount (0 = front-only, e.g. Torrent). */
  topMaxMm: number;
  /** Maximum radiator size (mm) supported in the front mount. */
  frontMaxMm: number;
  /** Whether the PSU shroud has a front radiator cutout bay allowing full-height 360/420 front radiators. */
  frontShroudCutout: boolean;
}

export interface CpuPackageProfile {
  variant: 'AM5' | 'LGA1700' | 'AM4';
  /** Substrate width in metres. */
  subW: number;
  /** Substrate height in metres. */
  subH: number;
  /** Heatspreader width in metres. */
  ihsW: number;
  /** Heatspreader height in metres. */
  ihsH: number;
}

export interface StorageDriveProfile {
  kind: 'NVME_HEATSINK' | 'NVME_BARE' | 'SATA_25' | 'SATA_35';
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
}

export interface PsuProfile {
  /** Chassis depth (front-to-back) in metres. */
  depth: number;
  /** Chassis width in metres. */
  width: number;
  /** Chassis height in metres. */
  height: number;
  formFactor: 'ATX' | 'SFX' | 'SFX_L';
  /** Full/semi modular connector bay vs fixed non-modular exit grommet bundle. */
  modular: 'FULL' | 'SEMI' | 'NON_MODULAR';
  has12v2x6: boolean;
  /** Concise readable model badge printed on the PSU side. */
  modelBadge: string;
}

export interface GpuPowerSpec {
  connector: '12V_2X6' | 'PCIE_8PIN';
  /** Number of physical power plugs on the GPU top edge (1 for 12V-2x6; 1–3 for 8-pin). */
  count: number;
}

export interface MotherboardVisualStyle {
  line: 'STRIX' | 'TUF' | 'MSI' | 'GIGABYTE' | 'STANDARD';
  /** Silver-accented VRM / I/O armor (e.g. ROG STRIX B650-A). */
  silverArmor: boolean;
  /** Number of 8-pin EPS CPU power connectors at top-left VRM edge (1 for ITX/mATX, 2 for ATX flagship). */
  eps8PinCount: 1 | 2;
  /** Whether rear I/O includes dual Wi-Fi SMA antenna jacks. */
  hasWifi: boolean;
  /** Whether board features flagship POST 2-digit debug LED & full lower M.2 armor (e.g. B650E-E). */
  flagshipArmor: boolean;
  /** Short chipset / series text for the chipset heatsink print. */
  chipsetPrint: string;
}

export type CaseFrontStyle =
  | 'define'
  | 'north'
  | 'meshify'
  | 'torrent'
  | 'pop'
  | 'focus'
  | 'panoramic'
  | 'mesh';

export type CaseSidePanelKind = 'tg' | 'mesh' | 'solid';
export type CaseRoofStyle = 'mesh' | 'define-vented' | 'torrent-cap' | 'north-brass';
export type CaseFeetStyle =
  | 'rails'
  | 'cylindrical-chrome'
  | 'cylindrical-brass'
  | 'block'
  | 'torrent-wide';

export interface CaseVisualProfile {
  frontStyle: CaseFrontStyle;
  sidePanel: CaseSidePanelKind;
  roofStyle: CaseRoofStyle;
  feetStyle: CaseFeetStyle;
  hasRgbFans: boolean;
  hasFrontDrawer: boolean;
  openFrontShroud: boolean;
  frontFanCount: number;
  frontFanRadius: number;
  frontFanSpacing: number;
  rearFanRadius: number;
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

export function motherboardVisualStyle(
  name: string,
  specs: ComponentSpecs,
  brand = '',
): MotherboardVisualStyle {
  const upper = name.toUpperCase();
  const brandUpper = brand.toUpperCase();
  const line: MotherboardVisualStyle['line'] = /\bSTRIX\b|\bROG\b/.test(upper)
    ? 'STRIX'
    : /\bTUF\b/.test(upper)
      ? 'TUF'
      : /\bMSI\b|\bMAG\b|\bMPG\b|\bTOMAHAWK\b|\bMORTAR\b/.test(upper) || brandUpper === 'MSI'
        ? 'MSI'
        : /\bGIGABYTE\b|\bAORUS\b|\bEAGLE\b/.test(upper) || brandUpper === 'GIGABYTE'
          ? 'GIGABYTE'
          : 'STANDARD';
  const silverArmor = /\bB650-A\b|\bX670E-A\b|\bZ790-A\b|\bSNOW\b|\bWHITE\b|\bSILVER\b|\bICE\b/.test(upper);
  const isItx = specs.formFactor === 'MINI_ITX' || /\bB\d{3}E?-I\b|\bITX\b/.test(upper);
  const isMatx = specs.formFactor === 'MICRO_ATX' || /\bB\d{3}M\b|\bMORTAR\b/.test(upper);
  const eps8PinCount: 1 | 2 = isItx || isMatx ? 1 : 2;
  const hasWifi = /\bWIFI\b|\bWI-FI\b|\bAX\b/.test(upper);
  const flagshipArmor = /\bB650E-E\b|\bX670E\b|\bX870E\b|\bHERO\b|\bMASTER\b|\bCARBON\b/.test(upper);
  const matchedSeries = name
    .match(/\b[A-Z]\d{3}[A-Z]?(?:-[A-Z0-9]+)?/i)?.[0]
    ?.toUpperCase();
  const chipsetPrint = (matchedSeries ?? specs.socket ?? brand ?? 'ATX').slice(0, 12);
  return { line, silverArmor, eps8PinCount, hasWifi, flagshipArmor, chipsetPrint };
}

export function cpuPackageProfile(socket: string | undefined): CpuPackageProfile {
  const s = (socket ?? 'AM5').toUpperCase();
  if (s === 'LGA1700' || s === 'LGA1851') {
    return { variant: 'LGA1700', subW: 0.0375, subH: 0.045, ihsW: 0.032, ihsH: 0.034 };
  }
  if (s === 'AM4') {
    return { variant: 'AM4', subW: 0.04, subH: 0.04, ihsW: 0.0355, ihsH: 0.0355 };
  }
  return { variant: 'AM5', subW: 0.04, subH: 0.04, ihsW: 0.0332, ihsH: 0.0332 };
}

export function storageDriveProfile(name: string, specs: ComponentSpecs): StorageDriveProfile {
  if (specs.storageInterface === 'SATA_35') {
    return { kind: 'SATA_35', lengthMm: 147, widthMm: 101.6, thicknessMm: 26.1 };
  }
  if (specs.storageInterface === 'SATA_25') {
    return { kind: 'SATA_25', lengthMm: 100, widthMm: 70, thicknessMm: 7 };
  }
  if (/heatsink|радіатор/i.test(name)) {
    return { kind: 'NVME_HEATSINK', lengthMm: 80, widthMm: 24.3, thicknessMm: 8.2 };
  }
  return { kind: 'NVME_BARE', lengthMm: 80, widthMm: 22, thicknessMm: 2.3 };
}

export function psuProfile(name: string, specs: ComponentSpecs): PsuProfile {
  const watts = specs.wattageW ?? 750;
  const upper = name.toUpperCase();
  const isSfxL = /\bSFX-L\b/.test(upper);
  const isSfx = !isSfxL && /\bSFX\b/.test(upper);
  const formFactor: PsuProfile['formFactor'] = isSfxL ? 'SFX_L' : isSfx ? 'SFX' : 'ATX';

  let depth: number;
  let width: number;
  let height: number;
  if (formFactor === 'SFX') {
    depth = 0.1;
    width = 0.125;
    height = 0.0635;
  } else if (formFactor === 'SFX_L') {
    depth = 0.13;
    width = 0.125;
    height = 0.0635;
  } else {
    // Corsair RMe (650e-1000e) are compact 140 mm; RMx (750x-1000x) are 160 mm; >=1200 W are 180 mm.
    const isRme = /\bRM\d{3,4}E\b/.test(upper);
    const isRmx = /\bRM\d{3,4}X\b/.test(upper);
    depth = watts >= 1200 ? 0.18 : isRmx ? 0.16 : isRme ? 0.14 : watts >= 850 ? 0.16 : 0.14;
    width = 0.148;
    height = 0.084;
  }

  const has12v2x6 =
    Boolean(specs.atx31) ||
    /\bATX\s*3\.[01]\b|\b12V-2X6\b|\b12VHPWR\b/.test(upper);

  const isNonModular = /\bNON[\s-]*MODULAR\b|\bSYSTEM\s*POWER\b|\bCV\d{3}\b|\bVS\d{3}\b|\bSMART\s+BX\b/.test(upper);
  const isSemiModular = !isNonModular && /\bSEMI[\s-]*MODULAR\b|\bCX\d{3,4}M\b|\bTX\d{3,4}M\b/.test(upper);
  const isFullModular =
    !isNonModular &&
    !isSemiModular &&
    (has12v2x6 ||
      /\bFULL[\s-]*MODULAR\b|\bMODULAR\b|\bRM\d{3,4}[EX]?\b|\bHX\d{3,4}\b|\bSF\d{3,4}\b|\bVERTEX\b|\bFOCUS\s*GX\b|\bLOKI\b/.test(
        upper,
      ));
  const modular: PsuProfile['modular'] = isFullModular
    ? 'FULL'
    : isSemiModular
      ? 'SEMI'
      : 'NON_MODULAR';

  const corsairModel = /\bRM\d{3,4}[EX]\b/i.exec(name)?.[0]?.toUpperCase();
  const genericModel = name
    .replace(/^(corsair|seasonic|be quiet!?|asus|msi|evga|cooler master|thermaltake|chieftec)\s+/i, '')
    .replace(/\bATX\s*3\.[01]\b/gi, '')
    .replace(/\b(80\+?\s*(gold|platinum|titanium|bronze)|modular|full\s*modular)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  const modelBadge = (corsairModel ?? (genericModel || `${watts} W`)).slice(0, 14);

  return { depth, width, height, formFactor, modular, has12v2x6, modelBadge };
}

export function caseFrontStyle(
  name: string | undefined,
  archetype: string | undefined,
): CaseFrontStyle {
  const n = name ?? '';
  if (/\bNorth\b/i.test(n)) return 'north';
  if (/\bDefine\b/i.test(n)) return 'define';
  if (/\bMeshify\b/i.test(n)) return 'meshify';
  if (/\bTorrent\b/i.test(n)) return 'torrent';
  if (/\bPop\b/i.test(n)) return 'pop';
  if (/\bFocus\b/i.test(n)) return 'focus';
  if (archetype === 'case-panoramic') return 'panoramic';
  return 'mesh';
}

export function caseVisualProfile(
  name: string | undefined,
  archetype: string | undefined,
  modelId?: string,
): CaseVisualProfile {
  const n = name ?? '';
  const frontStyle = caseFrontStyle(name, archetype);
  const hasRgbFans = /\bRGB\b/i.test(n) || frontStyle === 'panoramic';
  const isMini = modelId === 'fractal-pop-mini-air-rgb' || /\bMini\b/i.test(n);

  const sidePanel: CaseSidePanelKind = /\bSolid\b/i.test(n)
    ? 'solid'
    : frontStyle === 'north' && /\bMesh\b/i.test(n)
      ? 'mesh'
      : 'tg';

  switch (frontStyle) {
    case 'define':
      return {
        frontStyle,
        sidePanel,
        roofStyle: 'define-vented',
        feetStyle: 'cylindrical-chrome',
        hasRgbFans,
        hasFrontDrawer: false,
        openFrontShroud: false,
        frontFanCount: 1,
        frontFanRadius: 0.06,
        frontFanSpacing: 0.14,
        rearFanRadius: 0.052,
      };
    case 'north':
      return {
        frontStyle,
        sidePanel,
        roofStyle: 'north-brass',
        feetStyle: 'cylindrical-brass',
        hasRgbFans,
        hasFrontDrawer: false,
        openFrontShroud: false,
        frontFanCount: 2,
        frontFanRadius: 0.06,
        frontFanSpacing: 0.146,
        rearFanRadius: 0.052,
      };
    case 'meshify':
      return {
        frontStyle,
        sidePanel,
        roofStyle: 'mesh',
        feetStyle: 'block',
        hasRgbFans,
        hasFrontDrawer: false,
        openFrontShroud: false,
        frontFanCount: 2,
        frontFanRadius: 0.06,
        frontFanSpacing: 0.145,
        rearFanRadius: 0.052,
      };
    case 'torrent':
      return {
        frontStyle,
        sidePanel,
        roofStyle: 'torrent-cap',
        feetStyle: 'torrent-wide',
        hasRgbFans,
        hasFrontDrawer: false,
        openFrontShroud: false,
        frontFanCount: 2,
        frontFanRadius: 0.076,
        frontFanSpacing: 0.176,
        rearFanRadius: 0.056,
      };
    case 'pop':
      return {
        frontStyle,
        sidePanel,
        roofStyle: 'mesh',
        feetStyle: 'block',
        hasRgbFans,
        hasFrontDrawer: true,
        openFrontShroud: false,
        frontFanCount: 2,
        frontFanRadius: isMini ? 0.048 : 0.052,
        frontFanSpacing: isMini ? 0.112 : 0.132,
        rearFanRadius: isMini ? 0.048 : 0.052,
      };
    case 'focus':
      return {
        frontStyle,
        sidePanel,
        roofStyle: 'mesh',
        feetStyle: 'rails',
        hasRgbFans,
        hasFrontDrawer: false,
        openFrontShroud: true,
        frontFanCount: 2,
        frontFanRadius: 0.06,
        frontFanSpacing: 0.144,
        rearFanRadius: 0.052,
      };
    default:
      return {
        frontStyle,
        sidePanel,
        roofStyle: 'mesh',
        feetStyle: 'rails',
        hasRgbFans,
        hasFrontDrawer: false,
        openFrontShroud: false,
        frontFanCount: 3,
        frontFanRadius: 0.05,
        frontFanSpacing: 0.122,
        rearFanRadius: 0.052,
      };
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

/** Visual differentiation for cooler variants (e.g. Freezer 36 Silver vs Black vs A-RGB Black). */
export function coolerVisualProfile(name: string): CoolerVisualProfile {
  const hasRgb = /\bA-?RGB\b|\bRGB\b/i.test(name);
  const isExplicitBlack = /\bBlack\b|\bDark\b|\bStealth\b|\bChroma\b/i.test(name);
  const isLiquidFreezer = /\bLiquid\s+Freezer\b/i.test(name);
  const isSilverFreezer36 = /\bFreezer\s+36\b/i.test(name) && !isExplicitBlack && !hasRgb;
  const finish: CoolerVisualProfile['finish'] = isSilverFreezer36 ? 'silver' : 'black';
  return {
    finish,
    hasRgb,
    copperHeatpipes: !isLiquidFreezer && !isExplicitBlack && !hasRgb,
  };
}

/** Per-case radiator mount support (top vs front) for all 7 Fractal Design cases + generic fallback. */
export function caseRadiatorSupport(caseId?: string, caseName?: string): CaseRadiatorSupport {
  const id = (caseId ?? '').toLowerCase();
  const n = (caseName ?? '').toLowerCase();
  if (id === 'fractal-torrent-black-solid' || /\btorrent\b/.test(n)) {
    return { topMaxMm: 0, frontMaxMm: 420, frontShroudCutout: true };
  }
  if (id === 'fractal-pop-mini-air-rgb' || /\bpop\s+mini\b/.test(n)) {
    return { topMaxMm: 240, frontMaxMm: 240, frontShroudCutout: false };
  }
  if (id === 'fractal-pop-air-rgb-black-tg' || /\bpop\s+air\b/.test(n)) {
    return { topMaxMm: 240, frontMaxMm: 280, frontShroudCutout: false };
  }
  if (
    id === 'fractal-meshify-2-compact-black-tg' ||
    id === 'fractal-define-7-compact-black-solid' ||
    id === 'fractal-north-charcoal-black' ||
    id === 'fractal-focus-2-black-solid' ||
    /\b(meshify|define|north|focus)\b/.test(n)
  ) {
    return { topMaxMm: 240, frontMaxMm: 360, frontShroudCutout: true };
  }
  return { topMaxMm: 240, frontMaxMm: 360, frontShroudCutout: false };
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

/** GPU power connector type and plug count from model family and board power. */
export function gpuPowerSpec(name: string, specs: ComponentSpecs): GpuPowerSpec {
  const n = name.toUpperCase();
  const watts = specs.tdpW ?? specs.maxPowerW ?? 0;
  // RTX 5070 / 5070 Ti / 5080 / 5090 & RTX 4070 Ti / 4080 / 4090 use native 12V-2x6 (16-pin)
  const uses12v2x6 =
    /\bRTX\s*(5070|5080|5090|4070\s*TI|4080|4090)\b/.test(n) ||
    /\b12V-?2X6\b|\b12VHPWR\b/.test(n);
  if (uses12v2x6) return { connector: '12V_2X6', count: 1 };
  // RTX 5050 / 5060 / 5060 Ti use a single 8-pin PCIe connector
  if (/\bRTX\s*(5050|5060)\b/.test(n)) return { connector: 'PCIE_8PIN', count: 1 };
  if (watts >= 320) return { connector: 'PCIE_8PIN', count: 3 };
  if (watts >= 210) return { connector: 'PCIE_8PIN', count: 2 };
  return { connector: 'PCIE_8PIN', count: 1 };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function nearest(v: number, options: readonly number[]): number {
  return options.reduce((best, o) => (Math.abs(o - v) < Math.abs(best - v) ? o : best), options[0]);
}
