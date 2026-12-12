import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildAssembledPC, caseDims, syncFrontIntakeFans } from '../scene/components3d';
import { createForgeMaterialPalette } from '../scene/materials';
import { parseJavaComponentToDto } from '../data/apiClient';
import type { ComponentCategory, ComponentDto } from '../types/domain';

const catalogPath = resolve(process.cwd(), '../data/catalog/catalog.json');
const rawCatalog = JSON.parse(readFileSync(catalogPath, 'utf8')).components as unknown[];
const catalog = rawCatalog
  .map((row) => parseJavaComponentToDto(row as never))
  .filter(Boolean) as ComponentDto[];

const byCat = (cat: ComponentCategory) => catalog.filter((c) => c.category === cat);
const findCat = (cat: ComponentCategory, needle: string) => {
  const found = byCat(cat).find((c) => c.name.includes(needle));
  if (!found) throw new Error(`Catalog item not found: ${cat} / ${needle}`);
  return found;
};

function meshBox(root: THREE.Object3D, skip?: (o: THREE.Object3D) => boolean): THREE.Box3 {
  const box = new THREE.Box3();
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    if (skip && skip(o)) return;
    if (o instanceof THREE.Mesh && o.visible && !o.userData.isConflictGhost) {
      o.geometry.computeBoundingBox();
      if (o.geometry.boundingBox) {
        box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
      }
    }
  });
  return box;
}

function insideNamed(o: THREE.Object3D, name: string): boolean {
  for (let c: THREE.Object3D | null = o; c; c = c.parent) {
    if (c.name === name) return true;
  }
  return false;
}

function penetrationMm(a: THREE.Box3, b: THREE.Box3): number {
  if (a.isEmpty() || b.isEmpty() || !a.intersectsBox(b)) return 0;
  const inter = a.clone().intersect(b);
  const size = inter.getSize(new THREE.Vector3());
  return Math.round(Math.min(size.x, size.y, size.z) * 1000);
}

// Test the actual triangles after batching, including cable combs and plugs.
// Checking just path control points misses bends and the outer strands.
function checkCableClearance(pc: ReturnType<typeof buildAssembledPC>, tag: string, failures: string[]) {
  const obstacles: Array<[string, THREE.Box3]> = [];
  pc.root.updateMatrixWorld(true);
  pc.root.traverse(node => {
    const bounds = node.userData.clearanceBox;
    if (bounds instanceof THREE.Box3 && !node.userData.isConflictGhost) {
      obstacles.push([node.name === 'fan' ? `fan-${node.userData.slot}` : node.name, bounds.clone().applyMatrix4(node.matrixWorld)]);
    }
    if (node.name === 'aio-radiator' && !node.userData.isConflictGhost) {
      obstacles.push(['radiator', new THREE.Box3().setFromObject(node, true)]);
    }
  });
  const triangle = new THREE.Triangle();
  const bounds = new THREE.Box3();
  const hits = new Set<string>();
  const harness = pc.gpuPowerCable!;
  for (const cable of ['eps-8-pin', 'atx-24-pin', 'gpu-power-cable']) {
    if (!harness.getObjectByName(cable)) failures.push(`Missing ${cable}: ${tag}`);
  }
  if (obstacles.filter(([name]) => name.startsWith('vrm')).length !== 2 ||
      !obstacles.some(([name]) => name === 'fan-CASE')) throw new Error('Missing clearance volumes');
  harness.traverse(mesh => {
    if (!(mesh instanceof THREE.Mesh)) return;
    const pos = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.index;
    const point = (v: THREE.Vector3, i: number) =>
      v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
      point(triangle.a, i);
      point(triangle.b, i + 1);
      point(triangle.c, i + 2);
      bounds.makeEmpty().expandByPoint(triangle.a).expandByPoint(triangle.b).expandByPoint(triangle.c);
      for (const [name, box] of obstacles) {
        if (box.intersectsBox(bounds) && box.intersectsTriangle(triangle)) hits.add(name);
      }
    }
  });
  for (const name of hits) failures.push(`Cable through ${name}: ${tag}`);
}

describe('3D assembly collision & clearance matrix (#132)', () => {
  it('closes the rear stamping between apertures on every chassis', () => {
    const pal = createForgeMaterialPalette(true);
    try {
      for (const kase of byCat('CASE')) {
        const { L, H, W, baseY } = caseDims(kase.model3d, kase.id);
        const pc = buildAssembledPC({
          CASE: kase, CPU: null, MOTHERBOARD: null, GPU: null, PSU: null,
          STORAGE: null, MEMORY: null, COOLER: null,
        }, pal);
        try {
          pc.root.updateMatrixWorld(true);
          // Probe only the outer 1 mm, so internal panels cannot mask a missing face.
          const probe = (y: number, z: number) => new THREE.Raycaster(
            new THREE.Vector3(-L / 2 - 0.01, y, z), new THREE.Vector3(1, 0, 0), 0, 0.011,
          ).intersectObject(pc.slotGroups.CASE!, true);
          expect(probe(baseY + H * 0.55, W / 2 - 0.022).length, kase.id).toBeGreaterThan(0);
          expect(probe(baseY + 0.045, 0), kase.id).toHaveLength(0);
        } finally {
          pc.dispose();
        }
      }
    } finally {
      pal.dispose();
    }
  });

  it.each(byCat('CASE'))('removes stock intake fans only for a front AIO in $id', (kase) => {
    const pal = createForgeMaterialPalette(true);
    const full = {
      CPU: findCat('CPU', 'Ryzen 5 7600 Box'),
      MOTHERBOARD: byCat('MOTHERBOARD').find((m) => m.specs.formFactor === 'ATX')!,
      GPU: findCat('GPU', 'RTX 5080'),
      MEMORY: byCat('MEMORY')[0],
      STORAGE: byCat('STORAGE')[0],
      PSU: byCat('PSU')[0],
    };
    let frontMounts = 0;
    let maxMeshes = 0;
    try {
      for (const cooler of byCat('COOLER')) {
        const pc = buildAssembledPC({ ...full, CASE: kase, COOLER: cooler }, pal);
        try {
          const fans = pc.slotGroups.CASE!.getObjectByName('case-front-fans');
          const tag = `${kase.id} + ${cooler.id}`;
          const pack = pc.slotGroups.COOLER!.getObjectByName('aio-radiator');
          // Infer the mount from the rendered pack, independently of the flag used by sync.
          const front = pack && !pack.userData.isConflictGhost && Math.abs(pack.rotation.z) > 1;
          if (front) frontMounts += 1;
          expect(fans, tag).toBeDefined();
          expect(pc.spinningFans.some(rotor => insideNamed(rotor, 'case-front-fans')), tag).toBe(true);
          expect(fans!.visible, tag).toBe(!front);
          // Exercise the same chassis through removal and reinsertion of the cached cooler.
          syncFrontIntakeFans({ CASE: pc.slotGroups.CASE });
          expect(fans!.visible, tag).toBe(true);
          syncFrontIntakeFans(pc.slotGroups);
          expect(fans!.visible, tag).toBe(!front);
          let meshes = 0;
          pc.root.traverse((o) => { if (o instanceof THREE.Mesh) meshes += 1; });
          maxMeshes = Math.max(maxMeshes, meshes);
        } finally {
          pc.dispose();
        }
      }
    } finally {
      pal.dispose();
    }
    // Pop Mini supports only the 240, which mounts in the roof.
    if (kase.id === 'fractal-pop-mini-air-rgb') expect(frontMounts).toBe(0);
    else expect(frontMounts).toBeGreaterThan(0);
    expect(maxMeshes).toBeLessThan(85);
  });

  it('maintains >= 8 mm RAM-to-GPU gap and <= 1 mm overlap across all 7 cases, all 7 coolers, ATX/mATX/ITX boards, short/long GPUs, and RGB/non-RGB RAM', () => {
    const pal = createForgeMaterialPalette(true);
    const cpu = findCat('CPU', 'Ryzen 5 7600 Box');
    const psu = findCat('PSU', 'RM850x');
    const nvme = findCat('STORAGE', '990 PRO 4 TB');
    const sata = findCat('STORAGE', '870 EVO 1000 GB');

    const cases = byCat('CASE');
    const coolers: Array<ComponentDto | null> = [null, ...byCat('COOLER')];
    const gpus = [
      findCat('GPU', 'RTX 5050'),
      findCat('GPU', 'RTX 5070 Ti'),
      findCat('GPU', 'RTX 5080'),
    ];
    const rams = [
      findCat('MEMORY', 'KF560C30BBEAK2-64'), // tall RGB (42.23 mm)
      findCat('MEMORY', 'KF556C36BBEK2-32'),  // non-RGB (34.9 mm)
    ];
    const boards = [
      findCat('MOTHERBOARD', 'B650E-E'),     // ATX
      findCat('MOTHERBOARD', 'B650M-PLUS WIFI'), // Micro-ATX
      findCat('MOTHERBOARD', 'B650E-I'),     // Mini-ITX
    ];

    const violations: string[] = [];
    let checkedBuilds = 0;

    try {
      // 1. Full Case x Cooler x GPU matrix (7 x 8 x 3 = 168 builds, using compatible board form factor)
      for (const kase of cases) {
        const isMiniCase = kase.id === 'fractal-pop-mini-air-rgb';
        const defaultBoard = isMiniCase ? boards[1] : boards[0];
        for (const cooler of coolers) {
          for (const gpu of gpus) {
            const comps: Record<ComponentCategory, ComponentDto | null> = {
              CPU: cpu,
              MOTHERBOARD: defaultBoard,
              MEMORY: rams[0],
              GPU: gpu,
              STORAGE: nvme,
              PSU: psu,
              CASE: kase,
              COOLER: cooler,
            };
            const pc = buildAssembledPC(comps, pal);
            checkedBuilds += 1;
            const g = pc.slotGroups;
            const tag = `${kase.name.replace('Fractal Design ', '')} | ${defaultBoard.specs.formFactor} | ${cooler?.name.replace('Arctic ', '') ?? 'no-cooler'} | ${gpu.name.replace('MSI GeForce ', '')}`;

            checkCableClearance(pc, tag, violations);
            const ramBox = meshBox(g.MEMORY!);
            const gpuBox = meshBox(g.GPU!);
            const psuBox = meshBox(g.PSU!);
            const moboBox = meshBox(g.MOTHERBOARD!);
            const storageBox = meshBox(g.STORAGE!);

            const ramGpuGapMm = Math.round((ramBox.min.y - gpuBox.max.y) * 1000);
            if (ramGpuGapMm < 8) {
              violations.push(`RAM-GPU gap ${ramGpuGapMm} mm (< 8 mm): ${tag}`);
            }
            const dRamGpu = penetrationMm(ramBox, gpuBox);
            if (dRamGpu > 1) violations.push(`RAM<->GPU ${dRamGpu} mm: ${tag}`);

            const dGpuPsu = penetrationMm(gpuBox, psuBox);
            if (dGpuPsu > 1) violations.push(`GPU<->PSU ${dGpuPsu} mm: ${tag}`);

            const dStorageGpu = penetrationMm(storageBox, gpuBox);
            if (dStorageGpu > 1) violations.push(`STORAGE<->GPU ${dStorageGpu} mm: ${tag}`);

            if (g.COOLER) {
              let isConflictGhost = false;
              const radBox = new THREE.Box3();
              let hasRad = false;
              g.COOLER.traverse((o) => {
                if (o.userData.conflictContour || o.userData.isConflictGhost) {
                  isConflictGhost = true;
                }
                if (o.name === 'aio-radiator') {
                  hasRad = true;
                  radBox.union(meshBox(o));
                }
              });

              if (hasRad && !isConflictGhost) {
                const { L, H, W, t, baseY } = caseDims(kase.model3d, kase.id);
                const interior = new THREE.Box3(
                  new THREE.Vector3(-L / 2 + t, baseY + t, -W / 2 + t),
                  new THREE.Vector3(L / 2 - 0.045, baseY + H - t, W / 2 - t),
                );
                if (!interior.containsBox(radBox)) violations.push(`Radiator outside interior: ${tag}`);
                const pumpBox = meshBox(g.COOLER, (o) => insideNamed(o, 'aio-radiator') || insideNamed(o, 'aio-hoses'));
                const dRadPump = penetrationMm(radBox, pumpBox);
                if (dRadPump > 1) violations.push(`AIO-rad<->pump ${dRadPump} mm: ${tag}`);

                const dRadRam = penetrationMm(radBox, ramBox);
                if (dRadRam > 1) violations.push(`AIO-rad<->RAM ${dRadRam} mm: ${tag}`);

                const dRadGpu = penetrationMm(radBox, gpuBox);
                if (dRadGpu > 1) violations.push(`AIO-rad<->GPU ${dRadGpu} mm: ${tag}`);

                const dRadMobo = penetrationMm(radBox, moboBox);
                if (dRadMobo > 1) violations.push(`AIO-rad<->board ${dRadMobo} mm: ${tag}`);
              } else if (!hasRad) {
                const towerBox = meshBox(g.COOLER);
                const dTowerGpu = penetrationMm(towerBox, gpuBox);
                if (dTowerGpu > 1) violations.push(`Tower<->GPU ${dTowerGpu} mm: ${tag}`);
              }
            }
            pc.dispose();
          }
        }
      }

      // 2. Board form factors (ATX, mATX, Mini-ITX) x RGB/non-RGB RAM x NVMe/SATA x RTX 5080
      const define7 = findCat('CASE', 'Define 7 Compact');
      const lf240 = findCat('COOLER', 'Liquid Freezer III 240');
      for (const board of boards) {
        for (const ram of rams) {
          for (const storage of [nvme, sata]) {
            const comps: Record<ComponentCategory, ComponentDto | null> = {
              CPU: cpu,
              MOTHERBOARD: board,
              MEMORY: ram,
              GPU: gpus[2],
              STORAGE: storage,
              PSU: psu,
              CASE: define7,
              COOLER: lf240,
            };
            const pc = buildAssembledPC(comps, pal);
            checkedBuilds += 1;
            const g = pc.slotGroups;
            const tag = `${board.name} | ${ram.id} | ${storage.name}`;
            checkCableClearance(pc, tag, violations);
            const ramBox = meshBox(g.MEMORY!);
            const gpuBox = meshBox(g.GPU!);
            const storageBox = meshBox(g.STORAGE!);
            const ramGpuGapMm = Math.round((ramBox.min.y - gpuBox.max.y) * 1000);
            if (ramGpuGapMm < 8) {
              violations.push(`RAM-GPU gap ${ramGpuGapMm} mm (< 8 mm): ${tag}`);
            }
            const dStorageGpu = penetrationMm(storageBox, gpuBox);
            if (dStorageGpu > 1) violations.push(`STORAGE<->GPU ${dStorageGpu} mm: ${tag}`);
            pc.dispose();
          }
        }
      }
    } finally {
      pal.dispose();
    }

    expect(checkedBuilds).toBeGreaterThanOrEqual(180);
    expect(violations).toEqual([]);
  }, 60_000);
});
