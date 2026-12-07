import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { batchStaticMeshes, buildAssembledPC } from '../scene/components3d';
import { createForgeMaterialPalette } from '../scene/materials';
import { parseJavaComponentToDto } from '../data/apiClient';
import { pickStarterSlotsFromCatalog } from '../data/buildSchema';
import { formatIsoDateShortUk } from '../data/localPrices';
import { CATEGORY_ORDER } from '../types/domain';
import type { ComponentCategory, ComponentDto } from '../types/domain';
import { TEST_CATALOG } from './testFixtures';

describe('FR13 / NFR01 Ultra 3D Static Draw-Call Batching & Scene Integrity (#32)', () => {
  it.each([
    [120, 120, 1],
    [140, 140, 1],
    [240, 120, 2],
    [280, 140, 2],
    [360, 120, 3],
    [420, 140, 3],
    [undefined, 120, 3],
    [265, 120, 3],
  ])('renders AIO size %s with %s mm fan mounts and %s spinning fans', (size, width, count) => {
    const cooler = parseJavaComponentToDto({
      id: 'scale-test-cooler',
      name: 'Scale test cooler',
      manufacturer: 'FORGE',
      category: 'COOLER',
      coolerType: 'AIO',
      radiatorSizeMm: size,
    });
    expect(cooler).not.toBeNull();
    const components = Object.fromEntries(
      CATEGORY_ORDER.map(category => [category, category === 'COOLER' ? cooler : null]),
    ) as Record<ComponentCategory, ComponentDto | null>;
    const palette = createForgeMaterialPalette(true);
    const assembly = buildAssembledPC(components, palette);
    try {
      const bounds = new THREE.Box3();
      const vertex = new THREE.Vector3();
      const tubesNearFans = new THREE.Box3();
      const group = assembly.slotGroups.COOLER!;
      group.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        const isHeatsink = object.material === palette.heatsinkDark;
        const isTube = object.material === palette.braidedCable;
        if (!isHeatsink && !isTube) return;
        const positions = object.geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i += 1) {
          vertex.fromBufferAttribute(positions, i).add(object.position);
          if (isHeatsink && vertex.y > 0.1) bounds.expandByPoint(vertex);
          if (isTube && vertex.y > 0.095) tubesNearFans.expandByPoint(vertex);
        }
      });
      expect(bounds.isEmpty()).toBe(false);
      expect((bounds.max.x - bounds.min.x) * 1000).toBeCloseTo(width * count, 3);
      expect((bounds.max.z - bounds.min.z) * 1000).toBeCloseTo(width + 2, 3);
      expect(assembly.spinningFans.filter(fan => fan.userData.slot === 'COOLER')).toHaveLength(count);
      expect(tubesNearFans.isEmpty()).toBe(false);
      // In the fan plane the tube surface must be past the fan housings.
      expect(tubesNearFans.min.x).toBeGreaterThan(bounds.max.x - 0.005);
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

  it('formats UTC Instant timestamps in UTC timezone without local-TZ day shift', () => {
    expect(formatIsoDateShortUk('2026-10-01T00:00:00Z')).toBe('01.10.2026');
    expect(formatIsoDateShortUk('2026-11-30')).toBe('30.11.2026');
  });
});
