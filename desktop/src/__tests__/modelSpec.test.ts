import { describe, expect, it } from 'vitest';
import {
  caseFrontStyle,
  caseRadiatorSupport,
  caseVisualProfile,
  coolerGeometry,
  coolerVisualProfile,
  cpuPackageProfile,
  gpuFanCount,
  gpuPowerSpec,
  memoryModuleProfile,
  memorySlotIndices,
  memoryStickCount,
  motherboardProfile,
  motherboardVisualStyle,
  psuProfile,
  radiatorBodyMm,
  storageDriveProfile,
} from '../scene/modelSpec';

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

  it('derives motherboard line, silver armor, EPS count, Wi-Fi, flagship armor, and chipset print (#111, #125)', () => {
    expect(motherboardVisualStyle('ASUS ROG STRIX B650E-E GAMING WIFI', { socket: 'AM5', formFactor: 'ATX' }, 'ASUS'))
      .toEqual({ line: 'STRIX', silverArmor: false, eps8PinCount: 2, hasWifi: true, flagshipArmor: true, chipsetPrint: 'B650E-E' });
    expect(motherboardVisualStyle('ASUS ROG STRIX B650E-F GAMING WIFI', { socket: 'AM5', formFactor: 'ATX' }, 'ASUS'))
      .toEqual({ line: 'STRIX', silverArmor: false, eps8PinCount: 2, hasWifi: true, flagshipArmor: false, chipsetPrint: 'B650E-F' });
    expect(motherboardVisualStyle('ASUS ROG STRIX B650-A GAMING WIFI', { socket: 'AM5', formFactor: 'ATX' }, 'ASUS'))
      .toEqual({ line: 'STRIX', silverArmor: true, eps8PinCount: 2, hasWifi: true, flagshipArmor: false, chipsetPrint: 'B650-A' });
    expect(motherboardVisualStyle('ASUS ROG STRIX B650E-I GAMING WIFI', { socket: 'AM5', formFactor: 'MINI_ITX' }, 'ASUS'))
      .toEqual({ line: 'STRIX', silverArmor: false, eps8PinCount: 1, hasWifi: true, flagshipArmor: false, chipsetPrint: 'B650E-I' });
    expect(motherboardVisualStyle('ASUS TUF GAMING B650M-PLUS WIFI', { socket: 'AM5', formFactor: 'MICRO_ATX' }, 'ASUS'))
      .toEqual({ line: 'TUF', silverArmor: false, eps8PinCount: 1, hasWifi: true, flagshipArmor: false, chipsetPrint: 'B650M-PLUS' });
    expect(motherboardVisualStyle('ASUS TUF GAMING B650-PLUS', { socket: 'AM5', formFactor: 'ATX' }, 'ASUS'))
      .toEqual({ line: 'TUF', silverArmor: false, eps8PinCount: 2, hasWifi: false, flagshipArmor: false, chipsetPrint: 'B650-PLUS' });
    expect(motherboardVisualStyle('MSI MAG B650 TOMAHAWK WIFI', { socket: 'AM5', formFactor: 'ATX' }, 'MSI'))
      .toMatchObject({ line: 'MSI', hasWifi: true, eps8PinCount: 2 });
    expect(motherboardVisualStyle('Gigabyte B650 AORUS ELITE AX', { socket: 'AM5', formFactor: 'ATX' }, 'Gigabyte'))
      .toMatchObject({ line: 'GIGABYTE', hasWifi: true, eps8PinCount: 2 });
    expect(motherboardVisualStyle('Generic Board', { socket: 'AM5' }, 'ASRock'))
      .toEqual({ line: 'STANDARD', silverArmor: false, eps8PinCount: 2, hasWifi: false, flagshipArmor: false, chipsetPrint: 'AM5' });
  });

  it('distinguishes AM5, AM4, and rectangular LGA1700 CPU package profiles (#111)', () => {
    expect(cpuPackageProfile('AM5')).toMatchObject({ variant: 'AM5', subW: 0.04, subH: 0.04 });
    expect(cpuPackageProfile('AM4')).toMatchObject({ variant: 'AM4', subW: 0.04, subH: 0.04, ihsW: 0.0355 });
    const lga = cpuPackageProfile('LGA1700');
    expect(lga.variant).toBe('LGA1700');
    expect(lga.subH).toBeGreaterThan(lga.subW);
  });

  it('distinguishes bare NVMe, heatsink NVMe, 2.5" SATA SSD, and 3.5" SATA HDD (#111)', () => {
    expect(storageDriveProfile('Samsung 990 PRO 2 TB', { storageInterface: 'NVME_M2' })).toMatchObject({
      kind: 'NVME_BARE',
      thicknessMm: 2.3,
    });
    expect(storageDriveProfile('WD Black SN850X 2 TB', { storageInterface: 'NVME_M2' })).toMatchObject({
      kind: 'NVME_BARE',
      lengthMm: 80,
      widthMm: 22,
      thicknessMm: 2.3,
    });
    expect(storageDriveProfile('Samsung 990 PRO Heatsink 2 TB', { storageInterface: 'NVME_M2' })).toMatchObject({
      kind: 'NVME_HEATSINK',
      thicknessMm: 8.2,
    });
    expect(storageDriveProfile('Samsung 990 PRO з радіатором 2 TB', { storageInterface: 'NVME_M2' })).toMatchObject({
      kind: 'NVME_HEATSINK',
      thicknessMm: 8.2,
    });
    expect(storageDriveProfile('Samsung 870 EVO 1 TB', { storageInterface: 'SATA_25' })).toMatchObject({
      kind: 'SATA_25',
      lengthMm: 100,
      thicknessMm: 7,
    });
    expect(storageDriveProfile('WD Blue 4 TB', { storageInterface: 'SATA_35' })).toMatchObject({
      kind: 'SATA_35',
      lengthMm: 147,
      thicknessMm: 26.1,
    });
  });

  it('scales PSU depth, form factor, 12V-2x6 flag, and model badge from specs (#111)', () => {
    expect(psuProfile('Corsair RM750e ATX 3.1', { wattageW: 750, atx31: true })).toMatchObject({
      depth: 0.14,
      formFactor: 'ATX',
      modular: 'FULL',
      has12v2x6: true,
      modelBadge: 'RM750E',
    });
    expect(psuProfile('be quiet! System Power 10 650W', { wattageW: 650 })).toMatchObject({
      modular: 'NON_MODULAR',
      has12v2x6: false,
    });
    expect(psuProfile('Corsair CX750M Semi-Modular', { wattageW: 750 })).toMatchObject({
      modular: 'SEMI',
    });
    expect(psuProfile('Corsair RM850x ATX 3.1', { wattageW: 850, atx31: true })).toMatchObject({
      depth: 0.16,
      formFactor: 'ATX',
      has12v2x6: true,
      modelBadge: 'RM850X',
    });
    expect(psuProfile('Seasonic VERTEX GX-1200', { wattageW: 1200, atx31: true })).toMatchObject({
      depth: 0.18,
      modelBadge: 'VERTEX GX-1200',
    });
    expect(psuProfile('Corsair SF750 SFX', { wattageW: 750 })).toMatchObject({
      depth: 0.1,
      formFactor: 'SFX',
    });
    expect(psuProfile('ASUS ROG Loki 850W SFX-L', { wattageW: 850, atx31: true })).toMatchObject({
      depth: 0.13,
      formFactor: 'SFX_L',
      has12v2x6: true,
    });
  });

  it('classifies case front-panel styles and full visual profiles for all 7 catalog cases (#111, #117)', () => {
    expect(caseFrontStyle('Fractal Design Define 7 Compact Black Solid', 'case-compact-atx')).toBe('define');
    expect(caseFrontStyle('Fractal Design North Charcoal Black Mesh', 'case-mesh-atx')).toBe('north');
    expect(caseFrontStyle('Fractal Design Meshify 2 Compact Black TG', 'case-compact-atx')).toBe('meshify');
    expect(caseFrontStyle('Fractal Design Torrent Black Solid', 'case-mesh-atx')).toBe('torrent');
    // Pop Air RGB and Focus 2 must NOT fall into panoramic glass front even when archetype is case-panoramic
    expect(caseFrontStyle('Fractal Design Pop Air RGB Black TG Clear Tint', 'case-panoramic')).toBe('pop');
    expect(caseFrontStyle('Fractal Design Pop Mini Air RGB', 'case-compact-atx')).toBe('pop');
    expect(caseFrontStyle('Fractal Design Focus 2 Black Solid', 'case-panoramic')).toBe('focus');
    expect(caseFrontStyle('NZXT H6 Flow', 'case-panoramic')).toBe('panoramic');
    expect(caseFrontStyle('Generic Airflow', 'case-mesh-atx')).toBe('mesh');

    expect(caseVisualProfile('Fractal Design Define 7 Compact Black Solid', 'case-compact-atx')).toMatchObject({
      sidePanel: 'solid',
      roofStyle: 'define-vented',
      feetStyle: 'cylindrical-chrome',
      hasRgbFans: false,
    });
    expect(caseVisualProfile('Fractal Design Focus 2 Black Solid', 'case-panoramic')).toMatchObject({
      frontStyle: 'focus',
      sidePanel: 'solid',
      openFrontShroud: true,
      hasRgbFans: false,
    });
    expect(caseVisualProfile('Fractal Design Torrent Black Solid', 'case-mesh-atx')).toMatchObject({
      frontStyle: 'torrent',
      sidePanel: 'solid',
      roofStyle: 'torrent-cap',
      hasRgbFans: false,
    });
    expect(caseVisualProfile('Fractal Design North Charcoal Black Mesh', 'case-mesh-atx')).toMatchObject({
      frontStyle: 'north',
      sidePanel: 'mesh',
      roofStyle: 'north-brass',
      feetStyle: 'cylindrical-brass',
      hasRgbFans: false,
    });
    expect(caseVisualProfile('Fractal Design Meshify 2 Compact Black TG', 'case-compact-atx')).toMatchObject({
      frontStyle: 'meshify',
      sidePanel: 'tg',
      hasRgbFans: false,
    });
    expect(caseVisualProfile('Fractal Design Pop Air RGB Black TG Clear Tint', 'case-panoramic')).toMatchObject({
      frontStyle: 'pop',
      sidePanel: 'tg',
      hasFrontDrawer: true,
      hasRgbFans: true,
    });
    expect(
      caseVisualProfile('Fractal Design Pop Mini Air RGB', 'case-compact-atx', 'fractal-pop-mini-air-rgb'),
    ).toMatchObject({
      frontStyle: 'pop',
      sidePanel: 'tg',
      hasFrontDrawer: true,
      hasRgbFans: true,
    });
  });

  it('distinguishes Freezer 36 Silver, Black, and A-RGB Black finishes and lighting (#121)', () => {
    expect(coolerVisualProfile('Arctic Freezer 36')).toEqual({
      finish: 'silver',
      hasRgb: false,
      copperHeatpipes: true,
    });
    expect(coolerVisualProfile('Arctic Freezer 36 Black')).toEqual({
      finish: 'black',
      hasRgb: false,
      copperHeatpipes: false,
    });
    expect(coolerVisualProfile('Arctic Freezer 36 A-RGB Black')).toEqual({
      finish: 'black',
      hasRgb: true,
      copperHeatpipes: false,
    });
    expect(coolerVisualProfile('Arctic Liquid Freezer III 360')).toEqual({
      finish: 'black',
      hasRgb: false,
      copperHeatpipes: false,
    });
  });

  it('defines accurate per-case radiator mount support for all 7 catalog cases (#121)', () => {
    expect(caseRadiatorSupport('fractal-torrent-black-solid')).toEqual({
      topMaxMm: 0,
      frontMaxMm: 420,
      frontShroudCutout: true,
    });
    expect(caseRadiatorSupport('fractal-meshify-2-compact-black-tg')).toEqual({
      topMaxMm: 240,
      frontMaxMm: 360,
      frontShroudCutout: true,
    });
    expect(caseRadiatorSupport('fractal-pop-air-rgb-black-tg')).toEqual({
      topMaxMm: 240,
      frontMaxMm: 280,
      frontShroudCutout: false,
    });
    expect(caseRadiatorSupport('fractal-pop-mini-air-rgb')).toEqual({
      topMaxMm: 240,
      frontMaxMm: 240,
      frontShroudCutout: false,
    });
  });

  it('derives GPU power connector type (12V-2x6 vs 1–3x 8-pin) by model (#125)', () => {
    expect(gpuPowerSpec('MSI GeForce RTX 5080 16G VENTUS 3X OC PLUS', {})).toEqual({ connector: '12V_2X6', count: 1 });
    expect(gpuPowerSpec('MSI GeForce RTX 5070 12G VENTUS 2X OC', {})).toEqual({ connector: '12V_2X6', count: 1 });
    expect(gpuPowerSpec('MSI GeForce RTX 5060 Ti 16G VENTUS 2X OC PLUS', {})).toEqual({ connector: 'PCIE_8PIN', count: 1 });
    expect(gpuPowerSpec('MSI GeForce RTX 5050 8G VENTUS 2X OC', {})).toEqual({ connector: 'PCIE_8PIN', count: 1 });
    expect(gpuPowerSpec('AMD Radeon RX 7900 XTX', { tdpW: 355 })).toEqual({ connector: 'PCIE_8PIN', count: 3 });
    expect(gpuPowerSpec('AMD Radeon RX 7800 XT', { tdpW: 263 })).toEqual({ connector: 'PCIE_8PIN', count: 2 });
  });
});
