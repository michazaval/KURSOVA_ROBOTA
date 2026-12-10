import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { batchStaticMeshes, buildAssembledPC, caseDims } from '../scene/components3d';
import { createForgeMaterialPalette } from '../scene/materials';
import { pickStarterSlotsFromCatalog } from '../data/buildSchema';
import { formatIsoDateShortUk } from '../data/localPrices';
import { CATEGORY_ORDER } from '../types/domain';
import type { ComponentCategory, ComponentDto } from '../types/domain';
import { TEST_CATALOG } from './testFixtures';

describe('FR13 / NFR01 Ultra 3D Static Draw-Call Batching & Scene Integrity (#32)', () => {
  it('routes the assembled GPU cable through a physical opening in the PSU shroud', () => {
    const components = Object.fromEntries(CATEGORY_ORDER.map(category => [category, null])) as Record<ComponentCategory, ComponentDto | null>;
    components.GPU = TEST_CATALOG.find(component => component.category === 'GPU')!;
    components.PSU = TEST_CATALOG.find(component => component.category === 'PSU')!;
    const palette = createForgeMaterialPalette(true);
    const assembly = buildAssembledPC(components, palette);
    try {
      assembly.root.updateMatrixWorld(true);
      const port = assembly.root.getObjectByName('psu-cable-pass-through');
      const cable = assembly.gpuPowerCable;
      if (!port || !cable) throw new Error('Missing GPU cable and shroud opening');
      const center = port.getWorldPosition(new THREE.Vector3());
      const probe = new THREE.Raycaster(center.clone().add(new THREE.Vector3(0, 0.012, 0)), new THREE.Vector3(0, -1, 0), 0, 0.023);
      expect(probe.intersectObject(assembly.slotGroups.CASE!, true)).toHaveLength(0);
      const vertex = new THREE.Vector3();
      const wireBounds = new THREE.Box3();
      cable.traverse(object => {
        if (!(object instanceof THREE.Mesh) || object.material !== palette.braidedCable) return;
        const attribute = object.geometry.getAttribute('position');
        for (let i = 0; i < attribute.count; i += 1) {
          object.localToWorld(vertex.fromBufferAttribute(attribute, i));
          if (Math.abs(vertex.y - center.y) < 0.004) wireBounds.expandByPoint(vertex);
        }
      });
      expect(wireBounds.isEmpty()).toBe(false);
      expect(wireBounds.min.x).toBeGreaterThan(center.x - 0.0175);
      expect(wireBounds.max.x).toBeLessThan(center.x + 0.0175);
      expect(wireBounds.min.z).toBeGreaterThan(center.z - 0.0145);
      expect(wireBounds.max.z).toBeLessThan(center.z + 0.0145);
    } finally {
      assembly.dispose();
      palette.dispose();
    }
  });

  it('maps the GPU and radiator print textures at the proportions of their model surfaces', () => {
    const components = Object.fromEntries(CATEGORY_ORDER.map(category => [category, null])) as Record<ComponentCategory, ComponentDto | null>;
    components.GPU = TEST_CATALOG.find(component => component.category === 'GPU')!;
    const cooler = TEST_CATALOG.find(component => component.category === 'COOLER')!;
    components.COOLER = { ...cooler, specs: { ...cooler.specs, coolerType: 'AIO', radiatorSizeMm: 240 } };
    const palette = createForgeMaterialPalette(true);
    const assembly = buildAssembledPC(components, palette);
    try {
      for (const slot of ['GPU', 'COOLER'] as const) {
        const marks: THREE.Mesh[] = [];
        assembly.slotGroups[slot]!.traverse(object => {
          if (object instanceof THREE.Mesh && object.userData.surfacePrint) marks.push(object);
        });
        expect(marks).toHaveLength(1);
        const [mark] = marks;
        if (!(mark.geometry instanceof THREE.PlaneGeometry) || !(mark.material instanceof THREE.MeshStandardMaterial)) {
          throw new Error(`Missing production marking mesh for ${slot}`);
        }
        const { width, height } = mark.geometry.parameters;
        const raster = mark.material.map!.image as HTMLCanvasElement;
        expect(raster.width / raster.height).toBeCloseTo(width / height, 1);
        expect(mark.material.alphaTest).toBeGreaterThan(0);
        expect(mark.castShadow).toBe(false);
      }
    } finally {
      assembly.dispose();
      palette.dispose();
    }
  });

  it('releases the printed material and its shared texture when a build palette is replaced', () => {
    const components = Object.fromEntries(CATEGORY_ORDER.map(category => [category, null])) as Record<ComponentCategory, ComponentDto | null>;
    const memory = TEST_CATALOG.find(component => component.category === 'MEMORY')!;
    components.MEMORY = { ...memory, specs: { ...memory.specs, memorySticks: 2 } };
    const palette = createForgeMaterialPalette(true);
    const replacement = createForgeMaterialPalette(true);
    const assembly = buildAssembledPC(components, palette);
    const nextAssembly = buildAssembledPC(components, replacement);
    try {
      // The two visible DIMMs reuse one label within this build.
      expect(palette.labels.size).toBe(1);
      const current = [...palette.labels.values()][0];
      const next = [...replacement.labels.values()][0];
      expect(current.map).toBe(current.emissiveMap);
      expect(next.map).not.toBe(current.map);
      let disposedMaterials = 0;
      let disposedTextures = 0;
      current.addEventListener('dispose', () => { disposedMaterials += 1; });
      current.map!.addEventListener('dispose', () => { disposedTextures += 1; });
      palette.dispose();
      expect(palette.labels.size).toBe(0);
      expect(replacement.labels.size).toBe(1);
      expect(disposedMaterials).toBe(1);
      expect(disposedTextures).toBe(1);
    } finally {
      assembly.dispose();
      nextAssembly.dispose();
      palette.dispose();
      replacement.dispose();
    }
  });

  it('keeps the batched DIMM label and releases the old GPU label when that card changes', () => {
    const components = Object.fromEntries(CATEGORY_ORDER.map(category => [category, null])) as Record<ComponentCategory, ComponentDto | null>;
    const memory = TEST_CATALOG.find(component => component.category === 'MEMORY')!;
    const [gpu, replacement] = TEST_CATALOG.filter(component => component.category === 'GPU');
    components.MEMORY = { ...memory, specs: { ...memory.specs, memorySticks: 2 } };
    components.GPU = gpu;
    const palette = createForgeMaterialPalette(true);
    const before = buildAssembledPC(components, palette);
    const after = buildAssembledPC({ ...components, GPU: replacement }, palette);
    try {
      const printedMeshes = (group: THREE.Group) => {
        const labels = new Set(palette.labels.values());
        const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
        group.traverse(object => {
          if (object instanceof THREE.Mesh && labels.has(object.material)) meshes.push(object);
        });
        expect(meshes).toHaveLength(1);
        return meshes[0];
      };
      const dimm = printedMeshes(after.slotGroups.MEMORY!);
      expect(dimm.userData.surfacePrint).toBeUndefined();
      expect(dimm.material).toBe(printedMeshes(before.slotGroups.MEMORY!).material);
      const oldGpuLabel = printedMeshes(before.slotGroups.GPU!).material;
      const newGpuLabel = printedMeshes(after.slotGroups.GPU!).material;
      const released: string[] = [];
      dimm.material.map!.addEventListener('dispose', () => released.push('DIMM texture'));
      oldGpuLabel.map!.addEventListener('dispose', () => released.push('old GPU texture'));
      oldGpuLabel.addEventListener('dispose', () => released.push('old GPU material'));

      palette.pruneLabels(after.root);

      expect(released).toEqual(['old GPU texture', 'old GPU material']);
      expect(new Set(palette.labels.values())).toEqual(new Set([dimm.material, newGpuLabel]));
    } finally {
      before.dispose();
      after.dispose();
      palette.dispose();
    }
  });

  it.each([
    ['arctic-acfre00134a', 240, 2, false],
    ['arctic-acfre00135a', 280, 2, true],
    ['arctic-acfre00136a', 360, 3, true],
    ['arctic-acfre00137a', 420, 3, true],
  ] as const)('builds %s at the correct fan count with hoses clear of motherboard, RAM, GPU, and fans', (id, millimetres, count, front) => {
    const components = Object.fromEntries(CATEGORY_ORDER.map(category => [category, null])) as Record<ComponentCategory, ComponentDto | null>;
    const cooler = TEST_CATALOG.find(component => component.category === 'COOLER')!;
    components.COOLER = { ...cooler, id, specs: { ...cooler.specs, coolerType: 'AIO', radiatorSizeMm: millimetres } };
    components.MOTHERBOARD = TEST_CATALOG.find(component => component.category === 'MOTHERBOARD')!;
    components.MEMORY = TEST_CATALOG.find(component => component.category === 'MEMORY')!;
    components.GPU = TEST_CATALOG.find(component => component.category === 'GPU')!;
    const palette = createForgeMaterialPalette(true);
    const assembly = buildAssembledPC(components, palette);
    try {
      assembly.root.updateMatrixWorld(true);
      const pack = assembly.root.getObjectByName('aio-radiator')!;
      expect(pack.rotation.z).toBe(front ? -Math.PI / 2 : 0);
      const fans = assembly.spinningFans.filter(fan => fan.userData.slot === 'COOLER');
      expect(fans).toHaveLength(count);
      const fanBoxes = fans.map(fan => new THREE.Box3().setFromObject(fan, true));
      const graphicsCard = new THREE.Box3().setFromObject(assembly.slotGroups.GPU!, true);
      const ramBox = new THREE.Box3().setFromObject(assembly.slotGroups.MEMORY!, true);
      const moboBox = new THREE.Box3().setFromObject(assembly.slotGroups.MOTHERBOARD!, true);
      const vertex = new THREE.Vector3();
      let tubeVertices = 0;
      let overlaps = 0;
      assembly.slotGroups.COOLER!.traverse(object => {
        if (!(object instanceof THREE.Mesh) || object.material !== palette.braidedCable) return;
        const attr = object.geometry.getAttribute('position');
        for (let i = 0; i < attr.count; i += 1) {
          object.localToWorld(vertex.fromBufferAttribute(attr, i));
          if (
            graphicsCard.containsPoint(vertex) ||
            ramBox.containsPoint(vertex) ||
            moboBox.containsPoint(vertex) ||
            fanBoxes.some(box => box.containsPoint(vertex))
          ) {
            overlaps += 1;
          }
          tubeVertices += 1;
        }
      });
      expect(tubeVertices).toBeGreaterThan(0);
      expect(overlaps).toBe(0);
    } finally {
      assembly.dispose();
      palette.dispose();
    }
  });

  it('renders an incompatible 420 mm AIO inside Define 7 Compact as a semi-transparent ghost with a red contour (#123 P2)', () => {
    const components = Object.fromEntries(CATEGORY_ORDER.map(category => [category, null])) as Record<ComponentCategory, ComponentDto | null>;
    const baseCase = TEST_CATALOG.find(c => c.category === 'CASE')!;
    const baseCooler = TEST_CATALOG.find(c => c.category === 'COOLER')!;
    components.CASE = {
      ...baseCase,
      id: 'fractal-define-7-compact-black-solid',
      name: 'Fractal Design Define 7 Compact Black Solid',
      specs: { ...baseCase.specs, maxRadiatorMm: 360 },
    };
    components.COOLER = {
      ...baseCooler,
      id: 'arctic-acfre00137a',
      name: 'Arctic Liquid Freezer III 420',
      specs: { ...baseCooler.specs, coolerType: 'AIO', radiatorSizeMm: 420 },
    };
    const palette = createForgeMaterialPalette(true);
    const assembly = buildAssembledPC(components, palette);
    try {
      assembly.root.updateMatrixWorld(true);
      const pack = assembly.root.getObjectByName('aio-radiator')!;
      const dims = caseDims(components.CASE.model3d, components.CASE.id);
      const packWorld = pack.getWorldPosition(new THREE.Vector3());
      // Must remain strictly inside the case width (never sticking out at z = 0.24)
      expect(Math.abs(packWorld.z)).toBeLessThan(dims.W / 2);
      let hasContour = false;
      assembly.slotGroups.COOLER!.traverse(obj => {
        if (obj instanceof THREE.LineSegments && obj.userData.conflictContour) hasContour = true;
      });
      expect(hasContour).toBe(true);
    } finally {
      assembly.dispose();
      palette.dispose();
    }
  });

  it('merges static submeshes sharing material and shadow flags while preserving dynamic rotors', () => {
    const group = new THREE.Group();
    const matA = new THREE.MeshStandardMaterial({ color: 0x222222 });
    const matB = new THREE.MeshStandardMaterial({ color: 0x888888 });
    const dynamicRotor = new THREE.Group();

    for (let i = 0; i < 6; i += 1) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), matA);
      m.position.x = i * 0.2;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
    for (let i = 0; i < 3; i += 1) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), matB);
      m.position.y = i * 0.2;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
    const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 12), matA);
    dynamicRotor.add(rotorHub);
    group.add(dynamicRotor);

    const skip = new Set<THREE.Object3D>([dynamicRotor]);
    batchStaticMeshes(group, skip, 'CASE');

    let staticMeshes = 0;
    let rotorMeshes = 0;
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.parent === dynamicRotor) rotorMeshes += 1;
        else staticMeshes += 1;
      }
    });
    // 6 matA + 3 matB merged into exactly 2 static draw calls; dynamic rotor untouched
    expect(staticMeshes).toBe(2);
    expect(rotorMeshes).toBe(1);

    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    matA.dispose();
    matB.dispose();
  });

  it('builds complete 8-component flagship Ultra PC with batched static draw calls, spinning fans, removable glass, and clean dispose', () => {
    const slots = pickStarterSlotsFromCatalog(TEST_CATALOG, 'flagship');
    const resolved = {} as Record<ComponentCategory, ComponentDto | null>;
    for (const cat of CATEGORY_ORDER) {
      const id = slots[cat];
      resolved[cat] = id ? (TEST_CATALOG.find((c) => c.id === id) ?? null) : null;
    }

    const palette = createForgeMaterialPalette(true);
    const assembled = buildAssembledPC(resolved, palette);

    expect(assembled.glassPanel).not.toBeNull();
    expect(assembled.spinningFans.length).toBeGreaterThanOrEqual(7);
    for (const cat of CATEGORY_ORDER) {
      expect(assembled.slotGroups[cat]).toBeDefined();
    }

    let meshCount = 0;
    let untaggedCount = 0;
    assembled.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount += 1;
        if (!obj.userData.slot) untaggedCount += 1;
      }
    });

    // Previously >165 individual meshes; static batching must hold full 8-part Ultra rig well under 85 meshes
    expect(meshCount).toBeLessThan(85);
    expect(untaggedCount).toBe(0);

    assembled.dispose();
    palette.dispose();
  });

  it('distinguishes 3.5" SATA HDD from 2.5" SATA SSD and keeps NVMe heatsink print facing outward (+Z) (#111)', () => {
    const baseStorage = TEST_CATALOG.find((c) => c.category === 'STORAGE')!;
    const emptySlots = () =>
      Object.fromEntries(CATEGORY_ORDER.map((category) => [category, null])) as Record<ComponentCategory, ComponentDto | null>;

    const palette = createForgeMaterialPalette(true);
    const sata25Slots = emptySlots();
    sata25Slots.STORAGE = { ...baseStorage, name: 'Samsung 870 EVO 1 TB', specs: { ...baseStorage.specs, storageInterface: 'SATA_25' } };
    const sata35Slots = emptySlots();
    sata35Slots.STORAGE = { ...baseStorage, name: 'WD Blue 4 TB', specs: { ...baseStorage.specs, storageInterface: 'SATA_35' } };
    const nvmeHsSlots = emptySlots();
    nvmeHsSlots.STORAGE = { ...baseStorage, name: 'Samsung 990 PRO Heatsink 2 TB', specs: { ...baseStorage.specs, storageInterface: 'NVME_M2' } };

    const a25 = buildAssembledPC(sata25Slots, palette);
    const a35 = buildAssembledPC(sata35Slots, palette);
    const aHs = buildAssembledPC(nvmeHsSlots, palette);
    try {
      a25.root.updateMatrixWorld(true);
      a35.root.updateMatrixWorld(true);
      aHs.root.updateMatrixWorld(true);

      const s25 = new THREE.Box3().setFromObject(a25.slotGroups.STORAGE!, true).getSize(new THREE.Vector3());
      const s35 = new THREE.Box3().setFromObject(a35.slotGroups.STORAGE!, true).getSize(new THREE.Vector3());
      expect(s35.x).toBeGreaterThan(s25.x * 1.3);
      expect(s35.y).toBeGreaterThan(s25.y * 2.5);

      const prints: THREE.Mesh[] = [];
      aHs.slotGroups.STORAGE!.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.userData.surfacePrint) prints.push(obj);
      });
      expect(prints).toHaveLength(1);
      const normal = new THREE.Vector3(0, 0, 1).transformDirection(prints[0].matrixWorld);
      expect(normal.z).toBeGreaterThan(0.95);
    } finally {
      a25.dispose();
      a35.dispose();
      aHs.dispose();
      palette.dispose();
    }
  });

  it('builds the #111 reference rig (RTX 5080, AIO 240, Define 7 Compact) strictly under 85 meshes with outward prints', () => {
    const baseByCat = (cat: ComponentCategory) => TEST_CATALOG.find((c) => c.category === cat)!;
    const resolved: Record<ComponentCategory, ComponentDto | null> = {
      CPU: { ...baseByCat('CPU'), name: 'AMD Ryzen 9 7900X', specs: { ...baseByCat('CPU').specs, socket: 'AM5' } },
      MOTHERBOARD: { ...baseByCat('MOTHERBOARD'), name: 'ASUS ROG STRIX B650E-F GAMING WIFI', brand: 'ASUS', specs: { ...baseByCat('MOTHERBOARD').specs, formFactor: 'ATX', socket: 'AM5' } },
      GPU: { ...baseByCat('GPU'), name: 'MSI GeForce RTX 5080 16G VENTUS 3X OC', specs: { ...baseByCat('GPU').specs, lengthMm: 303, slotsWidth: 2.5 } },
      MEMORY: { ...baseByCat('MEMORY'), name: 'Kingston FURY Beast 32 GB (KF560C36BBE2K2-32)', specs: { ...baseByCat('MEMORY').specs, memorySticks: 2 } },
      STORAGE: { ...baseByCat('STORAGE'), name: 'Samsung 990 PRO 2 TB', specs: { ...baseByCat('STORAGE').specs, storageInterface: 'NVME_M2' } },
      PSU: { ...baseByCat('PSU'), name: 'Corsair RM850x ATX 3.1', specs: { ...baseByCat('PSU').specs, wattageW: 850, atx31: true } },
      CASE: { ...baseByCat('CASE'), id: 'fractal-define-7-compact', name: 'Fractal Design Define 7 Compact', model3d: 'case-compact-atx' },
      COOLER: { ...baseByCat('COOLER'), id: 'arctic-acfre00134a', name: 'ARCTIC Liquid Freezer III 240', specs: { ...baseByCat('COOLER').specs, coolerType: 'AIO', radiatorSizeMm: 240 } },
    };

    const palette = createForgeMaterialPalette(true);
    const assembled = buildAssembledPC(resolved, palette);
    try {
      assembled.root.updateMatrixWorld(true);
      let meshCount = 0;
      let untaggedCount = 0;
      assembled.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          meshCount += 1;
          if (!obj.userData.slot) untaggedCount += 1;
        }
      });
      expect(meshCount).toBeLessThan(85);
      expect(untaggedCount).toBe(0);

      for (const slot of ['MOTHERBOARD', 'CPU', 'STORAGE', 'GPU', 'COOLER', 'PSU'] as const) {
        const prints: THREE.Mesh[] = [];
        assembled.slotGroups[slot]!.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.userData.surfacePrint) prints.push(obj);
        });
        expect(prints.length).toBeGreaterThanOrEqual(1);
        for (const print of prints) {
          const worldNormal = new THREE.Vector3(0, 0, 1).transformDirection(print.matrixWorld);
          expect(worldNormal.z).toBeGreaterThan(0.95);
        }
      }

      // PSU rear grille + IEC inlet + rocker switch must stay attached to PSU housing even in long cases (e.g. Torrent)
      const torrentSlots: Record<ComponentCategory, ComponentDto | null> = {
        ...Object.fromEntries(CATEGORY_ORDER.map((c) => [c, null])) as Record<ComponentCategory, ComponentDto | null>,
        CASE: { ...baseByCat('CASE'), id: 'fractal-torrent-black-solid', name: 'Fractal Design Torrent Black Solid' },
        PSU: { ...baseByCat('PSU'), name: 'Corsair RM650e ATX 3.1', specs: { ...baseByCat('PSU').specs, wattageW: 650, atx31: true } },
      };
      const torrentAsm = buildAssembledPC(torrentSlots, palette);
      try {
        torrentAsm.root.updateMatrixWorld(true);
        const psuSize = new THREE.Box3().setFromObject(torrentAsm.slotGroups.PSU!, true).getSize(new THREE.Vector3());
        // 140 mm RM650e housing + small rear/modular bezel protrusion must not detach toward case rear wall
        expect(psuSize.x).toBeLessThan(0.16);
      } finally {
        torrentAsm.dispose();
      }
      // Verify all 7 catalog Fractal Design cases: real dims, <85 meshes, RGB only on RGB models, zero roof hook on Pop Mini Air (#117)
      const catalogCases: Array<{
        id: string;
        name: string;
        model3d: ComponentDto['model3d'];
        expectRgb: boolean;
        expectTotalHeightMm: number;
      }> = [
        { id: 'fractal-meshify-2-compact-black-tg', name: 'Fractal Design Meshify 2 Compact Black TG', model3d: 'case-compact-atx', expectRgb: false, expectTotalHeightMm: 475 },
        { id: 'fractal-define-7-compact-black-solid', name: 'Fractal Design Define 7 Compact Black Solid', model3d: 'case-compact-atx', expectRgb: false, expectTotalHeightMm: 474 },
        { id: 'fractal-pop-air-rgb-black-tg', name: 'Fractal Design Pop Air RGB Black TG Clear Tint', model3d: 'case-panoramic', expectRgb: true, expectTotalHeightMm: 454 },
        { id: 'fractal-focus-2-black-solid', name: 'Fractal Design Focus 2 Black Solid', model3d: 'case-panoramic', expectRgb: false, expectTotalHeightMm: 451 },
        { id: 'fractal-north-charcoal-black', name: 'Fractal Design North Charcoal Black Mesh', model3d: 'case-mesh-atx', expectRgb: false, expectTotalHeightMm: 469 },
        { id: 'fractal-torrent-black-solid', name: 'Fractal Design Torrent Black Solid', model3d: 'case-mesh-atx', expectRgb: false, expectTotalHeightMm: 530 },
        { id: 'fractal-pop-mini-air-rgb', name: 'Fractal Design Pop Mini Air RGB', model3d: 'case-compact-atx', expectRgb: true, expectTotalHeightMm: 393 },
      ];
      for (const c of catalogCases) {
        const d = caseDims(c.model3d, c.id);
        expect(Math.round((d.baseY + d.H) * 1000)).toBe(c.expectTotalHeightMm);
        const rig: Record<ComponentCategory, ComponentDto | null> = {
          ...resolved,
          CASE: { ...baseByCat('CASE'), id: c.id, name: c.name, model3d: c.model3d },
          MOTHERBOARD:
            c.id === 'fractal-pop-mini-air-rgb'
              ? { ...resolved.MOTHERBOARD!, specs: { ...resolved.MOTHERBOARD!.specs, formFactor: 'MICRO_ATX' } }
              : resolved.MOTHERBOARD,
        };
        const built = buildAssembledPC(rig, palette);
        try {
          built.root.updateMatrixWorld(true);
          let rigMeshes = 0;
          let caseAccentMeshes = 0;
          built.root.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              rigMeshes += 1;
              if (obj.userData.slot === 'CASE' && obj.material === palette.accentEmissive) {
                caseAccentMeshes += 1;
              }
            }
          });
          expect(rigMeshes).toBeLessThan(85);
          if (c.expectRgb) expect(caseAccentMeshes).toBeGreaterThan(0);
          else expect(caseAccentMeshes).toBe(0);

          // Ensure PSU EPS 8-pin cable never protrudes through the roof on compact cases (Pop Mini Air)
          const psuBox = new THREE.Box3().setFromObject(built.slotGroups.PSU!, true);
          expect(psuBox.max.y).toBeLessThanOrEqual(d.baseY + d.H - d.t + 0.002);

          // Ensure Meshify front facets stay flush within the case footprint (no sticks poking out)
          if (c.id === 'fractal-meshify-2-compact-black-tg') {
            const caseBox = new THREE.Box3().setFromObject(built.slotGroups.CASE!, true);
            expect(caseBox.max.x).toBeLessThanOrEqual(d.L / 2 + 0.012);
          }
        } finally {
          built.dispose();
        }
      }
    } finally {
      assembled.dispose();
      palette.dispose();
    }
  });

  it('formats UTC Instant timestamps in UTC timezone without local-TZ day shift', () => {
    expect(formatIsoDateShortUk('2026-10-01T00:00:00Z')).toBe('01.10.2026');
    expect(formatIsoDateShortUk('2026-11-30')).toBe('30.11.2026');
  });
});
