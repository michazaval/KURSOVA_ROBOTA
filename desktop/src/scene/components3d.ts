import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ComponentCategory, ComponentDto } from '../types/domain';
import type { ForgeMaterialPalette } from './materials';
import {
  caseRadiatorSupport, caseVisualProfile, coolerGeometry, coolerVisualProfile, cpuPackageProfile,
  gpuFanCount, gpuPowerSpec, memoryModuleProfile, memorySlotIndices, memoryStickCount,
  motherboardProfile, motherboardVisualStyle, psuProfile, radiatorBodyMm, storageDriveProfile,
} from './modelSpec';

export interface AssembledPCResult {
  root: THREE.Group;
  slotGroups: Partial<Record<ComponentCategory, THREE.Group>>;
  glassPanel: THREE.Group | null;
  gpuPowerCable: THREE.Group | null;
  spinningFans: THREE.Object3D[];
  basePositions: Map<ComponentCategory, THREE.Vector3>;
  explodedOffsets: Record<ComponentCategory, THREE.Vector3>;
  dispose: () => void;
}

function tagSlot(obj: THREE.Object3D, slot: ComponentCategory) {
  obj.userData.slot = slot;
  obj.traverse((child) => {
    child.userData.slot = slot;
    if (child instanceof THREE.Mesh) {
      const isSurfacePrint = child.userData.surfacePrint === true;
      child.castShadow = !isSurfacePrint;
      child.receiveShadow = !isSurfacePrint;
    }
  });
}

function normalizeGeometryForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  const pos = nonIndexed.getAttribute('position');
  if (!pos) return nonIndexed;
  if (!nonIndexed.getAttribute('normal')) {
    nonIndexed.computeVertexNormals();
  }
  if (!nonIndexed.getAttribute('uv')) {
    nonIndexed.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.count * 2), 2));
  }
  // Keep only canonical PBR attributes so mergeGeometries never fails on mismatched extras
  for (const attrName of Object.keys(nonIndexed.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      nonIndexed.deleteAttribute(attrName);
    }
  }
  return nonIndexed;
}

/**
 * Merges static submeshes sharing identical material & shadow flags inside a slot group
 * into a single BufferGeometry draw call (NFR01 Ultra batching with zero visual quality loss).
 * Skips dynamic subtrees (spinning fan rotors, removable glass panel) and InstancedMeshes.
 */
export function batchStaticMeshes(
  group: THREE.Group,
  skipRoots: Set<THREE.Object3D>,
  slot: ComponentCategory,
): void {
  group.updateMatrixWorld(true);
  const invGroupMatrix = group.matrixWorld.clone().invert();

  const isInsideSkipRoot = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== group) {
      if (skipRoots.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    meshes: THREE.Mesh[];
  }
  const buckets = new Map<string, Bucket>();
  const matIds = new Map<THREE.Material, number>();
  let nextMatId = 1;

  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh) return;
    if (isInsideSkipRoot(obj)) return;
    if (Array.isArray(obj.material)) return;
    let mid = matIds.get(obj.material);
    if (mid === undefined) {
      mid = nextMatId++;
      matIds.set(obj.material, mid);
    }
    const key = `${mid}:${obj.castShadow ? 1 : 0}:${obj.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: obj.material,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        meshes: [],
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(obj);
  });

  const removedGeometries = new Set<THREE.BufferGeometry>();
  const relMatrix = new THREE.Matrix4();

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;
    const prepared: THREE.BufferGeometry[] = [];
    for (const mesh of bucket.meshes) {
      const g = normalizeGeometryForMerge(mesh.geometry);
      relMatrix.multiplyMatrices(invGroupMatrix, mesh.matrixWorld);
      g.applyMatrix4(relMatrix);
      prepared.push(g);
    }
    const merged = mergeGeometries(prepared, false);
    prepared.forEach((g) => g.dispose());
    if (!merged) continue;

    const mergedMesh = new THREE.Mesh(merged, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.userData.slot = slot;
    group.add(mergedMesh);

    for (const mesh of bucket.meshes) {
      removedGeometries.add(mesh.geometry);
      mesh.parent?.remove(mesh);
    }
  }

  // Dispose source geometries that are no longer referenced by any remaining mesh in group
  if (removedGeometries.size > 0) {
    const stillUsed = new Set<THREE.BufferGeometry>();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) stillUsed.add(obj.geometry);
    });
    for (const g of removedGeometries) {
      if (!stillUsed.has(g)) g.dispose();
    }
  }
}

/** Creates a precision CNC-beveled rounded box geometry that catches sharp studio rim highlights */
function createBeveledBoxGeometry(
  w: number,
  h: number,
  d: number,
  bevel = 0.003,
  radius = 0.004,
): THREE.BufferGeometry {
  const hw = Math.max(w / 2 - bevel, 0.002);
  const hh = Math.max(h / 2 - bevel, 0.002);
  const r = Math.min(radius, hw * 0.45, hh * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const depth = Math.max(d - bevel * 2, 0.002);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geo.center();
  return geo;
}

function createFanAssembly(
  radius: number,
  depth: number,
  pal: ForgeMaterialPalette,
  spinningFans: THREE.Object3D[],
  withAccentRing = false,
): THREE.Group {
  const group = new THREE.Group();
  const frameSize = radius * 2.14;
  // Rounded-square frame with a circular venturi opening (one extruded piece)
  const half = frameSize / 2;
  const corner = frameSize * 0.12;
  const frameShape = new THREE.Shape();
  frameShape.moveTo(-half + corner, -half);
  frameShape.lineTo(half - corner, -half);
  frameShape.quadraticCurveTo(half, -half, half, -half + corner);
  frameShape.lineTo(half, half - corner);
  frameShape.quadraticCurveTo(half, half, half - corner, half);
  frameShape.lineTo(-half + corner, half);
  frameShape.quadraticCurveTo(-half, half, -half, half - corner);
  frameShape.lineTo(-half, -half + corner);
  frameShape.quadraticCurveTo(-half, -half, -half + corner, -half);
  const opening = new THREE.Path();
  opening.absarc(0, 0, radius * 0.99, 0, Math.PI * 2, true);
  frameShape.holes.push(opening);
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, { depth, bevelEnabled: true, bevelThickness: depth * 0.06, bevelSize: radius * 0.02, bevelSegments: 2, curveSegments: 32 });
  frameGeo.translate(0, 0, -depth / 2);
  group.add(new THREE.Mesh(frameGeo, pal.caseChassis));

  // Subtle recessed light ring + machined inner chamfer
  if (withAccentRing) {
    const ringGeo = new THREE.TorusGeometry(radius * 0.94, radius * 0.028, 12, 42);
    const ring = new THREE.Mesh(ringGeo, pal.accentEmissive);
    ring.position.z = depth * 0.44;
    group.add(ring);
  }

  // One turned hub with a stepped medallion, plus instanced swept blades.
  const rotor = new THREE.Group();
  const hub = new THREE.Mesh(
    new THREE.LatheGeometry([
      new THREE.Vector2(0, -depth * 0.325),
      new THREE.Vector2(radius * 0.24, -depth * 0.325),
      new THREE.Vector2(radius * 0.28, -depth * 0.24),
      new THREE.Vector2(radius * 0.28, depth * 0.21),
      new THREE.Vector2(radius * 0.23, depth * 0.3),
      new THREE.Vector2(radius * 0.14, depth * 0.3),
      new THREE.Vector2(radius * 0.13, depth * 0.36),
      new THREE.Vector2(0, depth * 0.36),
    ], 24),
    pal.caseTrim,
  );
  hub.rotation.x = Math.PI / 2;
  // The axisymmetric hub and fixed badge batch with the stationary frame.
  group.add(hub);

  // Rubber corner pads and countersunk fasteners share the static frame batches.
  const padGeo = new THREE.CylinderGeometry(radius * 0.143, radius * 0.143, depth * 0.09, 12);
  const screwGeo = new THREE.CylinderGeometry(radius * 0.073, radius * 0.073, depth * 0.09, 10);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const pad = new THREE.Mesh(padGeo, pal.caseTrim);
    const screw = new THREE.Mesh(screwGeo, pal.heatsinkBrushed);
    pad.rotation.x = screw.rotation.x = Math.PI / 2;
    pad.position.set(sx * radius * 0.887, sy * radius * 0.887, depth * 0.56);
    screw.position.copy(pad.position);
    screw.position.z += depth * 0.06;
    const slot = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.084, radius * 0.022, depth * 0.02), pal.caseChassis);
    slot.position.copy(screw.position);
    slot.position.z += depth * 0.045;
    slot.rotation.z = Math.PI / 4;
    group.add(pad, screw, slot);
  }
  const seal = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.185, 32), pal.caseChassis);
  seal.position.z = depth * 0.37;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.193, radius * 0.009, 6, 32), pal.heatsinkBrushed);
  rim.position.z = seal.position.z;
  group.add(seal, rim);
  for (let i = -1; i <= 1; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.027, radius * (0.17 - i * 0.04), depth * 0.014), pal.heatsinkBrushed);
    stripe.rotation.z = -0.48;
    stripe.position.set(i * radius * 0.054, 0, depth * 0.38);
    group.add(stripe);
  }

  // Pitch each radial section around its own centreline. A rigid rotation of
  // a planar blade used to push its tip through the radiator on thin fans.
  const bladeCount = 9;
  const sections = 12;
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let k = 0; k <= sections; k++) {
    const t = k / sections;
    const r = radius * (0.25 + 0.66 * t);
    const sweep = 0.56 * t * t;
    const halfAngle = 0.205 + 0.07 * Math.sin(Math.PI * t);
    for (const side of [-1, 1]) {
      const a = sweep + side * halfAngle;
      vertices.push(r * Math.cos(a), r * Math.sin(a), side * depth * (0.15 + 0.12 * t));
    }
    const i = k * 2;
    if (k) indices.push(i - 2, i, i + 1, i - 2, i + 1, i - 1);
  }
  const bladeGeo = new THREE.BufferGeometry();
  bladeGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  bladeGeo.setIndex(indices);
  bladeGeo.computeVertexNormals();
  const bladesInst = new THREE.InstancedMesh(bladeGeo, pal.fanBlade, bladeCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < bladeCount; i += 1) {
    const angle = (i / bladeCount) * Math.PI * 2;
    const zRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle);
    dummy.position.set(0, 0, 0);
    dummy.quaternion.copy(zRot);
    dummy.updateMatrix();
    bladesInst.setMatrixAt(i, dummy.matrix);
  }
  bladesInst.instanceMatrix.needsUpdate = true;
  rotor.add(bladesInst);
  // Retain the swept envelope even after the frame is merged with the chassis.
  frameGeo.computeBoundingBox();
  group.name = 'fan';
  group.userData.clearanceBox = frameGeo.boundingBox!.clone();
  group.add(rotor);
  spinningFans.push(rotor);

  return group;
}

/** Perforated panel: a thin box whose UVs repeat the hole tile over its real size. */
function meshPanel(
  w: number,
  h: number,
  depth: number,
  pal: ForgeMaterialPalette,
  tileMm = 0.008,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, depth);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * (w / tileMm), uv.getY(i) * (h / tileMm));
  uv.needsUpdate = true;
  return new THREE.Mesh(geo, pal.caseMesh);
}

/**
 * Meshify 2 Compact signature angular faceted diamond mesh: continuous low-poly triangulated
 * dark faceted planes (heatsinkDark flat-shaded per triangle so studio light transitions softly
 * across every fold) paired with a fine dark perforated mesh skin (+0.9 mm) — zero wire rods.
 */
function createFacetedMeshifyFront(
  widthZ: number,
  heightY: number,
  pal: ForgeMaterialPalette,
): THREE.Group {
  const group = new THREE.Group();
  const cols = 4;
  const rows = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const tile = 0.0038;

  const gridX = (c: number, r: number): number => {
    if (c === 0 || c === cols || r === 0 || r === rows) return 0;
    const ridge = (c + r) % 2 === 0 ? 0.013 : 0.002;
    const centerBoost = c === 2 ? 0.003 : 0;
    return ridge + centerBoost;
  };
  const pt = (c: number, r: number): [number, number, number] => [
    gridX(c, r),
    (r / rows - 0.5) * heightY,
    (c / cols - 0.5) * widthZ,
  ];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    for (const v of [a, b, c]) {
      positions.push(v[0], v[1], v[2]);
      uvs.push((v[2] + widthZ / 2) / tile, (v[1] + heightY / 2) / tile);
    }
  };

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const bl = pt(c, r);
      const br = pt(c + 1, r);
      const tl = pt(c, r + 1);
      const tr = pt(c + 1, r + 1);
      // Alternating diagonal splits form true diamond/polyhedral Meshify facets with +X outward normals
      if ((c + r) % 2 === 0) {
        pushTri(bl, tl, tr);
        pushTri(bl, tr, br);
      } else {
        pushTri(bl, tl, br);
        pushTri(br, tl, tr);
      }
    }
  }

  const baseGeo = new THREE.BufferGeometry();
  baseGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  baseGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  baseGeo.computeVertexNormals();

  // Solid dark faceted metal planes catching soft studio light at alternating angles
  const facetedPlanes = new THREE.Mesh(baseGeo, pal.heatsinkDark);
  group.add(facetedPlanes);

  // Fine dark micro-perforated mesh overlay sitting +0.9 mm proud of the faceted planes
  const meshGeo = baseGeo.clone();
  meshGeo.translate(0.0009, 0, 0);
  const meshOverlay = new THREE.Mesh(meshGeo, pal.caseMesh);
  group.add(meshOverlay);

  return group;
}

/**
 * Illustrative sleeved cable bundle (#103): `count` strands following one path, spread along `spread`.
 * Points are in the parent group's space.
 */
function cableBundle(
  points: THREE.Vector3[],
  count: number,
  spread: THREE.Vector3,
  radius: number,
  pal: ForgeMaterialPalette,
  tubularSegments = 20,
): THREE.Group {
  const group = new THREE.Group();
  for (let i = 0; i < count; i += 1) {
    const off = spread.clone().multiplyScalar(i - (count - 1) / 2);
    const curve = new THREE.CatmullRomCurve3(points.map((p) => p.clone().add(off)));
    group.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(curve, tubularSegments, radius, 6, false),
        pal.braidedCable,
      ),
    );
  }
  return group;
}

/** Precision cable comb aligned to a bundle cross-section (24-pin, EPS 8-pin, GPU power). */
function createCableComb(
  width: number,
  height: number,
  depth: number,
  pal: ForgeMaterialPalette,
): THREE.Mesh {
  return new THREE.Mesh(
    createBeveledBoxGeometry(width, height, depth, 0.0006, 0.001),
    pal.caseTrim,
  );
}

/** Case outer dimensions in metres (front is +X); baseY + H matches official Fractal Design L x W x H specs. */
export function caseDims(archetype: string | undefined, modelId?: string) {
  switch (modelId) {
    case 'fractal-meshify-2-compact-black-tg':
      // Official: 424 x 210 x 475 mm
      return { L: 0.424, H: 0.455, W: 0.21, baseY: 0.02, t: 0.011, isCompact: true, isPanoramic: false };
    case 'fractal-define-7-compact-black-solid':
      // Official: 427 x 210 x 474 mm
      return { L: 0.427, H: 0.454, W: 0.21, baseY: 0.02, t: 0.011, isCompact: true, isPanoramic: false };
    case 'fractal-pop-air-rgb-black-tg':
      // Official: 474 x 215 x 454 mm
      return { L: 0.474, H: 0.436, W: 0.215, baseY: 0.018, t: 0.011, isCompact: false, isPanoramic: false };
    case 'fractal-focus-2-black-solid':
      // Official: 472 x 215 x 451 mm
      return { L: 0.472, H: 0.433, W: 0.215, baseY: 0.018, t: 0.011, isCompact: false, isPanoramic: false };
    case 'fractal-north-charcoal-black':
      // Official: 447 x 215 x 469 mm
      return { L: 0.447, H: 0.447, W: 0.215, baseY: 0.022, t: 0.011, isCompact: false, isPanoramic: false };
    case 'fractal-torrent-black-solid':
      // Official: 544 x 242 x 530 mm
      return { L: 0.544, H: 0.508, W: 0.242, baseY: 0.022, t: 0.011, isCompact: false, isPanoramic: false };
    case 'fractal-pop-mini-air-rgb':
      // Official: 432 x 215 x 393 mm (compact mATX)
      return { L: 0.432, H: 0.377, W: 0.215, baseY: 0.016, t: 0.011, isCompact: true, isPanoramic: false };
    default: {
      const isCompact = archetype === 'case-compact-atx';
      const isPanoramic = archetype === 'case-panoramic';
      const L = isCompact ? 0.415 : isPanoramic ? 0.475 : 0.455;
      const H = isCompact ? 0.45 : 0.475;
      const W = isPanoramic ? 0.26 : 0.225;
      return { L, H, W, baseY: 0.022, t: 0.011, isCompact, isPanoramic };
    }
  }
}

/** Anchors motherboard rear I/O and GPU PCIe bracket cleanly against the rear wall in every case. */
function moboOriginX(dims: ReturnType<typeof caseDims>): number {
  return -dims.L / 2 + dims.t + 0.118;
}

/**
 * Places the motherboard cleanly above the PSU shroud while leaving real roof clearance
 * for top-mounted AIO radiators (above VRM, RAM, and pump) across ATX and compact mATX cases.
 */
function moboOriginY(dims: ReturnType<typeof caseDims>): number {
  if (dims.H < 0.4) {
    // Compact mATX (Pop Mini Air RGB): mATX board bottom is -0.0915; keep >= 44 mm roof clearance above RAM
    return Math.min(0.194, dims.baseY + dims.H - dims.t - 0.188);
  }
  const shroudTop = dims.baseY + (dims.H < 0.445 ? 0.084 : 0.088);
  // ATX board bottom is -0.1525; sit ~2 mm above PSU shroud so top-mount AIO clears RAM/VRM/pump
  const aboveShroud = shroudTop + 0.1545;
  const belowRoof = dims.baseY + dims.H - dims.t - 0.182;
  return Math.max(aboveShroud, Math.min(0.264, belowRoof));
}

function caseShroud(dims: ReturnType<typeof caseDims>, openFront = false, frontRadCutout = false) {
  const length = openFront
    ? dims.L * 0.62
    : dims.isPanoramic
      ? dims.L * 0.65
      : frontRadCutout
        ? dims.L - 0.122
        : dims.L - 0.055;
  const rear = -dims.L / 2 + 0.014;
  const shroudHeight = dims.H < 0.445 ? 0.084 : 0.088;
  return {
    length,
    rear,
    top: dims.baseY + shroudHeight,
    width: dims.W - 0.024,
    centerZ: 0.006,
    passX: Math.min(rear + length - 0.041, dims.L / 2 - 0.113),
    passZ: dims.W / 2 - 0.046,
    passWidth: 0.035,
    passDepth: 0.029,
  };
}

/** Define 7 Compact with the interchangeable ventilated lid. +X faces the door. */
function buildDefineExterior(dims: ReturnType<typeof caseDims>, pal: ForgeMaterialPalette) {
  const { L, H, W, baseY, t } = dims;
  const front = L / 2;
  const roof = baseY + H;
  const mid = baseY + H / 2;
  const shell = new THREE.Group();
  function box(w: number, h: number, d: number, x: number, y: number, z: number,
    material: THREE.Material, bevel = 0) {
    const geometry = bevel
      ? createBeveledBoxGeometry(w, h, d, bevel, bevel * 1.5)
      : new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    shell.add(mesh);
    return mesh;
  }

  // Map the grain across the width of the door independently of the bevel UVs.
  box(0.008, H - 0.003, W - 0.003, front - 0.004, mid, 0, pal.caseTrim, 0.0015);
  const veneer = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.006, H - 0.006), pal.brushedFront);
  veneer.rotation.y = Math.PI / 2;
  veneer.position.set(front + 0.0001, mid, 0);
  const uv = veneer.geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) / 3);
  shell.add(veneer);
  box(0.001, 0.021, 0.003, front, roof - 0.012, 0, pal.caseGlassBorder);
  box(0.001, 0.015, 0.001, front + 0.0002, roof - 0.011, 0, pal.heatsinkBrushed);

  // Recessed intake channels sit beyond the ends of both side panels.
  for (const sign of [-1, 1]) {
    const edge = sign * W / 2;
    box(0.024, H - 0.02, 0.003, front - 0.02, mid, edge - sign * 0.015, pal.caseGlassBorder);
    box(0.004, H - 0.018, 0.012, front - 0.032, mid, edge - sign * 0.007, pal.caseTrim, 0.0007);
    for (let i = 0; i < 32; i++) {
      box(0.022, 0.0017, 0.012, front - 0.019, mid + (i - 15.5) * 0.0135,
        edge - sign * 0.008, pal.caseTrim);
    }
  }

  // Recess the dust screen between the raised rails, with a continuous
  // reveal separating the removable cover from the fixed front I/O strip.
  const length = L - 0.065;
  const centre = -0.015;
  box(L - 0.004, t - 0.004, W - 0.004, 0, roof - (t + 0.004) / 2, 0, pal.caseGlassBorder, 0.001);
  for (const side of [-1, 1]) {
    box(length, 0.004, 0.017, centre, roof - 0.002, side * (W / 2 - 0.011), pal.caseTrim, 0.0008);
  }
  box(0.015, 0.004, W - 0.005, -front + 0.009, roof - 0.002, 0, pal.caseTrim, 0.0008);
  box(0.043, 0.004, W - 0.005, front - 0.024, roof - 0.002, 0, pal.caseTrim, 0.0008);
  const filter = meshPanel(length - 0.003, W - 0.043, 0.001, pal, 0.009);
  filter.rotation.x = -Math.PI / 2;
  filter.position.set(centre, roof - 0.0016, 0);
  shell.add(filter);

  const ioX = front - 0.026;
  function disc(z: number, radius: number, y: number, mat: THREE.Material) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.001, 32), mat);
    cap.position.set(ioX, roof + y, z);
    shell.add(cap);
  }
  disc(0, 0.011, 0, pal.caseGlassBorder);
  disc(0, 0.0095, 0.0003, pal.heatsinkBrushed);
  disc(0, 0.0086, 0.0006, pal.caseChassis);
  for (const z of [0.042, 0.056]) {
    disc(z, 0.0037, 0, pal.heatsinkBrushed);
    disc(z, 0.0027, 0.0003, pal.caseGlassBorder);
  }
  for (const z of [-0.059, -0.036, 0.025]) {
    const typeC = z > 0;
    const w = typeC ? 0.005 : 0.008;
    const d = typeC ? 0.011 : 0.016;
    box(w, 0.001, d, ioX, roof, z, pal.heatsinkBrushed);
    box(w - 0.0013, 0.001, d - 0.0013, ioX, roof + 0.0003, z, pal.caseGlassBorder);
    box(0.001, 0.001, d - 0.004, ioX + (typeC ? 0 : 0.0016), roof + 0.0005, z, pal.caseTrim);
  }
  return shell;
}

function buildCase(
  component: ComponentDto | null,
  pal: ForgeMaterialPalette,
  spinningFans: THREE.Object3D[],
): { group: THREE.Group; glassPanel: THREE.Group } {
  const group = new THREE.Group();
  const archetype = component?.model3d ?? 'case-mesh-atx';
  const dims = caseDims(archetype, component?.id);
  const { L, H, W, baseY, t } = dims;
  const profile = caseVisualProfile(component?.name, archetype, component?.id);
  const { frontStyle, sidePanel, roofStyle, feetStyle, hasRgbFans } = profile;
  const isNorth = frontStyle === 'north';
  const isDefine = frontStyle === 'define';
  const isMeshify = frontStyle === 'meshify';
  const isTorrent = frontStyle === 'torrent';
  const isPop = frontStyle === 'pop';
  const isFocus = frontStyle === 'focus';
  const isPanoramicFront = frontStyle === 'panoramic';
  const mbX = moboOriginX(dims);
  const mbY = moboOriginY(dims);

  // Distinct case feet per family (clearly visible in Isometry)
  if (feetStyle === 'cylindrical-chrome' || feetStyle === 'cylindrical-brass') {
    const footR = 0.022;
    const ringMat = feetStyle === 'cylindrical-brass' ? pal.copperPipe : pal.caseChrome;
    const footGeo = new THREE.CylinderGeometry(footR, footR * 0.94, baseY, 20);
    const ringGeo = new THREE.CylinderGeometry(footR + 0.0008, footR + 0.0008, baseY * 0.36, 20);
    for (const fx of [-L / 2 + 0.048, L / 2 - 0.048]) {
      for (const fz of [-W / 2 + 0.036, W / 2 - 0.036]) {
        const foot = new THREE.Mesh(footGeo, pal.caseChassis);
        foot.position.set(fx, baseY / 2, fz);
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(fx, baseY * 0.28, fz);
        group.add(foot, ring);
      }
    }
  } else if (feetStyle === 'torrent-wide') {
    const footGeo = createBeveledBoxGeometry(0.072, baseY, 0.036, 0.004, 0.006);
    for (const fx of [-L / 2 + 0.056, L / 2 - 0.056]) {
      for (const fz of [-W / 2 + 0.024, W / 2 - 0.024]) {
        const foot = new THREE.Mesh(footGeo, pal.caseTrim);
        foot.position.set(fx, baseY / 2, fz);
        group.add(foot);
      }
    }
  } else if (feetStyle === 'block') {
    const footGeo = createBeveledBoxGeometry(0.048, baseY, 0.026, 0.0025, 0.004);
    for (const fx of [-L / 2 + 0.042, L / 2 - 0.042]) {
      for (const fz of [-W / 2 + 0.028, W / 2 - 0.028]) {
        const foot = new THREE.Mesh(footGeo, pal.caseTrim);
        foot.position.set(fx, baseY / 2, fz);
        group.add(foot);
      }
    }
  } else {
    // Slim machined aluminium foot rails along the length
    for (const fz of [-W / 2 + 0.03, W / 2 - 0.03]) {
      const rail = new THREE.Mesh(
        createBeveledBoxGeometry(L - 0.07, baseY - 0.002, 0.016, 0.003, 0.004),
        pal.caseTrim,
      );
      rail.position.set(0, baseY / 2, fz);
      group.add(rail);
    }
  }

  // Bottom beveled deck
  const bottom = new THREE.Mesh(createBeveledBoxGeometry(L, t, W, 0.002, 0.004), pal.caseChassis);
  bottom.position.set(0, baseY + t / 2, 0);
  group.add(bottom);

  // Top roof silhouette per family (distinct in Isometry)
  if (roofStyle === 'define-vented') {
    group.add(buildDefineExterior(dims, pal));
  } else if (roofStyle === 'torrent-cap') {
    // Torrent: closed sculpted aerodynamic top PSU shroud cap with chamfered shoulder
    const topDeck = new THREE.Mesh(
      createBeveledBoxGeometry(L, t, W, 0.002, 0.004),
      pal.caseChassis,
    );
    topDeck.position.set(0, baseY + H - t / 2, 0);
    const aeroCap = new THREE.Mesh(
      createBeveledBoxGeometry(L - 0.024, 0.014, W - 0.022, 0.003, 0.006),
      pal.caseTrim,
    );
    aeroCap.position.set(-0.004, baseY + H + 0.004, 0);
    const frontLip = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.006, W - 0.028), pal.heatsinkDark);
    frontLip.position.set(L / 2 - 0.012, baseY + H + 0.004, 0);
    group.add(topDeck, aeroCap, frontLip);
  } else {
    // Perforated ventilated roof frame (Meshify, Pop Air, Pop Mini, Focus 2, North)
    const topLeft = new THREE.Mesh(createBeveledBoxGeometry(L, t, 0.034, 0.002, 0.003), pal.caseChassis);
    topLeft.position.set(0, baseY + H - t / 2, -W / 2 + 0.017);
    const topRight = new THREE.Mesh(createBeveledBoxGeometry(L, t, 0.034, 0.002, 0.003), pal.caseChassis);
    topRight.position.set(0, baseY + H - t / 2, W / 2 - 0.017);
    const topCenter = meshPanel(L - 0.024, W - 0.064, 0.003, pal, 0.0065);
    topCenter.rotation.x = -Math.PI / 2;
    topCenter.position.set(0, baseY + H - 0.004, 0);
    group.add(topLeft, topRight, topCenter);

    if (roofStyle === 'north-brass') {
      // North signature: rear top leather/brass pull tab + brushed brass front I/O bar
      const rearTab = new THREE.Mesh(
        createBeveledBoxGeometry(0.022, 0.003, 0.028, 0.0008, 0.003),
        pal.caseWoodSlat,
      );
      rearTab.position.set(-L / 2 - 0.004, baseY + H - 0.001, 0);
      const tabRivet = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.004, 12), pal.copperPipe);
      tabRivet.position.set(-L / 2 + 0.004, baseY + H - 0.0005, 0);
      const brassIoBar = new THREE.Mesh(
        createBeveledBoxGeometry(0.018, 0.0035, W - 0.032, 0.0008, 0.002),
        pal.copperPipe,
      );
      brassIoBar.position.set(L / 2 - 0.024, baseY + H + 0.0015, 0);
      group.add(rearTab, tabRivet, brassIoBar);
    }
  }

  if (!isDefine) {
    // Top front I/O cluster (subtle non-RGB metallic accents on non-RGB cases; amber ring only on RGB cases)
    const ioBaseY = baseY + H + (roofStyle === 'torrent-cap' ? 0.011 : 0.001);
    const powerBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0055, 0.0055, 0.003, 20),
      isNorth ? pal.copperPipe : pal.caseChrome,
    );
    powerBtn.position.set(L / 2 - 0.032, ioBaseY, W / 2 - 0.024);
    const powerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.0068, 0.001, 8, 24),
      hasRgbFans ? pal.accentEmissive : isNorth ? pal.copperPipe : pal.caseChrome,
    );
    powerRing.rotation.x = Math.PI / 2;
    powerRing.position.set(L / 2 - 0.032, ioBaseY + 0.0005, W / 2 - 0.024);
    const ioPlate = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.002, 0.016), pal.caseTrim);
    ioPlate.position.set(L / 2 - 0.072, ioBaseY - 0.0004, W / 2 - 0.024);
    const usbC = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.0024, 0.0035), pal.caseChrome);
    usbC.position.set(L / 2 - 0.054, ioBaseY + 0.0002, W / 2 - 0.024);
    const usbA1 = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.0024, 0.0055), pal.caseChassis);
    usbA1.position.set(L / 2 - 0.072, ioBaseY + 0.0002, W / 2 - 0.024);
    const usbA2 = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.0024, 0.0055), pal.caseChassis);
    usbA2.position.set(L / 2 - 0.09, ioBaseY + 0.0002, W / 2 - 0.024);
    group.add(powerBtn, powerRing, ioPlate, usbC, usbA1, usbA2);
  }

  // Rounded aluminium frame edges (rear pillars, top and bottom perimeter)
  const rearPillarGeo = createBeveledBoxGeometry(0.016, H, 0.016, 0.004, 0.005);
  for (const pz of [-W / 2 + 0.008, W / 2 - 0.008]) {
    const pillar = new THREE.Mesh(rearPillarGeo, pal.caseTrim);
    pillar.position.set(-L / 2 + 0.008, baseY + H / 2, pz);
    group.add(pillar);
  }
  const edgeGeo = createBeveledBoxGeometry(L, 0.012, 0.012, 0.004, 0.005);
  for (const ey of [baseY + 0.006, baseY + H - 0.006]) {
    const edge = new THREE.Mesh(edgeGeo, pal.caseTrim);
    edge.position.set(0, ey, W / 2 - 0.006);
    group.add(edge);
  }

  // Back solid steel panel (-Z)
  const intakeDepth = isDefine ? 0.034 : 0;
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(L - intakeDepth, H, t), pal.caseChassis);
  backWall.position.set(-intakeDepth / 2, baseY + H / 2, -W / 2 + t / 2);
  group.add(backWall);

  // Internal motherboard tray with angled cable-routing bar + rubber cable grommets (FR13)
  const tray = new THREE.Mesh(new THREE.BoxGeometry(L - 0.06, H - 0.04, 0.006), pal.heatsinkDark);
  tray.position.set(-0.01, baseY + H / 2, -W / 2 + 0.032);
  const cableBar = new THREE.Mesh(
    createBeveledBoxGeometry(0.028, Math.max(0.18, H - 0.14), 0.014, 0.002, 0.003),
    pal.caseTrim,
  );
  cableBar.position.set(mbX + 0.166, baseY + H * 0.54, -W / 2 + 0.044);
  group.add(tray, cableBar);

  const grommetYs = H < 0.4 ? [baseY + 0.14, baseY + 0.25] : [baseY + 0.16, baseY + 0.27, baseY + 0.37];
  for (const gy of grommetYs) {
    const grommet = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.046, 0.008), pal.braidedCable);
    grommet.position.set(mbX + 0.152, gy, -W / 2 + 0.036);
    group.add(grommet);
  }
  // Upper-left EPS CPU power rubber grommet in motherboard tray
  const epsGrommetY = Math.min(mbY + 0.156, baseY + H - t - 0.014);
  const epsGrommet = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.016, 0.008), pal.braidedCable);
  epsGrommet.position.set(mbX - 0.106, epsGrommetY, -W / 2 + 0.036);
  group.add(epsGrommet);

  // Rear stamping. In plate space X maps to chassis Z and depth points outwards.
  const rear = new THREE.Group();
  rear.rotation.y = -Math.PI / 2;
  rear.position.x = -L / 2;
  group.add(rear);
  const plate = new THREE.Shape();
  plate.moveTo(-W / 2, baseY);
  plate.lineTo(W / 2, baseY);
  plate.lineTo(W / 2, baseY + H);
  plate.lineTo(-W / 2, baseY + H);
  plate.closePath();
  const rearOpening = (x: number, y: number, w: number, h: number) => {
    const path = new THREE.Path();
    path.moveTo(x - w / 2, y - h / 2);
    path.lineTo(x - w / 2, y + h / 2);
    path.lineTo(x + w / 2, y + h / 2);
    path.lineTo(x + w / 2, y - h / 2);
    path.closePath();
    plate.holes.push(path);
  };
  const relief = (x: number, y: number, z: number, w: number, h: number, mat: THREE.Material) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.002), mat);
    part.position.set(x, y, z);
    rear.add(part);
  };
  const bolt = (x: number, y: number) => {
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.002, 10), pal.caseTrim);
    head.rotation.x = Math.PI / 2;
    head.position.set(x, y, 0.003);
    rear.add(head);
    relief(x, y, 0.0032, 0.0035, 0.0009, pal.caseChassis);
  };

  const ioZ = -W / 2 + 0.055;
  const ioY = mbY + 0.071;
  rearOpening(ioZ, ioY, 0.044, 0.154);
  relief(ioZ, ioY, -0.002, 0.048, 0.158, pal.caseTrim);
  for (let row = 0; row < 6; row++) {
    for (const side of [-1, 1]) {
      const x = ioZ + side * 0.0095;
      const y = ioY - 0.059 + row * 0.023;
      if (row === 0) {
        const jack = new THREE.Mesh(new THREE.TorusGeometry(0.004, 0.0012, 6, 16), pal.caseChrome);
        jack.position.set(x, y, 0.0004);
        rear.add(jack);
      } else if (row === 2) {
        const terminal = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.005, 12), pal.heatsinkBrushed);
        terminal.rotation.x = Math.PI / 2;
        terminal.position.set(x, y, 0.0015);
        rear.add(terminal);
      } else if (row === 5 && side === 1) {
        relief(x, y, 0, 0.017, 0.015, pal.heatsinkBrushed);
        relief(x, y, 0.0005, 0.014, 0.012, pal.caseChassis);
        for (let pin = -3; pin <= 3; pin++) relief(x + pin * 0.0016, y + 0.004, 0.001, 0.0007, 0.003, pal.caseTrim);
      } else {
        relief(x, y, 0, 0.016, 0.009, pal.heatsinkBrushed);
        relief(x, y, 0.0004, 0.014, 0.007, pal.caseChassis);
        relief(x, y + 0.001, 0.0008, 0.011, 0.0016, pal.caseTrim);
      }
    }
  }

  const slotCoverCount = H < 0.4 ? 4 : 7;
  for (let k = 0; k < slotCoverCount; k++) {
    const y = mbY - 0.022 - k * 0.0203;
    relief(-0.005, y, 0.001, 0.133, 0.017, pal.caseTrim);
    for (let j = 0; j < 11; j++) {
      relief(-0.062 + j * 0.0105, y, 0.0013, 0.0065, 0.01, pal.caseChassis);
    }
    bolt(0.054, y);
  }

  // Open the wall over the PSU housing so its actual inlet and rocker remain visible.
  rearOpening(-0.01, baseY + 0.043, 0.144, 0.076);
  for (const x of [-0.086, 0.066]) {
    bolt(x, baseY + 0.01);
    bolt(x, baseY + 0.076);
  }
  const rearFanY = Math.min(baseY + H - 0.105, mbY + 0.092);
  const rearFanZ = W / 2 - 0.075;
  const radius = profile.rearFanRadius;
  const vent = new THREE.Path();
  vent.absarc(rearFanZ, rearFanY, radius, 0, Math.PI * 2, true);
  plate.holes.push(vent);
  // Three r175 triangulates the lids from the first bevel layer.
  const rearPanel = new THREE.ExtrudeGeometry(plate, {
    depth: 0.0016, bevelSize: 0.0002, bevelThickness: 0.0002, bevelSegments: 1, curveSegments: 32,
  });
  rearPanel.translate(0, 0, -0.0018);
  rear.add(new THREE.Mesh(rearPanel, pal.caseChassis));
  for (let i = 1; i <= 8; i++) {
    const wire = new THREE.Mesh(new THREE.TorusGeometry(radius * i / 8, 0.0012, 5, 40), pal.caseTrim);
    wire.position.set(rearFanZ, rearFanY, 0.001);
    rear.add(wire);
  }
  for (const sign of [-1, 1]) {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(radius * 2.64, 0.003, 0.002), pal.caseTrim);
    brace.rotation.z = sign * Math.PI / 4;
    brace.position.set(rearFanZ, rearFanY, -0.001);
    rear.add(brace);
    for (const sy of [-1, 1]) bolt(rearFanZ + sign * radius * 0.93, rearFanY + sy * radius * 0.93);
  }
  const rearFan = createFanAssembly(radius, 0.022, pal, spinningFans, hasRgbFans);
  rearFan.rotation.y = Math.PI / 2;
  rearFan.position.set(-L / 2 + 0.017, rearFanY, rearFanZ);
  group.add(rearFan);

  // Chamfered PSU shroud (bottom chamber; shortened open-front layout on Focus 2)
  const radSupport = caseRadiatorSupport(component?.id, component?.name);
  const shroud = caseShroud(dims, profile.openFrontShroud, radSupport.frontShroudCutout);
  const shroudH = shroud.top - baseY;
  const shroudL = shroud.length;
  const passThrough = new THREE.Group();
  passThrough.name = 'psu-cable-pass-through';
  passThrough.position.set(shroud.passX, shroud.top, shroud.passZ);
  const bounds = {
    rear: shroud.rear - shroud.passX,
    front: shroud.rear + shroudL - shroud.passX,
    left: shroud.centerZ - shroud.width / 2 - shroud.passZ,
    right: shroud.centerZ + shroud.width / 2 - shroud.passZ,
  };
  const hw = shroud.passWidth / 2;
  const hd = shroud.passDepth / 2;
  const panel = (fromX: number, toX: number, fromZ: number, toZ: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(toX - fromX, 0.003, toZ - fromZ), pal.heatsinkDark);
    mesh.position.set((fromX + toX) / 2, 0, (fromZ + toZ) / 2);
    passThrough.add(mesh);
  };
  // Four coplanar pieces leave a real opening rather than drawing a socket over solid steel.
  panel(bounds.rear, -hw, bounds.left, bounds.right);
  panel(hw, bounds.front, bounds.left, bounds.right);
  panel(-hw, hw, bounds.left, -hd);
  panel(-hw, hw, hd, bounds.right);
  const grommet = new THREE.Shape();
  grommet.moveTo(-hw - 0.003, -hd - 0.003);
  grommet.lineTo(hw + 0.003, -hd - 0.003);
  grommet.lineTo(hw + 0.003, hd + 0.003);
  grommet.lineTo(-hw - 0.003, hd + 0.003);
  grommet.closePath();
  const aperture = new THREE.Path();
  aperture.moveTo(-hw, -hd);
  aperture.lineTo(-hw, hd);
  aperture.lineTo(hw, hd);
  aperture.lineTo(hw, -hd);
  aperture.closePath();
  grommet.holes.push(aperture);
  const gasket = new THREE.Mesh(new THREE.ExtrudeGeometry(grommet, { depth: 0.003, bevelEnabled: false }), pal.braidedCable);
  gasket.rotation.x = -Math.PI / 2;
  gasket.position.y = 0.001;
  passThrough.add(gasket);
  group.add(passThrough);

  const shroudSide = new THREE.Mesh(new THREE.BoxGeometry(shroudL, shroudH, 0.007), pal.caseChassis);
  shroudSide.position.set(-L / 2 + shroudL / 2 + 0.014, baseY + shroudH / 2, W / 2 - 0.014);
  group.add(shroudSide);
  if (!isDefine) {
    const shroudVent = meshPanel(shroudL * 0.28, shroudH - 0.028, 0.002, pal, 0.0065);
    shroudVent.position.set(-L / 2 + 0.014 + shroudL * 0.8, baseY + shroudH / 2, W / 2 - 0.0095);
    group.add(shroudVent);
  }
  const shroudLine = new THREE.Mesh(
    new THREE.BoxGeometry(shroudL - 0.04, 0.0026, 0.0026),
    isNorth ? pal.copperPipe : pal.caseTrim,
  );
  shroudLine.position.set(-L / 2 + shroudL / 2 + 0.014, baseY + shroudH + 0.003, W / 2 - 0.011);
  group.add(shroudLine);

  // Front fascia (+X) — dedicated sculpted fascia per case family
  if (isPanoramicFront) {
    const frontGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.006, H - 0.022, W - 0.022),
      pal.caseGlass,
    );
    frontGlass.position.set(L / 2 - 0.004, baseY + H / 2, 0);
    frontGlass.castShadow = false;
    group.add(frontGlass);

    for (let i = 0; i < 3; i += 1) {
      const fan = createFanAssembly(0.048, 0.02, pal, spinningFans, hasRgbFans);
      fan.position.set(L / 2 - 0.08, baseY + 0.155 + i * 0.112, -W / 2 + 0.048);
      group.add(fan);
    }
  } else {
    if (!isDefine) {
      // Sculpted front corner pillars + outer bezel header/chin so every front panel is cleanly framed
      const pillarGeo = createBeveledBoxGeometry(0.018, H, 0.018, 0.002, 0.003);
      for (const pz of [-W / 2 + 0.009, W / 2 - 0.009]) {
        const pillar = new THREE.Mesh(pillarGeo, pal.caseTrim);
        pillar.position.set(L / 2 - 0.009, baseY + H / 2, pz);
        group.add(pillar);
      }
      const bezelBarGeo = createBeveledBoxGeometry(0.016, 0.016, W - 0.018, 0.002, 0.003);
      for (const by of [baseY + 0.008, baseY + H - 0.008]) {
        const bar = new THREE.Mesh(bezelBarGeo, pal.caseTrim);
        bar.position.set(L / 2 - 0.008, by, 0);
        group.add(bar);
      }
    }

    let frontFanCenterY = baseY + H / 2;

    if (isNorth) {
      // North Charcoal Black: 10 vertical walnut wood slats inside matte bezel over recessed mesh filter
      const filter = meshPanel(W - 0.036, H - 0.032, 0.003, pal, 0.006);
      filter.rotation.y = Math.PI / 2;
      filter.position.set(L / 2 - 0.011, baseY + H / 2, 0);
      group.add(filter);

      const slatCount = 10;
      const pitch = (W - 0.042) / slatCount;
      const slatGeo = createBeveledBoxGeometry(0.013, H - 0.034, pitch * 0.56, 0.0012, 0.002);
      for (let i = 0; i < slatCount; i += 1) {
        const slat = new THREE.Mesh(slatGeo, pal.caseWoodSlat);
        slat.position.set(L / 2 - 0.001, baseY + H / 2, (i - (slatCount - 1) / 2) * pitch);
        group.add(slat);
      }
    } else if (isMeshify) {
      // Meshify 2 Compact: true 3D angular diamond-faceted mesh flush inside chamfered matte frame
      const bezelCheekGeo = createBeveledBoxGeometry(0.014, H - 0.024, 0.012, 0.002, 0.002);
      for (const cz of [-W / 2 + 0.018, W / 2 - 0.018]) {
        const cheek = new THREE.Mesh(bezelCheekGeo, pal.caseChassis);
        cheek.position.set(L / 2 - 0.004, baseY + H / 2, cz);
        group.add(cheek);
      }
      const facetedMesh = createFacetedMeshifyFront(W - 0.046, H - 0.034, pal);
      facetedMesh.position.set(L / 2 - 0.006, baseY + H / 2, 0);
      group.add(facetedMesh);
      // Subtle angled side intake bevel strips visible from Isometry
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.01, 0.024), pal.caseChrome);
      badge.position.set(L / 2 + 0.002, baseY + 0.028, 0);
      group.add(badge);
    } else if (isTorrent) {
      // Torrent: bold open vertical slatted grille wrapping into sculpted side cheeks + fine dust filter
      const filter = meshPanel(W - 0.04, H - 0.034, 0.003, pal, 0.006);
      filter.rotation.y = Math.PI / 2;
      filter.position.set(L / 2 - 0.014, baseY + H / 2, 0);
      group.add(filter);

      const barCount = 7;
      const barPitch = (W - 0.044) / barCount;
      const barGeo = createBeveledBoxGeometry(0.016, H - 0.034, 0.0065, 0.0012, 0.0018);
      for (let i = 0; i < barCount; i += 1) {
        const bar = new THREE.Mesh(barGeo, pal.caseTrim);
        bar.position.set(L / 2 - 0.001, baseY + H / 2, (i - (barCount - 1) / 2) * barPitch);
        group.add(bar);
      }
      // Sculpted top/bottom angled intake louvres & side cheeks visible in Isometry
      const cheekGeo = createBeveledBoxGeometry(0.026, H - 0.024, 0.012, 0.003, 0.004);
      for (const cz of [-W / 2 + 0.012, W / 2 - 0.012]) {
        const cheek = new THREE.Mesh(cheekGeo, pal.caseChassis);
        cheek.position.set(L / 2 - 0.01, baseY + H / 2, cz);
        group.add(cheek);
      }
    } else if (isPop) {
      // Pop Air RGB / Pop Mini Air RGB: framed fine honeycomb mesh upper fascia + lower magnetic 5.25" drawer
      const drawerH = H < 0.4 ? 0.068 : 0.084;
      const meshH = H - drawerH - 0.038;
      const meshCenterY = baseY + drawerH + 0.022 + meshH / 2;
      frontFanCenterY = meshCenterY;

      const frontMesh = meshPanel(W - 0.04, meshH, 0.004, pal, 0.0055);
      frontMesh.rotation.y = Math.PI / 2;
      frontMesh.position.set(L / 2 - 0.004, meshCenterY, 0);
      // Matte outer framing ribs + divider bar above the hidden 5.25" drawer
      const divider = new THREE.Mesh(
        createBeveledBoxGeometry(0.014, 0.008, W - 0.024, 0.0015, 0.002),
        pal.caseTrim,
      );
      divider.position.set(L / 2 - 0.004, baseY + drawerH + 0.018, 0);
      // Magnetic lower 5.25" hidden drawer cover + signature small accent fabric pull tab
      const drawerPanel = new THREE.Mesh(
        createBeveledBoxGeometry(0.012, drawerH - 0.006, W - 0.036, 0.002, 0.003),
        pal.caseChassis,
      );
      drawerPanel.position.set(L / 2 - 0.004, baseY + 0.014 + drawerH / 2 - 0.003, 0);
      const drawerTab = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.016, 0.007), pal.copperPipe);
      drawerTab.position.set(L / 2 + 0.002, baseY + 0.036, W / 2 - 0.022);
      group.add(frontMesh, divider, drawerPanel, drawerTab);
    } else if (isFocus) {
      // Focus 2 Black Solid: dense dark stamped-steel full-height mesh front inside a chamfered outer frame
      const meshW = W - 0.044;
      const meshH = H - 0.034;
      const outerMesh = meshPanel(meshW, meshH, 0.003, pal, 0.0034);
      outerMesh.rotation.y = Math.PI / 2;
      outerMesh.position.set(L / 2 - 0.0035, baseY + H / 2, 0);

      // Recessed half-pitch shifted inner mesh + dark horizontal micro-louvers give Focus 2 true mesh density
      const innerMesh = meshPanel(meshW, meshH, 0.0025, pal, 0.0034);
      const innerUv = innerMesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < innerUv.count; i += 1) {
        innerUv.setXY(i, innerUv.getX(i) + 0.5, innerUv.getY(i) + 0.5);
      }
      innerUv.needsUpdate = true;
      innerMesh.rotation.y = Math.PI / 2;
      innerMesh.position.set(L / 2 - 0.007, baseY + H / 2, 0);

      const baffleCount = 24;
      const baffleGeo = new THREE.BoxGeometry(0.0022, 0.0024, meshW - 0.004);
      for (let b = 0; b < baffleCount; b += 1) {
        const baffle = new THREE.Mesh(baffleGeo, pal.heatsinkDark);
        baffle.position.set(
          L / 2 - 0.009,
          baseY + 0.024 + (b / (baffleCount - 1)) * (meshH - 0.014),
          0,
        );
        group.add(baffle);
      }

      const sideBezelGeo = createBeveledBoxGeometry(0.02, H - 0.02, 0.014, 0.003, 0.004);
      for (const cz of [-W / 2 + 0.014, W / 2 - 0.014]) {
        const bezel = new THREE.Mesh(sideBezelGeo, pal.caseChassis);
        bezel.position.set(L / 2 - 0.008, baseY + H / 2, cz);
        group.add(bezel);
      }
      group.add(outerMesh, innerMesh);
    } else if (!isDefine) {
      // Generic airflow mesh case
      const frontMesh = meshPanel(W - 0.036, H - 0.03, 0.004, pal, 0.006);
      frontMesh.rotation.y = Math.PI / 2;
      frontMesh.position.set(L / 2 - 0.004, baseY + H / 2, 0);
      group.add(frontMesh);
    }

    // Front intake fans: RGB rings ONLY when hasRgbFans is true. Kept in their own
    // group so a front-mounted AIO radiator can replace them (syncFrontIntakeFans).
    const frontFans = new THREE.Group();
    frontFans.name = 'case-front-fans';
    group.add(frontFans);
    for (let i = 0; i < profile.frontFanCount; i += 1) {
      const fan = createFanAssembly(profile.frontFanRadius, 0.022, pal, spinningFans, hasRgbFans);
      fan.rotation.y = Math.PI / 2;
      fan.position.set(
        L / 2 - 0.032,
        frontFanCenterY + (i - (profile.frontFanCount - 1) / 2) * profile.frontFanSpacing,
        0,
      );
      frontFans.add(fan);
    }
  }

  // Removable Side Panel (+Z) — authentic TG, Mesh (North), or Solid Steel (Define / Focus 2 / Torrent)
  // Clicking "Скло", selecting any internal slot, or entering "Розбір" smoothly removes this panel.
  const glassPanel = new THREE.Group();
  const paneH = H - 0.016;
  // The Define side panel meets the intake rail, leaving a 1 mm service seam.
  const panelFrontInset = isDefine ? intakeDepth + 0.001 : 0.008;
  const paneL = L - 0.008 - panelFrontInset;
  const paneX = (0.008 - panelFrontInset) / 2;
  const bezelT = 0.006;

  if (sidePanel === 'solid') {
    const solidPane = new THREE.Mesh(
      createBeveledBoxGeometry(paneL, paneH, 0.0055, 0.0012, 0.0025),
      pal.caseChassis,
    );
    solidPane.position.set(paneX, baseY + H / 2, W / 2 - 0.003);
    glassPanel.add(solidPane);

    if (isTorrent) {
      // Torrent sculpted diagonal/stepped upper contour accent along the solid side panel
      const topContour = new THREE.Mesh(
        new THREE.BoxGeometry(paneL - 0.024, 0.018, 0.002),
        pal.caseTrim,
      );
      topContour.position.set(0, baseY + H - 0.036, W / 2 + 0.0002);
      const rearGroove = new THREE.Mesh(new THREE.BoxGeometry(0.014, paneH - 0.04, 0.002), pal.caseTrim);
      rearGroove.position.set(-paneL / 2 + 0.02, baseY + H / 2, W / 2 + 0.0002);
      glassPanel.add(topContour, rearGroove);
    } else if (isFocus) {
      // Focus 2 recessed rear grip strip on solid steel panel
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.016, paneH * 0.42, 0.0025), pal.caseTrim);
      grip.position.set(-paneL / 2 + 0.022, baseY + H / 2, W / 2 + 0.0004);
      glassPanel.add(grip);
    } else {
      // Define 7 Compact hairline acoustic bevel trim
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.003, paneH - 0.032, 0.0018), pal.caseTrim);
      seam.position.set(paneX + paneL / 2 - 0.002, baseY + H / 2, W / 2 + 0.0004);
      glassPanel.add(seam);
    }
  } else if (sidePanel === 'mesh') {
    // North Charcoal Black Mesh: fine perforated steel mesh side panel framed by matte steel border
    const meshPane = meshPanel(paneL - 0.02, paneH - 0.02, 0.0035, pal, 0.0055);
    meshPane.position.set(0, baseY + H / 2, W / 2 - 0.003);
    meshPane.castShadow = false;
    glassPanel.add(meshPane);

    const frameT = 0.012;
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(paneL, frameT, 0.006), pal.caseChassis);
    fTop.position.set(0, baseY + H - frameT / 2 - 0.008, W / 2 - 0.003);
    const fBot = new THREE.Mesh(new THREE.BoxGeometry(paneL, frameT, 0.006), pal.caseChassis);
    fBot.position.set(0, baseY + frameT / 2 + 0.008, W / 2 - 0.003);
    const fRear = new THREE.Mesh(new THREE.BoxGeometry(frameT, paneH, 0.006), pal.caseChassis);
    fRear.position.set(-paneL / 2 + frameT / 2, baseY + H / 2, W / 2 - 0.003);
    const fFront = new THREE.Mesh(new THREE.BoxGeometry(frameT, paneH, 0.006), pal.caseChassis);
    fFront.position.set(paneL / 2 - frameT / 2, baseY + H / 2, W / 2 - 0.003);
    glassPanel.add(fTop, fBot, fRear, fFront);
  } else {
    // Tempered Glass (TG): Meshify 2 Compact, Pop Air RGB, Pop Mini Air RGB, panoramic
    const pane = new THREE.Mesh(new THREE.BoxGeometry(paneL, paneH, 0.005), pal.caseGlass);
    pane.position.set(0, baseY + H / 2, W / 2 - 0.003);
    pane.castShadow = false;
    glassPanel.add(pane);

    const bTop = new THREE.Mesh(new THREE.BoxGeometry(paneL, bezelT, 0.006), pal.caseGlassBorder);
    bTop.position.set(0, baseY + H - bezelT / 2 - 0.008, W / 2 - 0.003);
    const bBot = new THREE.Mesh(new THREE.BoxGeometry(paneL, bezelT, 0.006), pal.caseGlassBorder);
    bBot.position.set(0, baseY + bezelT / 2 + 0.008, W / 2 - 0.003);
    const bRear = new THREE.Mesh(new THREE.BoxGeometry(bezelT, paneH, 0.006), pal.caseGlassBorder);
    bRear.position.set(-paneL / 2 + bezelT / 2, baseY + H / 2, W / 2 - 0.003);
    const bFront = new THREE.Mesh(new THREE.BoxGeometry(bezelT, paneH, 0.006), pal.caseGlassBorder);
    bFront.position.set(paneL / 2 - bezelT / 2, baseY + H / 2, W / 2 - 0.003);
    glassPanel.add(bTop, bBot, bRear, bFront);

    // Pop Air / panoramic use rear chrome thumbscrews; Meshify 2 Compact is tool-less push-to-lock
    if (!isMeshify) {
      const thumbGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.004, 14);
      for (const sy of [-1, 1]) {
        const screw = new THREE.Mesh(thumbGeo, pal.caseChrome);
        screw.rotation.x = Math.PI / 2;
        screw.position.set(-paneL / 2 + 0.014, baseY + H / 2 + sy * (paneH / 2 - 0.022), W / 2 + 0.001);
        glassPanel.add(screw);
      }
    }
  }

  group.add(glassPanel);
  tagSlot(group, 'CASE');
  return { group, glassPanel };
}

/** Finned heatsink block: dark base with brushed fins merged by batchStaticMeshes. */
function finnedHeatsink(
  len: number,
  width: number,
  height: number,
  alongX: boolean,
  pal: ForgeMaterialPalette,
): THREE.Group {
  const g = new THREE.Group();
  const baseH = height * 0.35;
  const base = new THREE.Mesh(
    createBeveledBoxGeometry(alongX ? len : width, alongX ? width : len, baseH, 0.0015, 0.003),
    pal.heatsinkDark,
  );
  base.position.z = baseH / 2;
  g.add(base);
  const count = Math.max(3, Math.floor(width / 0.003));
  const finGeo = new THREE.BoxGeometry(alongX ? len - 0.004 : 0.0016, alongX ? 0.0016 : len - 0.004, height - baseH);
  for (let k = 0; k < count; k += 1) {
    const off = -width / 2 + 0.002 + (k / Math.max(1, count - 1)) * (width - 0.004);
    const fin = new THREE.Mesh(finGeo, k % 3 === 0 ? pal.heatsinkBrushed : pal.caseTrim);
    fin.position.set(alongX ? 0 : off, alongX ? off : 0, baseH + (height - baseH) / 2);
    g.add(fin);
  }
  return g;
}

function buildMotherboard(
  component: ComponentDto,
  pal: ForgeMaterialPalette,
): THREE.Group {
  // Board-local: +X toward the case front, +Y up, +Z out of the board.
  const group = new THREE.Group();
  const cpuPkg = cpuPackageProfile(component.specs.socket);
  const isLga = cpuPkg.variant === 'LGA1700';
  const isAm4 = cpuPkg.variant === 'AM4';
  const profile = motherboardProfile(component.specs.formFactor);
  const style = motherboardVisualStyle(component.name, component.specs, component.brand);
  const isItx = profile.dimmSlots === 2;
  const boardBottom = 0.1525 - profile.height;
  const ioX = isItx ? -0.062 : -0.1;
  const connectorX = profile.width / 2 - 0.01;
  const armorMat = style.silverArmor ? pal.heatsinkBrushed : pal.caseChassis;
  const accentTrimMat = style.silverArmor ? pal.nickelIhs : pal.heatsinkBrushed;

  const pcb = new THREE.Mesh(
    createBeveledBoxGeometry(profile.width, profile.height, 0.0018, 0.0006, 0.002),
    pal.pcbMatte,
  );
  pcb.position.y = boardBottom + profile.height / 2;
  group.add(pcb);

  // Rear I/O metallic port stack visible from rear / exploded view
  const ioH = isItx ? 0.094 : 0.13;
  const ioY = isItx ? 0.094 : 0.077;
  const ioPorts = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, ioH - 0.014, 0.022),
    pal.caseChrome,
  );
  ioPorts.position.set(ioX - 0.014, ioY, 0.012);
  group.add(ioPorts);

  // Rear I/O shroud: differentiated by series (STRIX angled slash vs TUF armored chamfer)
  const ioShroud = new THREE.Mesh(
    createBeveledBoxGeometry(0.038, ioH, 0.029, 0.004, 0.005),
    armorMat,
  );
  ioShroud.position.set(ioX, ioY, 0.0155);
  const ioFacet = new THREE.Mesh(
    createBeveledBoxGeometry(0.026, ioH * 0.74, 0.004, 0.0018, 0.003),
    style.line === 'STRIX' ? pal.heatsinkDark : accentTrimMat,
  );
  ioFacet.position.set(ioX + 0.002, ioY, 0.031);
  group.add(ioShroud, ioFacet);
  const ribGeo = new THREE.BoxGeometry(0.018, 0.0014, 0.0018);
  for (let j = 0; j < 5; j++) {
    const rib = new THREE.Mesh(ribGeo, accentTrimMat);
    rib.rotation.z = style.line === 'STRIX' ? 0.46 : -0.22;
    rib.position.set(ioX, ioY - ioH * 0.41 + j * 0.004, 0.034);
    group.add(rib);
  }

  if (style.line === 'STRIX') {
    const slash = new THREE.Mesh(
      new THREE.BoxGeometry(0.0032, ioH * (style.flagshipArmor ? 0.68 : 0.54), 0.0024),
      accentTrimMat,
    );
    slash.position.set(ioX + 0.003, ioY, 0.0332);
    slash.rotation.z = -0.18;
    const ioLine = new THREE.Mesh(
      new THREE.BoxGeometry(style.flagshipArmor ? 0.0024 : 0.0016, ioH * (style.flagshipArmor ? 0.62 : 0.42), 0.0018),
      pal.accentEmissive,
    );
    ioLine.position.set(ioX + 0.017, ioY, 0.0312);
    group.add(slash, ioLine);
    if (!style.flagshipArmor && !style.silverArmor && !isItx) {
      // B650E-F: second subtle parallel brushed metallic stripe on the dark I/O shroud
      const slash2 = new THREE.Mesh(new THREE.BoxGeometry(0.0022, ioH * 0.46, 0.0024), accentTrimMat);
      slash2.position.set(ioX - 0.005, ioY - 0.006, 0.0332);
      slash2.rotation.z = -0.18;
      group.add(slash2);
    }
    if (style.flagshipArmor) {
      // B650E-E flagship: top-right 2-digit Q-Code POST debug LED readout
      const postLed = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.01, 0.004), pal.heatsinkDark);
      postLed.position.set(connectorX - 0.022, 0.136, 0.004);
      const postGlow = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.005, 0.0012), pal.accentEmissive);
      postGlow.position.set(connectorX - 0.022, 0.136, 0.0066);
      group.add(postLed, postGlow);
    }
  } else if (style.line === 'TUF') {
    // TUF GAMING: angular military chamfer badge + dual signature amber hazard stripes on I/O shroud
    const tufPlate = new THREE.Mesh(
      createBeveledBoxGeometry(0.028, ioH * 0.42, 0.0032, 0.001, 0.002),
      pal.caseTrim,
    );
    tufPlate.position.set(ioX + 0.001, ioY + 0.012, 0.0325);
    group.add(tufPlate);
    for (let s = 0; s < 2; s += 1) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.0038, 0.0026), pal.accentEmissive);
      stripe.position.set(ioX + 0.002, ioY - ioH * 0.24 - s * 0.0085, 0.0334);
      stripe.rotation.z = -0.22;
      group.add(stripe);
    }
  } else if (style.line === 'MSI' || style.line === 'GIGABYTE') {
    const brandBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.004, ioH * 0.58, 0.0026),
      style.line === 'GIGABYTE' ? pal.accentEmissive : accentTrimMat,
    );
    brandBar.position.set(ioX + 0.006, ioY, 0.0332);
    group.add(brandBar);
  }

  // Dual gold Wi-Fi SMA antenna jacks on rear I/O stack when board has integrated Wi-Fi
  if (style.hasWifi) {
    for (const wy of [-0.012, 0.004]) {
      const sma = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.008, 12), pal.copperPipe);
      sma.rotation.z = Math.PI / 2;
      sma.position.set(ioX - 0.022, ioY + wy, 0.012);
      group.add(sma);
    }
  }

  // L-shaped VRM heatsinks (top and left of the socket) + chokes + solid VRM capacitors
  const vrmTopLen = isItx ? 0.072 : 0.098;
  const vrmLeftLen = isItx ? 0.076 : 0.098;
  const vrmTop = finnedHeatsink(vrmTopLen, 0.025, 0.025, true, pal);
  vrmTop.position.set(isItx ? -0.012 : -0.016, 0.128, 0.001);
  const vrmLeft = finnedHeatsink(vrmLeftLen, 0.021, 0.023, false, pal);
  vrmLeft.position.set(isItx ? -0.056 : -0.07, isItx ? 0.08 : 0.07, 0.001);
  vrmTop.name = 'vrm-top';
  vrmLeft.name = 'vrm-left';
  for (const sink of [vrmTop, vrmLeft]) {
    const bounds = new THREE.Box3().setFromObject(sink, true).translate(sink.position.clone().negate());
    bounds.max.z += 0.004; // Include optional armour caps.
    sink.userData.clearanceBox = bounds;
  }
  group.add(vrmTop, vrmLeft);

  if (style.silverArmor) {
    // ROG STRIX B650-A: silver/white aluminum armor caps on BOTH top and left VRM heatsinks
    const topCap = new THREE.Mesh(
      createBeveledBoxGeometry(vrmTopLen - 0.004, 0.022, 0.0042, 0.001, 0.002),
      pal.heatsinkBrushed,
    );
    topCap.position.set(vrmTop.position.x, vrmTop.position.y, 0.0268);
    const leftCap = new THREE.Mesh(
      createBeveledBoxGeometry(0.019, vrmLeftLen - 0.006, 0.004, 0.001, 0.002),
      pal.heatsinkBrushed,
    );
    leftCap.position.set(vrmLeft.position.x, vrmLeft.position.y, 0.0248);
    group.add(topCap, leftCap);
  } else if (style.line === 'TUF') {
    // TUF GAMING: beveled gunmetal top VRM cap with chamfered military cutout
    const tufTopCap = new THREE.Mesh(
      createBeveledBoxGeometry(vrmTopLen - 0.006, 0.018, 0.0036, 0.001, 0.002),
      pal.caseTrim,
    );
    tufTopCap.position.set(vrmTop.position.x, vrmTop.position.y, 0.0265);
    group.add(tufTopCap);
  } else if (style.flagshipArmor) {
    // B650E-E flagship: stepped brushed top VRM bridge cap
    const strixCap = new THREE.Mesh(
      createBeveledBoxGeometry(vrmTopLen - 0.01, 0.012, 0.003, 0.001, 0.0018),
      pal.heatsinkBrushed,
    );
    strixCap.position.set(vrmTop.position.x, vrmTop.position.y + 0.003, 0.0265);
    group.add(strixCap);
  }

  const chokeGeo = new THREE.BoxGeometry(0.0062, 0.0062, 0.0058);
  for (let k = 0; k < 10; k += 1) {
    const choke = new THREE.Mesh(chokeGeo, pal.caseTrim);
    if (k < 6) choke.position.set(-0.048 + k * 0.0115, 0.106, 0.004);
    else choke.position.set(-0.052, 0.098 - (k - 6) * 0.0115, 0.004);
    group.add(choke);
  }

  // Solid silver VRM filter capacitors adjacent to the chokes
  const vrmCapGeo = new THREE.CylinderGeometry(0.0026, 0.0026, 0.0065, 12);
  vrmCapGeo.rotateX(Math.PI / 2);
  for (let k = 0; k < 8; k += 1) {
    const vrmCap = new THREE.Mesh(vrmCapGeo, pal.caseChrome);
    if (k < 5) vrmCap.position.set(-0.044 + k * 0.0115, 0.097, 0.0042);
    else vrmCap.position.set(-0.044, 0.088 - (k - 5) * 0.0115, 0.0042);
    group.add(vrmCap);
  }

  // CPU socket: realistic ILM frame + hinged load lever + AM4/AM5 cooler retention hooks
  const sockW = isLga ? 0.043 : 0.046;
  const sockH = isLga ? 0.053 : 0.046;
  const socketBase = new THREE.Mesh(
    createBeveledBoxGeometry(sockW, sockH, 0.0042, 0.001, 0.002),
    isAm4 ? pal.caseTrim : pal.heatsinkDark,
  );
  socketBase.position.set(-0.018, 0.068, 0.003);
  group.add(socketBase);

  // Perimeter steel ILM retention bracket rails around the socket opening
  const railT = 0.0042;
  for (const sy of [-1, 1]) {
    const rH = new THREE.Mesh(
      new THREE.BoxGeometry(sockW + 0.002, railT, 0.003),
      pal.heatsinkBrushed,
    );
    rH.position.set(-0.018, 0.068 + sy * (sockH / 2 - railT / 2), 0.006);
    group.add(rH);
  }
  for (const sx of [-1, 1]) {
    const rV = new THREE.Mesh(
      new THREE.BoxGeometry(railT, sockH - railT * 2, 0.003),
      pal.heatsinkBrushed,
    );
    rV.position.set(-0.018 + sx * (sockW / 2 - railT / 2), 0.068, 0.006);
    group.add(rV);
  }
  // Hinged stainless load lever along right edge of socket
  const lever = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0011, 0.0011, sockH + 0.01, 8),
    pal.caseChrome,
  );
  lever.position.set(-0.018 + sockW / 2 + 0.004, 0.068, 0.005);
  group.add(lever);

  if (!isLga) {
    // Authentic AMD AM4/AM5 dual cooler retention brackets above & below socket
    for (const sy of [-1, 1]) {
      const clip = new THREE.Mesh(
        createBeveledBoxGeometry(0.048, 0.007, 0.006, 0.001, 0.0015),
        pal.caseChassis,
      );
      clip.position.set(-0.018, 0.068 + sy * (sockH / 2 + 0.009), 0.0045);
      group.add(clip);
    }
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const screw = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0022, 0.0022, 0.0032, 12),
        pal.caseChrome,
      );
      screw.rotation.x = Math.PI / 2;
      screw.position.set(-0.018 + sx * 0.022, 0.068 + sy * (sockH / 2 + 0.009), 0.0072);
      group.add(screw);
    }
  }

  for (let k = 0; k < profile.dimmSlots; k += 1) {
    const x = 0.044 + k * 0.0115;
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.132, 0.008), pal.caseChassis);
    slot.position.set(x, 0.07, 0.005);
    group.add(slot);
    const groove = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.129, 0.001), pal.heatsinkDark);
    groove.position.set(x, 0.07, 0.0092);
    group.add(groove);
    for (const ly of [0.14, 0.0]) {
      const latch = new THREE.Mesh(
        new THREE.BoxGeometry(0.0066, 0.007, 0.01),
        pal.heatsinkBrushed,
      );
      latch.rotation.x = ly ? -0.28 : 0.28;
      latch.position.set(x, ly, 0.006);
      group.add(latch);
    }
  }

  // Fan headers along the top edge
  for (const fx of [0.03, 0.06, connectorX]) {
    const hdr = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.005, 0.006), pal.caseChrome);
    hdr.position.set(fx, 0.146, 0.004);
    group.add(hdr);
  }

  // Primary M.2_1 socket & standoff right under the NVMe drive mount (clear of GPU backplate on all form factors)
  const m2Y = isItx ? 0.022 : 0.009;
  const m2Socket = new THREE.Mesh(new THREE.BoxGeometry(0.0065, 0.023, 0.0065), pal.caseChassis);
  m2Socket.position.set(-0.002, m2Y, 0.0045);
  const m2Standoff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0026, 0.0026, 0.0055, 12),
    pal.caseChrome,
  );
  m2Standoff.rotation.x = Math.PI / 2;
  m2Standoff.position.set(-0.082, m2Y, 0.004);
  group.add(m2Socket, m2Standoff);

  // PCIe: steel-armoured x16, a second x16 (x4 electrical) and an x1
  const pcie1 = new THREE.Mesh(
    createBeveledBoxGeometry(0.09, 0.0085, 0.011, 0.0008, 0.002),
    pal.caseChrome,
  );
  pcie1.position.set(isItx ? -0.035 : -0.046, isItx ? -0.018 : -0.024, 0.006);
  const pcieLatch = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.012, 0.011), pal.caseChassis);
  pcieLatch.position.set(isItx ? 0.015 : 0.004, pcie1.position.y, 0.006);
  const keyway = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.0032, 0.001), pal.caseChassis);
  keyway.position.copy(pcie1.position);
  keyway.position.z = 0.0118;
  group.add(pcie1, pcieLatch, keyway);
  if (profile.expansionSlots >= 2) {
    const miniSlot = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.007, 0.009), pal.caseChassis);
    miniSlot.position.set(-0.078, -0.055, 0.005);
    group.add(miniSlot);
  }
  if (profile.expansionSlots >= 3) {
    const secondary = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.007, 0.009), pal.caseChassis);
    secondary.position.set(-0.046, -0.095, 0.005);
    group.add(secondary);
  }

  // Secondary lower M.2 heatsinks (placed cleanly without overlapping primary M.2_1 or Mini-ITX chipset)
  const driveMounts = isItx
    ? []
    : profile.expansionSlots >= 3
      ? [[-0.03, -0.068], [-0.046, boardBottom + 0.024]]
      : [[-0.03, boardBottom + 0.024]];
  for (const [mx, my] of driveMounts) {
    const hs = finnedHeatsink(0.082, 0.021, 0.008, true, pal);
    hs.position.set(mx, my, 0.001);
    for (const end of [-1, 1]) {
      const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.002, 10), pal.caseChrome);
      stud.rotation.x = Math.PI / 2;
      stud.position.set(mx + end * 0.037, my, 0.009);
      group.add(stud);
    }
    group.add(hs);
  }

  // Chipset heatsink: framed dark anodized face with crisp outward-facing inset chipset print
  const chipSize = isItx ? 0.032 : 0.064;
  const chipX = isItx ? 0.025 : 0.052;
  const chipY = isItx ? 0.03 : boardBottom + 0.048;
  const chipset = new THREE.Mesh(
    createBeveledBoxGeometry(chipSize, chipSize, 0.012, 0.003, 0.005),
    armorMat,
  );
  chipset.position.set(chipX, chipY, 0.007);
  const chipFrame = new THREE.Mesh(
    new THREE.BoxGeometry(chipSize * 0.9, chipSize * 0.9, 0.0022),
    pal.heatsinkBrushed,
  );
  chipFrame.position.set(chipX, chipY, 0.0138);
  const chipFace = new THREE.Mesh(
    new THREE.BoxGeometry(chipSize * 0.78, chipSize * 0.78, 0.0018),
    pal.heatsinkDark,
  );
  chipFace.position.set(chipX, chipY, 0.0152);
  const chipSub =
    style.line === 'STRIX'
      ? 'ROG STRIX'
      : style.line === 'TUF'
        ? 'TUF GAMING'
        : component.specs.socket?.toUpperCase() ?? '';
  const chipLabel = surfacePrint(
    pal,
    new THREE.PlaneGeometry(chipSize * 0.6, chipSize * 0.36),
    style.chipsetPrint,
    chipSub,
    false,
  );
  chipLabel.position.set(chipX, chipY, 0.0169);
  group.add(chipset, chipFrame, chipFace, chipLabel);

  // Audio section: shielded codec + gold capacitors (lower-left, kept clear of Mini-ITX I/O shroud)
  const codec = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.003), pal.heatsinkBrushed);
  codec.position.set(ioX, boardBottom + 0.016, 0.0025);
  group.add(codec);
  const capCount = isItx ? 3 : 6;
  const capBaseY = isItx ? boardBottom + 0.032 : boardBottom + 0.048;
  for (let k = 0; k < capCount; k += 1) {
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.003, 0.003, 0.0075, 14),
      pal.copperPipe,
    );
    cap.rotation.x = Math.PI / 2;
    cap.position.set(
      ioX - 0.01 + (k % 3) * 0.009,
      capBaseY - Math.floor(k / 3) * 0.009,
      0.005,
    );
    group.add(cap);
  }

  // CMOS battery
  const cmos = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.01, 0.0035, 24),
    pal.caseChrome,
  );
  cmos.rotation.x = Math.PI / 2;
  cmos.position.set(0.012, isItx ? 0.072 : -0.06, 0.003);
  group.add(cmos);

  // Power connectors and I/O headers on the edges (1 or 2 × 8-pin EPS by board class)
  const epsBaseX = isItx ? -0.058 : -0.086;
  for (let e = 0; e < style.eps8PinCount; e += 1) {
    const eps8 = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.009, 0.011), pal.caseChassis);
    eps8.position.set(epsBaseX + e * 0.018, 0.147, 0.006);
    group.add(eps8);
  }
  const atx24 = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.056, 0.011), pal.caseChassis);
  atx24.position.set(connectorX, 0.045, 0.006);
  const usbC = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.014, 0.008), pal.caseChrome);
  usbC.position.set(connectorX, 0.0, 0.005);
  group.add(atx24, usbC);
  for (let k = 0; k < (isItx ? 2 : 4); k += 1) {
    const sata = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.011, 0.008), pal.caseChassis);
    sata.position.set(connectorX - 0.001, boardBottom + 0.012 + k * 0.015, 0.005);
    group.add(sata);
  }
  for (const hx of [-0.02, 0.01, 0.04, connectorX - 0.024]) {
    const hdr = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.005, 0.006), pal.caseChassis);
    hdr.position.set(hx, boardBottom + 0.0055, 0.004);
    group.add(hdr);
  }

  tagSlot(group, 'MOTHERBOARD');
  return group;
}

function buildCpu(component: ComponentDto, pal: ForgeMaterialPalette): THREE.Group {
  const group = new THREE.Group();
  const pkg = cpuPackageProfile(component.specs.socket);
  const { variant, subW, subH, ihsW, ihsH } = pkg;

  const substrate = new THREE.Mesh(
    createBeveledBoxGeometry(subW, subH, 0.0015, 0.0004, 0.002),
    pal.pcbSubstrate,
  );
  substrate.position.z = 0.00075;
  group.add(substrate);

  // Pin-1 golden orientation triangle in bottom-left substrate corner
  const triShape = new THREE.Shape();
  triShape.moveTo(0, 0);
  triShape.lineTo(0.0036, 0);
  triShape.lineTo(0, 0.0036);
  triShape.closePath();
  const pin1 = new THREE.Mesh(new THREE.ShapeGeometry(triShape), pal.copperPipe);
  pin1.position.set(-subW / 2 + 0.0012, -subH / 2 + 0.0012, 0.00165);
  group.add(pin1);

  const hw = ihsW / 2;
  const hh = ihsH / 2;
  let ihsTopZ = 0.0015 + 0.0035;

  if (variant === 'LGA1700') {
    // LGA1700: stepped two-tier rectangular IHS with wider retention wing shoulders
    const baseFlange = new THREE.Mesh(
      createBeveledBoxGeometry(ihsW + 0.003, ihsH * 0.62, 0.0016, 0.0003, 0.0012),
      pal.nickelIhs,
    );
    baseFlange.position.z = 0.0023;
    const lid = new THREE.Mesh(
      createBeveledBoxGeometry(ihsW, ihsH, 0.0034, 0.0006, 0.0018),
      pal.nickelIhs,
    );
    lid.position.z = 0.0035;
    group.add(baseFlange, lid);
    ihsTopZ = 0.0052;
  } else if (variant === 'AM4') {
    // AM4: classic square chamfered solid IHS with wide beveled perimeter
    const lid = new THREE.Mesh(
      createBeveledBoxGeometry(ihsW, ihsH, 0.0036, 0.001, 0.0022),
      pal.nickelIhs,
    );
    lid.position.z = 0.0033;
    group.add(lid);
    ihsTopZ = 0.0051;
  } else {
    // AM5: iconic 8-notch "octopus" IHS + exposed gold SMD capacitor islands inside the notches
    const ihsShape = new THREE.Shape();
    const n = hw * 0.32;
    const d = hw * 0.16;
    ihsShape.moveTo(-hw, -hh);
    for (const [ax, ay, bx, by] of [
      [-hw, -hh, hw, -hh],
      [hw, -hh, hw, hh],
      [hw, hh, -hw, hh],
      [-hw, hh, -hw, -hh],
    ]) {
      const len = Math.hypot(bx - ax, by - ay);
      const ux = (bx - ax) / len;
      const uy = (by - ay) / len;
      const nx = -uy;
      const ny = ux;
      for (const t of [0.28, 0.72]) {
        const cx = ax + ux * len * t;
        const cy = ay + uy * len * t;
        ihsShape.lineTo(cx - (ux * n) / 2, cy - (uy * n) / 2);
        ihsShape.lineTo(cx - (ux * n) / 2 + nx * d, cy - (uy * n) / 2 + ny * d);
        ihsShape.lineTo(cx + (ux * n) / 2 + nx * d, cy + (uy * n) / 2 + ny * d);
        ihsShape.lineTo(cx + (ux * n) / 2, cy + (uy * n) / 2);

        // Exposed gold SMD capacitor island nestled cleanly in each AM5 cutout
        const smd = new THREE.Mesh(new THREE.BoxGeometry(0.0024, 0.0014, 0.0009), pal.copperPipe);
        smd.position.set(cx + nx * (d * 0.42), cy + ny * (d * 0.42), 0.0019);
        if (Math.abs(uy) > 0.5) smd.rotation.z = Math.PI / 2;
        group.add(smd);
      }
      ihsShape.lineTo(bx, by);
    }
    const ihsGeo = new THREE.ExtrudeGeometry(ihsShape, {
      depth: 0.0034,
      bevelEnabled: true,
      bevelThickness: 0.0005,
      bevelSize: 0.0005,
      bevelSegments: 2,
    });
    const ihs = new THREE.Mesh(ihsGeo, pal.nickelIhs);
    ihs.position.z = 0.0015;
    group.add(ihs);
    ihsTopZ = 0.0054;
  }

  // Crisp laser-etched model print on the IHS, facing outward (+Z)
  const m = /(RYZEN\s*\d+\s*\d{4}X?3?D?F?|CORE\s*(ULTRA\s*)?I?\d[-\s]?\d{4,5}[A-Z]*)/i.exec(
    component.name,
  );
  const title = (m ? m[0] : component.name.replace(component.brand ?? '', ''))
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
  const label = surfacePrint(
    pal,
    new THREE.PlaneGeometry(hw * 1.66, hh * 1.04),
    title.slice(0, 18),
    component.specs.socket ?? variant,
    true,
  );
  label.position.z = ihsTopZ + 0.0005;
  group.add(label);

  tagSlot(group, 'CPU');
  return group;
}

function buildRam(component: ComponentDto, pal: ForgeMaterialPalette, dimmSlots: number): THREE.Group {
  const group = new THREE.Group();
  const sticks = memoryStickCount(component.specs);
  // Populate the actual two positions on Mini-ITX. Leave excess sticks visible for Java conflicts.
  const indices = dimmSlots === 2 && sticks <= 2 ? (sticks === 1 ? [0] : [0, 1]) : memorySlotIndices(sticks);
  const { hasDiffuser: isRgb, heightMm } = memoryModuleProfile(component.name);
  const H = heightMm / 1000;
  const series = component.name
    .replace(component.brand ?? '', '')
    .split(/\s\d|\(/)[0]
    .trim()
    .toUpperCase()
    .slice(0, 16);

  // Sculpted Kingston FURY Beast heatspreader profile using glossy pal.ramSpread (true 6.4 mm stick width)
  const bodyH = H - (isRgb ? 0.007 : 0.004);
  const spreaderGeo = new THREE.BoxGeometry(0.0018, 0.133, bodyH);
  const shoulderGeo = new THREE.BoxGeometry(0.0008, 0.09, bodyH * 0.44);
  const accentGeo = new THREE.BoxGeometry(0.0004, 0.096, 0.0022);
  const topGeo = isRgb
    ? createBeveledBoxGeometry(0.0062, 0.129, 0.0068, 0.0006, 0.0014)
    : new THREE.BoxGeometry(0.0072, 0.133, 0.0042);
  // Wide high-contrast top spine print (readable in both Isometric and Inside views, 1 shared label material)
  const labelGeo = new THREE.PlaneGeometry(0.086, 0.0078);
  const collarGeo = new THREE.BoxGeometry(0.0076, 0.084, 0.0024);

  for (const idx of indices) {
    const stick = new THREE.Group();
    for (const side of [-1, 1]) {
      const spreader = new THREE.Mesh(spreaderGeo, pal.ramSpread);
      spreader.position.set(side * 0.0017, 0, 0.002 + bodyH / 2);
      const shoulder = new THREE.Mesh(shoulderGeo, pal.heatsinkDark);
      shoulder.position.set(side * 0.0028, 0.004, bodyH * 0.66);
      const accent = new THREE.Mesh(accentGeo, pal.heatsinkBrushed);
      accent.position.set(side * 0.0031, 0.004, bodyH * 0.86);
      stick.add(spreader, shoulder, accent);
    }

    if (isRgb) {
      // Sculpted full-length frosted RGB diffuser + dark crown end-caps + dark center bridge for crisp branding
      const diffuser = new THREE.Mesh(topGeo, pal.ramDiffuse);
      diffuser.position.z = H - 0.0032;
      const centerBridge = new THREE.Mesh(collarGeo, pal.caseChassis);
      centerBridge.position.set(0, 0, H - 0.0004);
      stick.add(diffuser, centerBridge);
      for (const ey of [-0.062, 0.062]) {
        const endCap = new THREE.Mesh(new THREE.BoxGeometry(0.0068, 0.007, 0.0066), pal.ramSpread);
        endCap.position.set(0, ey, H - 0.0032);
        stick.add(endCap);
      }
    } else {
      // Low-profile stealth non-RGB crown with brushed end accents (center kept flat & wide for top spine marking)
      const crown = new THREE.Mesh(topGeo, pal.ramSpread);
      crown.position.z = H - 0.0021;
      for (const ey of [-0.054, 0.054]) {
        const endRidge = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.016, 0.0012), pal.heatsinkBrushed);
        endRidge.position.set(0, ey, H + 0.0002);
        stick.add(endRidge);
      }
      stick.add(crown);
    }

    // High-contrast outward-facing (+Z) label on dark crown/bridge: crisp in both Isometric and Inside views
    const label = surfacePrint(pal, labelGeo, series || 'MEMORY', '', false);
    // Plane X -> along the stick (+Y), plane Y -> -X, normal -> +Z (faces straight out toward glass/viewer)
    label.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(-1, 0, 0),
        new THREE.Vector3(0, 0, 1),
      ),
    );
    label.position.set(0, 0, H + (isRgb ? 0.0014 : 0.0009));
    stick.add(label);

    stick.position.set(0.044 + idx * 0.0115, 0.07, 0.002);
    group.add(stick);
  }

  tagSlot(group, 'MEMORY');
  return group;
}

function storageLabel(component: ComponentDto): { title: string; sub: string } {
  const brand = component.brand ?? '';
  const title = component.name.replace(brand, '').replace(/\b\d+\s?(TB|GB)\b/i, '').trim() || component.name;
  const gb = component.specs.capacityGb;
  const sub = gb ? (gb >= 1000 ? `${gb / 1000} TB` : `${gb} GB`) : brand;
  return { title: title.slice(0, 18), sub };
}

function buildStorage(component: ComponentDto, pal: ForgeMaterialPalette): THREE.Group {
  const group = new THREE.Group();
  const { title, sub } = storageLabel(component);
  const drive = storageDriveProfile(component.name, component.specs);

  if (drive.kind === 'SATA_35') {
    // 3.5" SATA HDD: 147 x 101.6 x 26.1 mm die-cast body, brushed stamped top lid, circular spindle hub & SATA L-connectors
    const L = drive.lengthMm / 1000;
    const W = drive.widthMm / 1000;
    const H = drive.thicknessMm / 1000;
    const chassis = new THREE.Mesh(
      createBeveledBoxGeometry(L, W, H, 0.0025, 0.004),
      pal.caseChassis,
    );
    const lid = new THREE.Mesh(
      createBeveledBoxGeometry(L - 0.01, W - 0.01, 0.003, 0.0008, 0.003),
      pal.heatsinkBrushed,
    );
    lid.position.z = H / 2 - 0.0005;
    const spindle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.022, 0.0025, 24),
      pal.caseTrim,
    );
    spindle.rotation.x = Math.PI / 2;
    spindle.position.set(0.014, 0, H / 2 + 0.0014);
    const spindleCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.003, 18),
      pal.caseChrome,
    );
    spindleCap.rotation.x = Math.PI / 2;
    spindleCap.position.set(0.014, 0, H / 2 + 0.0018);
    const labelPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.056, W * 0.72, 0.0015),
      pal.heatsinkDark,
    );
    labelPlate.position.set(-0.036, 0, H / 2 + 0.0012);
    const label = surfacePrint(pal, new THREE.PlaneGeometry(0.052, W * 0.62), title, sub);
    label.position.set(-0.036, 0, H / 2 + 0.0023);
    group.add(chassis, lid, spindle, spindleCap, labelPlate, label);

    // 6 corner/edge mounting screws on the lid + rear SATA 15+7 pin L-connector block
    const screwGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 0.002, 10);
    for (const sx of [-L / 2 + 0.01, 0, L / 2 - 0.01]) {
      for (const sy of [-W / 2 + 0.01, W / 2 - 0.01]) {
        const s = new THREE.Mesh(screwGeo, pal.caseChrome);
        s.rotation.x = Math.PI / 2;
        s.position.set(sx, sy, H / 2 + 0.0012);
        group.add(s);
      }
    }
    const sataPower = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.022, 0.005), pal.heatsinkDark);
    sataPower.position.set(-L / 2 - 0.001, -0.012, -H / 2 + 0.005);
    const sataData = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.012, 0.005), pal.heatsinkDark);
    sataData.position.set(-L / 2 - 0.001, 0.012, -H / 2 + 0.005);
    group.add(sataPower, sataData);

    tagSlot(group, 'STORAGE');
    return group;
  }

  if (drive.kind === 'SATA_25') {
    // 2.5" SATA SSD (e.g. Samsung 870 EVO): matte jet-black 100 x 70 x 7 mm shell + grey accent square + SATA edge connector
    const L = drive.lengthMm / 1000;
    const W = drive.widthMm / 1000;
    const H = drive.thicknessMm / 1000;
    const body = new THREE.Mesh(
      createBeveledBoxGeometry(L, W, H, 0.0015, 0.003),
      pal.pcbMatte,
    );
    const inset = new THREE.Mesh(
      createBeveledBoxGeometry(L - 0.01, W - 0.01, 0.0014, 0.0005, 0.002),
      pal.caseChassis,
    );
    inset.position.z = H / 2 - 0.0002;
    const accentDot = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.009, 0.0012), pal.heatsinkBrushed);
    accentDot.position.set(0.032, -0.019, H / 2 + 0.0009);
    const label = surfacePrint(pal, new THREE.PlaneGeometry(0.074, 0.042), title, sub);
    label.position.set(-0.004, 0.002, H / 2 + 0.0012);
    const sataPower = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.022, 0.0032), pal.copperPipe);
    sataPower.position.set(-L / 2 - 0.0005, -0.006, 0.0004);
    const sataData = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.012, 0.0032), pal.copperPipe);
    sataData.position.set(-L / 2 - 0.0005, 0.016, 0.0004);
    group.add(body, inset, accentDot, label, sataPower, sataData);
    tagSlot(group, 'STORAGE');
    return group;
  }

  // M.2 2280 NVMe: authentic matte black PCB, gold M-key fingers, chrome standoff screw
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.022, 0.0016), pal.pcbMatte);
  group.add(pcb);
  const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.019, 0.0019), pal.copperPipe);
  fingers.position.set(0.038, 0, 0);
  const screw = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0026, 0.0026, 0.0022, 14),
    pal.caseChrome,
  );
  screw.rotation.x = Math.PI / 2;
  screw.position.set(-0.0395, 0, 0.0018);
  group.add(fingers, screw);

  if (drive.kind === 'NVME_HEATSINK') {
    // Sculpted extruded M.2 heatsink (e.g. Samsung 990 PRO Heatsink) with outward-facing (+Z) print
    const shield = new THREE.Mesh(
      createBeveledBoxGeometry(0.073, 0.024, 0.0082, 0.0015, 0.0022),
      pal.heatsinkDark,
    );
    shield.position.z = 0.0052;
    group.add(shield);
    for (const ry of [-0.009, 0.009]) {
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.0024, 0.0022), pal.heatsinkBrushed);
      ridge.position.set(0, ry, 0.0096);
      group.add(ridge);
    }
    const topLabel = surfacePrint(
      pal,
      new THREE.PlaneGeometry(0.056, 0.012),
      title.replace(/\bHEATSINK\b/i, '').trim() || title,
    );
    topLabel.position.set(-0.002, 0, 0.0098);
    group.add(topLabel);
  } else {
    // Bare M.2 NVMe: exposed metallic controller die + DRAM + dual NAND packages + crisp label over NAND half
    const controller = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.0014), pal.heatsinkBrushed);
    controller.position.set(0.025, 0, 0.0014);
    const dram = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.011, 0.0012), pal.heatsinkDark);
    dram.position.set(0.011, 0, 0.0013);
    group.add(controller, dram);
    for (const x of [-0.007, -0.025]) {
      const nand = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.016, 0.0013), pal.heatsinkDark);
      nand.position.set(x, 0, 0.0014);
      group.add(nand);
    }
    const label = surfacePrint(pal, new THREE.PlaneGeometry(0.044, 0.016), title);
    label.position.set(-0.014, 0, 0.0024);
    group.add(label);
  }

  tagSlot(group, 'STORAGE');
  return group;
}

function buildGpu(
  component: ComponentDto,
  pal: ForgeMaterialPalette,
  spinningFans: THREE.Object3D[],
): { group: THREE.Group; powerSocket: THREE.Vector3 } {
  const group = new THREE.Group();
  const lengthMm = component.specs.lengthMm ?? 300;
  const slots = component.specs.slotsWidth ?? 2.5;
  const fanCount = gpuFanCount(component.name, component.specs);

  const L = lengthMm / 1000;
  const T = slots * 0.0195;
  const D = lengthMm >= 330 ? 0.14 : 0.124;
  const centerX = -0.105 + L / 2;

  // Real GPU geometry: PCIe x16 edge connector sits at y = 0, backplate is +6 mm above it,
  // and the 2-3 slot heatsink + shroud + fans hang downward (-Y) below the PCB/backplate.
  const ventLength = Math.min(L * 0.24, 0.074);
  const solidLength = L - ventLength;
  const backplateY = 0.006;
  const bodyY = backplateY - T / 2;
  const platePart = (width: number, depth: number, x: number, z: number) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(width, 0.0055, depth), pal.gpuBackplate);
    part.position.set(x, backplateY, z);
    group.add(part);
  };
  const ventX = centerX + solidLength / 2;
  const railDepth = D * 0.19;
  platePart(solidLength, D, centerX - ventLength / 2, D / 2);
  platePart(ventLength, railDepth, ventX, railDepth / 2);
  platePart(ventLength, railDepth, ventX, D - railDepth / 2);
  platePart(0.007, D - 2 * railDepth, ventX + ventLength / 2 - 0.0035, D / 2);
  const ventFinGeo = new THREE.BoxGeometry(0.0016, 0.005, D - 2 * railDepth);
  const ventFinCount = Math.floor((ventLength - 0.012) / 0.0045);
  for (let i = 0; i < ventFinCount; i += 1) {
    const fin = new THREE.Mesh(ventFinGeo, pal.heatsinkDark);
    fin.position.set(ventX + (i - (ventFinCount - 1) / 2) * 0.0045, backplateY - 0.0035, D / 2);
    group.add(fin);
  }

  // Sculpted CNC-beveled shroud housing
  const shroud = new THREE.Mesh(
    createBeveledBoxGeometry(L - 0.006, T - 0.008, D - 0.006, 0.003, 0.005),
    pal.gpuShroud,
  );
  shroud.position.set(centerX, bodyY, D / 2);
  group.add(shroud);

  // Exposed precision aluminum heatsink fin stack via single InstancedMesh (1 draw call)
  const finCount = Math.floor(L * 88);
  const finGeo = new THREE.BoxGeometry(0.0022, T * 0.52, 0.014);
  const finsInst = new THREE.InstancedMesh(finGeo, pal.gpuFinStack, finCount);
  const finDummy = new THREE.Object3D();
  for (let i = 0; i < finCount; i += 1) {
    const fx = -0.095 + (i / finCount) * (L - 0.02);
    finDummy.position.set(fx, bodyY - 0.002, D - 0.005);
    finDummy.updateMatrix();
    finsInst.setMatrixAt(i, finDummy.matrix);
  }
  finsInst.instanceMatrix.needsUpdate = true;
  group.add(finsInst);

  // Position power header first so the model plate is guaranteed clear of pwrCavity even on 197 mm cards
  const powerSocket = new THREE.Vector3(
    Math.min(centerX + L / 2 - 0.032, centerX + Math.max(L * 0.16, 0.044)),
    bodyY + 0.004,
    D + 0.008,
  );

  // Visible top edge (faces the glass): two-tone VENTUS beveled trim framing the GPU model plate
  const chip = /(RTX|RX|ARC)\s*[A-Z]?\s*\d{3,4}\s*(TI|SUPER|XTX|XT)?/i.exec(component.name);
  const modelText = chip ? chip[0].toUpperCase().replace(/\s+/g, ' ').trim() : component.name.slice(0, 18);
  const plateLeft = centerX - L / 2 + 0.016;
  const maxPlateRight = powerSocket.x - 0.024;
  const plateLen = Math.min(0.185, Math.max(0.068, maxPlateRight - plateLeft));
  const plateX = plateLeft + plateLen / 2;
  const plate = new THREE.Mesh(
    createBeveledBoxGeometry(plateLen, T * 0.58, 0.0045, 0.0014, 0.0028),
    pal.caseChassis,
  );
  plate.position.set(plateX, bodyY + 0.002, D + 0.0014);
  const plateTrimTop = new THREE.Mesh(
    new THREE.BoxGeometry(plateLen - 0.012, 0.0024, 0.002),
    pal.heatsinkBrushed,
  );
  plateTrimTop.position.set(plateX, bodyY + T * 0.31, D + 0.003);
  const label = surfacePrint(pal, new THREE.PlaneGeometry(plateLen * 0.84, T * 0.44), modelText);
  plate.geometry.computeBoundingBox();
  label.position.copy(plate.position);
  label.position.z += (plate.geometry.boundingBox?.max.z ?? 0) + 0.001;
  group.add(plate, plateTrimTop, label);

  // Sculpted distal shroud cheek & recessed brushed heatpipe rails inside the fin vent window
  const distalTrim = new THREE.Mesh(
    createBeveledBoxGeometry(Math.min(L * 0.18, 0.056), T * 0.46, 0.0032, 0.001, 0.002),
    pal.caseTrim,
  );
  distalTrim.position.set(centerX + L * 0.36, bodyY + 0.002, D + 0.0008);
  group.add(distalTrim);

  const pipeWindowX = Math.min(
    plateX + plateLen / 2 + 0.024,
    centerX + L * 0.24,
  );
  for (let k = 0; k < 3; k += 1) {
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0022, 0.0022, Math.min(L * 0.15, 0.04), 10),
      k === 1 ? pal.copperPipe : pal.heatsinkBrushed,
    );
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(pipeWindowX, bodyY - 0.008 + k * 0.008, D - 0.0018);
    group.add(pipe);
  }

  // Underside axial fans
  const fanSpan = L - 0.044;
  const fanR = Math.min(D * 0.37, fanSpan / (fanCount * 2.15));
  for (let i = 0; i < fanCount; i += 1) {
    const tNorm = fanCount === 1 ? 0.5 : i / (fanCount - 1);
    const fx = -0.105 + 0.042 + tNorm * (L - 0.084);
    const fan = createFanAssembly(fanR, 0.01, pal, spinningFans, false);
    fan.rotation.x = Math.PI / 2;
    fan.position.set(fx, bodyY - T / 2 + 0.002, D / 2);
    group.add(fan);
  }

  // Precision chrome rear PCIe I/O bracket (flush with backplate, L-tab & DP/HDMI recesses) + gold PCIe x16 finger
  const bracket = new THREE.Mesh(
    createBeveledBoxGeometry(0.0035, T + 0.008, D * 0.84, 0.0006, 0.0012),
    pal.caseChrome,
  );
  bracket.position.set(-0.107, bodyY - 0.002, D * 0.46);
  const bracketTab = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.003, 0.026), pal.caseChrome);
  bracketTab.position.set(-0.111, backplateY + 0.001, D * 0.84);
  for (let p = 0; p < 4; p += 1) {
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.0018, 0.0055, 0.015), pal.heatsinkDark);
    port.position.set(-0.1088, bodyY + 0.002, 0.02 + p * 0.022);
    group.add(port);
  }
  const edgeConnector = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.004, 0.008), pal.copperPipe);
  edgeConnector.position.set(-0.044, 0.001, 0.002);
  group.add(bracket, bracketTab, edgeConnector);

  const pwrCavity = new THREE.Mesh(
    createBeveledBoxGeometry(0.032, 0.017, 0.006, 0.001, 0.002),
    pal.heatsinkDark,
  );
  pwrCavity.position.set(powerSocket.x, powerSocket.y, D + 0.0006);
  const pwrHeader = new THREE.Mesh(
    createBeveledBoxGeometry(0.027, 0.013, 0.011, 0.001, 0.002),
    pal.caseChassis,
  );
  pwrHeader.position.copy(powerSocket);
  pwrHeader.position.z -= 0.004;
  group.add(pwrCavity, pwrHeader);

  tagSlot(group, 'GPU');
  return { group, powerSocket };
}

function buildGpuPowerCable(
  socket: THREE.Vector3,
  dims: ReturnType<typeof caseDims>,
  pal: ForgeMaterialPalette,
  openFrontShroud = false,
  frontRadCutout = false,
  powerSpec: ReturnType<typeof gpuPowerSpec> = { connector: '12V_2X6', count: 1 },
): THREE.Group | null {
  const shroud = caseShroud(dims, openFrontShroud, frontRadCutout);
  const clearanceZ = dims.W / 2 - 0.013;
  if (socket.z + 0.012 >= clearanceZ || socket.y - shroud.top < 0.045) return null;
  const bendZ = Math.min(socket.z + 0.022, clearanceZ);
  const isShortCard = socket.x < shroud.passX - 0.07;
  const clearChipsetX = Math.min(shroud.passX - 0.012, socket.x + 0.076);
  const midX = isShortCard ? clearChipsetX : THREE.MathUtils.lerp(socket.x, shroud.passX, 0.48);
  const points = isShortCard
    ? [
        socket,
        new THREE.Vector3(socket.x + 0.008, socket.y - 0.016, bendZ),
        new THREE.Vector3(clearChipsetX, socket.y - 0.026, bendZ),
        new THREE.Vector3(shroud.passX, shroud.top + 0.056, shroud.passZ + 0.014),
        new THREE.Vector3(shroud.passX, shroud.top + 0.019, shroud.passZ),
        new THREE.Vector3(shroud.passX, shroud.top - 0.023, shroud.passZ),
      ]
    : [
        socket,
        new THREE.Vector3(socket.x, socket.y - 0.012, bendZ),
        new THREE.Vector3(socket.x + 0.013, socket.y - 0.049, bendZ),
        new THREE.Vector3(midX, shroud.top + 0.048, shroud.passZ + 0.017),
        new THREE.Vector3(shroud.passX, shroud.top + 0.019, shroud.passZ),
        new THREE.Vector3(shroud.passX, shroud.top - 0.023, shroud.passZ),
      ];

  const is12v2x6 = powerSpec.connector === '12V_2X6';
  const plugCount = is12v2x6 ? 1 : Math.min(3, Math.max(1, powerSpec.count));
  const strandCount = is12v2x6 ? 6 : Math.min(8, plugCount * 4);
  const strandSpread = is12v2x6 ? 0.0034 : 0.0031;

  const group = cableBundle(points, strandCount, new THREE.Vector3(strandSpread, 0, 0), 0.0016, pal, 28);
  group.name = 'gpu-power-cable';

  if (is12v2x6) {
    // Compact single 12V-2x6 (16-pin) plug with sense-pin lip
    const plug = new THREE.Mesh(
      createBeveledBoxGeometry(0.022, 0.0115, 0.015, 0.001, 0.002),
      pal.caseChassis,
    );
    plug.position.copy(socket);
    plug.position.z += 0.005;
    const senseLip = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0024, 0.008), pal.caseTrim);
    senseLip.position.set(socket.x, socket.y + 0.0066, socket.z + 0.005);
    group.add(plug, senseLip);
  } else {
    // 1–3 × classic 8-pin PCIe plugs with retention clips
    const pitch = 0.0165;
    for (let p = 0; p < plugCount; p += 1) {
      const px = socket.x + (p - (plugCount - 1) / 2) * pitch;
      const plug = new THREE.Mesh(
        createBeveledBoxGeometry(0.015, 0.013, 0.015, 0.001, 0.0018),
        pal.caseChassis,
      );
      plug.position.set(px, socket.y, socket.z + 0.005);
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.003, 0.009), pal.caseTrim);
      latch.position.set(px, socket.y + 0.0072, socket.z + 0.004);
      group.add(plug, latch);
    }
  }

  // Dual precision cable combs along the visible GPU power sweep
  const combW = strandCount * strandSpread + 0.004;
  const comb1 = createCableComb(combW, 0.0042, 0.006, pal);
  comb1.position.copy(points[2]);
  const comb2 = createCableComb(combW, 0.0042, 0.006, pal);
  comb2.position.copy(points[3]);
  group.add(comb1, comb2);

  tagSlot(group, 'GPU');
  return group;
}

function buildCooler(
  component: ComponentDto,
  pal: ForgeMaterialPalette,
  spinningFans: THREE.Object3D[],
  mount: {
    topY: number;
    rearX: number;
    frontX: number;
    bottomY: number;
    shroudTopY: number;
    glassZ: number;
    topMaxMm: number;
    frontMaxMm?: number;
    frontShroudCutout?: boolean;
    caseMaxMm?: number;
    gpuMaxX?: number;
  },
): THREE.Group {
  const group = new THREE.Group();
  const geom = coolerGeometry(component.specs);
  const visual = coolerVisualProfile(component.name);
  const isAio = geom.kind === 'AIO';

  if (isAio) {
    // Sculpted CNC aluminum AIO pump housing + mounting bracket ears + illuminated precision face
    const pumpGroup = new THREE.Group();
    pumpGroup.name = 'aio-pump';
    const mountPlate = new THREE.Mesh(
      createBeveledBoxGeometry(0.072, 0.058, 0.004, 0.001, 0.0025),
      pal.caseChrome,
    );
    mountPlate.position.set(0, 0, 0.003);
    pumpGroup.add(mountPlate);
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const thumb = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0036, 0.0036, 0.009, 14),
        pal.caseChrome,
      );
      thumb.rotation.x = Math.PI / 2;
      thumb.position.set(sx * 0.029, sy * 0.022, 0.0075);
      pumpGroup.add(thumb);
    }

    const pumpBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.04, 0.042, 36),
      pal.heatsinkDark,
    );
    pumpBase.rotation.x = Math.PI / 2;
    pumpBase.position.set(0, 0, 0.025);
    pumpGroup.add(pumpBase);

    const pumpCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.039, 0.041, 0.009, 36),
      pal.heatsinkDark,
    );
    pumpCollar.rotation.x = Math.PI / 2;
    pumpCollar.position.set(0, 0, 0.012);
    pumpGroup.add(pumpCollar);

    const pumpBezel = new THREE.Mesh(
      new THREE.TorusGeometry(0.035, 0.003, 14, 42),
      pal.caseChrome,
    );
    pumpBezel.position.set(0, 0, 0.047);
    pumpGroup.add(pumpBezel);

    const displayFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.033, 36),
      pal.pumpDisplay,
    );
    displayFace.position.set(0, 0, 0.048);
    pumpGroup.add(displayFace);

    const pumpRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.031, 0.0018, 12, 42),
      pal.accentEmissive,
    );
    pumpRing.position.set(0, 0, 0.049);
    pumpGroup.add(pumpRing);
    group.add(pumpGroup);

    // Keep the radiator body and the standard fan span at scale. Mount top when supported, else front.
    const radLen = radiatorBodyMm(component.id, geom.radiatorMm) / 1000;
    const fanPitch = geom.fanMm / 1000;
    const radThickness = 0.024;
    const fanDepth = 0.012;
    const radWidth = fanPitch === 0.14 ? 0.138 : fanPitch;
    const allowed = mount.caseMaxMm === undefined || geom.radiatorMm <= mount.caseMaxMm;
    const topMount =
      allowed &&
      geom.radiatorMm <= mount.topMaxMm &&
      radLen <= mount.frontX - mount.rearX - 0.022;
    const frontClearOfGpu =
      mount.gpuMaxX === undefined || mount.frontX - radThickness - fanDepth >= mount.gpuMaxX + 0.003;
    const fitsFront =
      allowed &&
      (mount.frontMaxMm === undefined || geom.radiatorMm <= mount.frontMaxMm) &&
      radLen <= mount.topY - mount.bottomY &&
      frontClearOfGpu;
    const isIncompatible = !topMount && !fitsFront;
    const renderLen = isIncompatible
      ? Math.min(radLen, Math.max(0.22, mount.topY - mount.bottomY - 0.016))
      : radLen;
    const radiatorPack = new THREE.Group();
    radiatorPack.name = 'aio-radiator';
    radiatorPack.rotation.z = topMount ? 0 : -Math.PI / 2;
    const radZ = mount.glassZ - radWidth / 2 - 0.005;
    const topX = Math.min(mount.frontX - renderLen / 2 - 0.012, mount.rearX + 0.036 + renderLen / 2);
    const frontSpaceAboveShroud = mount.topY - mount.shroudTopY - 0.012;
    const frontCenterY = fitsFront
      ? !mount.frontShroudCutout && renderLen <= frontSpaceAboveShroud
        ? mount.topY - 0.01 - renderLen / 2
        : Math.max(mount.bottomY + renderLen / 2 + 0.004, mount.topY - 0.01 - renderLen / 2)
      : (mount.topY + mount.bottomY) / 2;
    // Incompatible radiators stay inside the case as a semi-transparent ghost with a red contour (#123 P2).
    radiatorPack.position.set(
      topMount ? topX : mount.frontX - radThickness / 2,
      topMount ? mount.topY - radThickness / 2 : frontCenterY,
      radZ,
    );
    if (isIncompatible) {
      radiatorPack.userData.isConflictGhost = true;
      const ghostMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.24,
        roughness: 0.45,
        depthWrite: false,
      });
      ghostMat.userData.localDisposable = true;
      const ghostGeo = new THREE.BoxGeometry(renderLen, radThickness, radWidth);
      const ghostBody = new THREE.Mesh(ghostGeo, ghostMat);
      ghostBody.castShadow = false;
      ghostBody.receiveShadow = false;
      ghostBody.userData.isConflictGhost = true;
      const contourMat = new THREE.LineBasicMaterial({ color: 0xef4444 });
      contourMat.userData.localDisposable = true;
      const contour = new THREE.LineSegments(new THREE.EdgesGeometry(ghostGeo), contourMat);
      contour.userData.conflictContour = true;
      contour.userData.isConflictGhost = true;
      radiatorPack.add(ghostBody, contour);
    } else {
      // End tanks bound a recessed fin core. Upper and lower rails expose the fin edges from the side.
      const tankLength = 0.016;
      const coreLength = renderLen - 2 * tankLength;
      const tankGeo = createBeveledBoxGeometry(tankLength, radThickness, radWidth, 0.001, 0.003);
      const railGeo = new THREE.BoxGeometry(coreLength, 0.004, 0.004);
      for (const sign of [-1, 1]) {
        const tank = new THREE.Mesh(tankGeo, pal.heatsinkDark);
        tank.position.x = sign * (renderLen - tankLength) / 2;
        radiatorPack.add(tank);
        for (const side of [-1, 1]) {
          const rail = new THREE.Mesh(railGeo, pal.heatsinkDark);
          rail.position.set(0, sign * (radThickness / 2 - 0.002), side * (radWidth / 2 - 0.002));
          radiatorPack.add(rail);
        }
      }
      const finCount = Math.floor(coreLength / 0.004);
      const finGeo = new THREE.BoxGeometry(0.0014, radThickness - 0.004, radWidth - 0.007);
      const finCore = new THREE.Mesh(new THREE.BoxGeometry(coreLength, radThickness - 0.006, radWidth - 0.018), pal.heatsinkDark);
      radiatorPack.add(finCore);
      for (let i = 0; i < finCount; i += 1) {
        const fin = new THREE.Mesh(finGeo, pal.heatsinkDark);
        fin.position.x = (i - (finCount - 1) / 2) * coreLength / finCount;
        radiatorPack.add(fin);
      }
      const badgeWidth = Math.min(renderLen * 0.52, 0.15);
      const badgePlate = new THREE.Mesh(new THREE.BoxGeometry(badgeWidth, 0.016, 0.004), pal.heatsinkDark);
      badgePlate.position.z = radWidth / 2 - 0.002;
      radiatorPack.add(badgePlate);
    }
    const badge = surfacePrint(pal, new THREE.PlaneGeometry(Math.min(renderLen * 0.52, 0.15), 0.02), `${geom.radiatorMm} mm`);
    badge.position.z = radWidth / 2 + 0.0007;
    if (isIncompatible) badge.userData.isConflictGhost = true;
    radiatorPack.add(badge);

    const effFanPitch = isIncompatible ? Math.min(fanPitch, (renderLen - 0.024) / geom.fanCount) : fanPitch;
    const fanStart = -((geom.fanCount - 1) * effFanPitch) / 2;
    for (let i = 0; i < geom.fanCount; i += 1) {
      const fan = createFanAssembly(effFanPitch * 0.4, fanDepth, pal, spinningFans, visual.hasRgb);
      fan.rotation.x = Math.PI / 2;
      fan.position.set(fanStart + i * effFanPitch, -radThickness / 2 - fanDepth / 2, 0);
      if (isIncompatible) {
        fan.traverse((c) => {
          c.userData.isConflictGhost = true;
        });
      }
      radiatorPack.add(fan);
    }
    group.add(radiatorPack);
    group.userData.frontRadiator = !topMount && fitsFront;

    // Route hoses strictly forward in +Z (clear of motherboard & RAM) and above GPU into the end tank.
    const hosesGroup = new THREE.Group();
    hosesGroup.name = 'aio-hoses';
    const packPoint = (x: number, y: number, z: number) =>
      new THREE.Vector3(x, y, z).applyQuaternion(radiatorPack.quaternion).add(radiatorPack.position);
    const outer = topMount ? renderLen / 2 + 0.012 : -renderLen / 2 + 0.008;
    const terminal = topMount ? renderLen / 2 - 0.002 : -renderLen / 2 + 0.005;
    const underside = -radThickness / 2;
    for (const offset of [-0.011, 0.011]) {
      const fitting = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0068, 0.0068, 0.012, 16),
        pal.caseChrome,
      );
      fitting.rotation.z = Math.PI / 2;
      fitting.position.set(0.034, offset, 0.042);
      pumpGroup.add(fitting);

      // Compression collar where each braided hose terminates at the radiator end tank
      const radCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0068, 0.0068, 0.009, 14),
        pal.heatsinkDark,
      );
      radCollar.position.set(terminal, underside + 0.007, offset);
      radCollar.rotation.z = Math.PI / 2;
      radiatorPack.add(radCollar);

      const curve = new THREE.CurvePath<THREE.Vector3>();
      const hoseZ = Math.max(0.072, radiatorPack.position.z + offset);
      const approach = packPoint(outer, underside - (topMount ? 0.036 : 0.042), offset);
      curve.add(new THREE.CubicBezierCurve3(
        new THREE.Vector3(0.036, offset, 0.042),
        new THREE.Vector3(topMount ? 0.078 : 0.088, offset + 0.022, hoseZ),
        packPoint(outer, underside - (topMount ? 0.064 : 0.078), offset),
        approach,
      ));
      curve.add(new THREE.CubicBezierCurve3(
        approach,
        packPoint(outer, underside - 0.014, offset),
        packPoint(outer, underside + 0.007, offset),
        packPoint(terminal, underside + 0.007, offset),
      ));
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 36, 0.0054, 12, false),
        pal.braidedCable,
      );
      hosesGroup.add(tube);
    }
    group.add(hosesGroup);
  } else {
    // Tower cooler with spec-driven height and clear visual differentiation (Silver / Black / A-RGB Black).
    const depthZ = geom.heightMm / 1000;
    const freezer36 = /\bARCTIC\s+Freezer 36\b/i.test(component.name);
    const isSilver = visual.finish === 'silver';
    const pipeMat = visual.copperHeatpipes ? pal.copperPipe : pal.heatsinkDark;
    const capMat = isSilver ? pal.heatsinkBrushed : pal.caseChassis;
    const endCapMat = visual.copperHeatpipes ? pal.copperPipe : pal.caseTrim;

    const coldplate = new THREE.Mesh(
      createBeveledBoxGeometry(0.044, 0.044, 0.018, 0.002, 0.003),
      pal.heatsinkBrushed,
    );
    coldplate.position.z = 0.01;
    const crossbar = new THREE.Mesh(
      createBeveledBoxGeometry(0.072, 0.014, 0.004, 0.001, 0.0015),
      pal.caseChrome,
    );
    crossbar.position.z = 0.011;
    group.add(coldplate, crossbar);
    for (const sx of [-0.03, 0.03]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0032, 0.0032, 0.009, 12),
        pal.caseChrome,
      );
      post.rotation.x = Math.PI / 2;
      post.position.set(sx, 0, 0.013);
      group.add(post);
    }

    const endCapGeo = new THREE.SphereGeometry(0.0036, 12, 12);
    const pipeCount = freezer36 ? 4 : 6;
    const capX = freezer36 ? 0.024 : 0.045;
    for (let i = 0; i < pipeCount; i += 1) {
      const yOff = (i - (pipeCount - 1) / 2) * 0.012;
      const pipeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-capX, yOff, depthZ - 0.008),
        new THREE.Vector3(-capX * 0.84, yOff, 0.035),
        new THREE.Vector3(0, yOff * 0.55, 0.014),
        new THREE.Vector3(capX * 0.84, yOff, 0.035),
        new THREE.Vector3(capX, yOff, depthZ - 0.008),
      ]);
      const pipe = new THREE.Mesh(
        new THREE.TubeGeometry(pipeCurve, 28, 0.0031, 10, false),
        pipeMat,
      );
      const capL = new THREE.Mesh(endCapGeo, endCapMat);
      capL.position.set(-capX, yOff, depthZ - 0.004);
      const capR = new THREE.Mesh(endCapGeo, endCapMat);
      capR.position.set(capX, yOff, depthZ - 0.004);
      group.add(pipe, capL, capR);
    }

    // Real fin stacks: thin aluminium plates every 2.2 mm along the tower height (one InstancedMesh per cooler)
    const dualTower = !freezer36 && geom.fanCount >= 2;
    const towerXs = dualTower ? [-0.038, 0.038] : [0];
    const finPitch = 0.0022;
    const finZ0 = 0.03;
    const finsPerTower = Math.max(4, Math.floor((depthZ - 0.012 - finZ0) / finPitch));
    const fins = new THREE.InstancedMesh(
      new THREE.BoxGeometry(dualTower ? 0.046 : 0.061, 0.126, 0.0005),
      isSilver ? pal.heatsinkBrushed : pal.heatsinkDark,
      finsPerTower * towerXs.length,
    );
    const finDummy = new THREE.Object3D();
    let fi = 0;
    for (const tx of towerXs) {
      for (let k = 0; k < finsPerTower; k += 1) {
        finDummy.position.set(tx, 0, finZ0 + k * finPitch);
        finDummy.updateMatrix();
        fins.setMatrixAt(fi, finDummy.matrix);
        fi += 1;
      }
    }
    fins.instanceMatrix.needsUpdate = true;
    group.add(fins);

    const towerW = dualTower ? 0.046 : 0.061;
    const capGeo = createBeveledBoxGeometry(towerW, 0.126, 0.007, 0.0015, 0.003);
    for (const tx of towerXs) {
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(tx, 0, depthZ - 0.008);
      group.add(cap);
      if (isSilver) {
        // Silver aluminum Freezer 36: bright brushed top face with contrasting dark side trim strips
        for (const sy of [-0.056, 0.056]) {
          const trim = new THREE.Mesh(new THREE.BoxGeometry(towerW - 0.008, 0.005, 0.002), pal.caseTrim);
          trim.position.set(tx, sy, depthZ - 0.0035);
          group.add(trim);
        }
      } else {
        // Stealth Black / A-RGB Black: recessed dark-grey center inlay; A-RGB adds glowing edge bars
        const inlay = new THREE.Mesh(new THREE.BoxGeometry(towerW * 0.56, 0.096, 0.0016), pal.caseTrim);
        inlay.position.set(tx, 0, depthZ - 0.0038);
        group.add(inlay);
        if (visual.hasRgb) {
          for (const sy of [-0.056, 0.056]) {
            const rgbBar = new THREE.Mesh(
              new THREE.BoxGeometry(towerW - 0.008, 0.0036, 0.0022),
              pal.accentEmissive,
            );
            rgbBar.position.set(tx, sy, depthZ - 0.0032);
            group.add(rgbBar);
          }
        }
      }
    }

    const midFan = createFanAssembly(0.054, 0.022, pal, spinningFans, visual.hasRgb);
    midFan.rotation.y = Math.PI / 2;
    midFan.position.set(freezer36 ? -0.041 : 0, 0, depthZ - 0.062);
    group.add(midFan);
    if (freezer36 || dualTower) {
      const frontFan = createFanAssembly(0.054, 0.022, pal, spinningFans, visual.hasRgb);
      frontFan.rotation.y = Math.PI / 2;
      frontFan.position.set(freezer36 ? 0.041 : 0.072, 0, depthZ - 0.062);
      group.add(frontFan);
    }
  }

  tagSlot(group, 'COOLER');
  return group;
}

/** Raster and model surface use the same proportions, so letters keep their own shape. */
function surfacePrint(
  pal: ForgeMaterialPalette,
  geometry: THREE.PlaneGeometry,
  title: string,
  detail = '',
  darkInk = false,
): THREE.Mesh {
  const { width, height } = geometry.parameters;
  const aspect = width / height;
  const rasterWidth = Math.min(1024, Math.ceil(192 * aspect));
  const rasterHeight = Math.round(rasterWidth / aspect);
  const key = JSON.stringify([title, detail, darkInk, rasterWidth, rasterHeight]);
  let material = pal.labels.get(key);
  if (!material) {
    const canvas = document.createElement('canvas');
    canvas.width = rasterWidth;
    canvas.height = rasterHeight;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const print = (text: string, weight: number, size: number, center: number, ink: string) => {
        const font = (pixels: number) => `${weight} ${pixels}px Inter, sans-serif`;
        const maxWidth = rasterWidth * 0.92;
        let pixels = Math.floor(rasterHeight * size);
        ctx.font = font(pixels);
        pixels = Math.max(1, Math.floor(pixels * Math.min(1, maxWidth / ctx.measureText(text).width)));
        ctx.font = font(pixels);
        ctx.fillStyle = ink;
        ctx.fillText(text, rasterWidth / 2, rasterHeight * center);
      };
      print(title, 750, detail ? 0.44 : 0.78, detail ? 0.35 : 0.52, darkInk ? '#1d2128' : '#f4efe6');
      if (detail) print(detail, 550, 0.25, 0.72, darkInk ? '#2f3540' : '#c0b8aa');
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.84,
      alphaTest: 0.12,
      alphaToCoverage: true,
      emissiveMap: texture,
      emissive: 0xffffff,
      emissiveIntensity: darkInk ? 0.14 : 0.36,
    });
    pal.labels.set(key, material);
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.surfacePrint = true;
  return mesh;
}

function buildPsu(component: ComponentDto, pal: ForgeMaterialPalette): THREE.Group {
  const group = new THREE.Group();
  const watts = component.specs.wattageW ?? 750;
  const profile = psuProfile(component.name, component.specs);
  const { depth, width: W, height: Hh, has12v2x6, modelBadge } = profile;
  const cx = depth / 2;

  const housing = new THREE.Mesh(createBeveledBoxGeometry(depth, Hh, W, 0.003, 0.004), pal.caseChassis);
  housing.position.x = cx;
  group.add(housing);

  // Signature chamfered trim rails along top and bottom of the visible side face
  for (const sy of [-1, 1]) {
    const sideRail = new THREE.Mesh(
      new THREE.BoxGeometry(depth - 0.014, 0.0045, 0.002),
      pal.caseTrim,
    );
    sideRail.position.set(cx, sy * (Hh / 2 - 0.008), W / 2 + 0.0004);
    group.add(sideRail);
  }

  // Recessed top fan intake grille + central medallion cap (clearly visible in Exploded View)
  const fanGrilleSize = Math.min(depth - 0.026, W - 0.022);
  const fanRecess = new THREE.Mesh(
    new THREE.BoxGeometry(fanGrilleSize, 0.0025, fanGrilleSize),
    pal.heatsinkDark,
  );
  fanRecess.position.set(cx, Hh / 2 + 0.0005, 0);
  const fanGrille = meshPanel(fanGrilleSize - 0.006, fanGrilleSize - 0.006, 0.0018, pal);
  fanGrille.rotation.x = -Math.PI / 2;
  fanGrille.position.set(cx, Hh / 2 + 0.0016, 0);
  const fanHub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.018, 0.0022, 20),
    pal.caseTrim,
  );
  fanHub.position.set(cx, Hh / 2 + 0.0022, 0);
  group.add(fanRecess, fanGrille, fanHub);

  // Side label facing the glass (+Z)
  const showWattSub = !modelBadge.includes(`${watts}`);
  const label = surfacePrint(
    pal,
    new THREE.PlaneGeometry(depth * 0.62, Hh * 0.48),
    modelBadge,
    showWattSub ? `${watts} W` : has12v2x6 ? 'ATX 3.1' : '',
  );
  label.position.set(cx, 0, W / 2 + 0.0009);
  group.add(label);

  // Inner face (+X): full/semi modular connector bay vs non-modular fixed strain-relief grommet bundle
  const modX = cx + depth / 2 + 0.001;
  const modPlate = new THREE.Mesh(new THREE.BoxGeometry(0.0022, Hh * 0.74, W * 0.84), pal.heatsinkDark);
  modPlate.position.set(modX, 0, 0);
  group.add(modPlate);

  if (profile.modular === 'NON_MODULAR') {
    // Non-modular PSU: circular rubber strain-relief exit grommet + fixed sleeved harness stub
    const grommetRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.012, 0.0032, 10, 20),
      pal.braidedCable,
    );
    grommetRing.rotation.y = Math.PI / 2;
    grommetRing.position.set(modX + 0.002, -0.012, -W * 0.24);
    const strainCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.011, 0.014, 14),
      pal.caseTrim,
    );
    strainCollar.rotation.z = Math.PI / 2;
    strainCollar.position.set(modX + 0.008, -0.012, -W * 0.24);
    const fixedBundle = cableBundle(
      [
        new THREE.Vector3(modX + 0.008, -0.012, -W * 0.24),
        new THREE.Vector3(modX + 0.032, -0.014, -W * 0.22),
        new THREE.Vector3(modX + 0.048, -0.02, -W * 0.14),
      ],
      5,
      new THREE.Vector3(0, 0.0032, 0.0024),
      0.0024,
      pal,
      12,
    );
    group.add(grommetRing, strainCollar, fixedBundle);
  } else {
    // Modular / Semi-modular PSU: 24-pin split, 12V-2x6, 8-pin EPS/PCIe, and SATA sockets
    if (profile.modular === 'SEMI') {
      const semiGrommet = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.009, 0.01, 12),
        pal.braidedCable,
      );
      semiGrommet.rotation.z = Math.PI / 2;
      semiGrommet.position.set(modX + 0.005, 0.016, -W * 0.26);
      group.add(semiGrommet);
    } else {
      const atx18 = new THREE.Mesh(new THREE.BoxGeometry(0.0034, 0.01, 0.036), pal.braidedCable);
      atx18.position.set(modX + 0.0012, 0.016, -W * 0.25);
      const atx10 = new THREE.Mesh(new THREE.BoxGeometry(0.0034, 0.01, 0.022), pal.braidedCable);
      atx10.position.set(modX + 0.0012, 0.016, W * 0.01);
      group.add(atx18, atx10);
    }

    if (has12v2x6) {
      const hpFrame = new THREE.Mesh(new THREE.BoxGeometry(0.0036, 0.011, 0.022), pal.caseChrome);
      hpFrame.position.set(modX + 0.0012, 0.016, W * 0.26);
      const hpCore = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.008, 0.018), pal.braidedCable);
      hpCore.position.set(modX + 0.0015, 0.016, W * 0.26);
      group.add(hpFrame, hpCore);
    }

    const pcieSocketGeo = new THREE.BoxGeometry(0.0032, 0.009, 0.016);
    for (let col = 0; col < 4; col += 1) {
      const sock = new THREE.Mesh(pcieSocketGeo, pal.braidedCable);
      sock.position.set(modX + 0.0012, -0.002, -W * 0.3 + col * (W * 0.2));
      group.add(sock);
    }
    const sataSocketGeo = new THREE.BoxGeometry(0.0032, 0.007, 0.014);
    for (let col = 0; col < 4; col += 1) {
      const sock = new THREE.Mesh(sataSocketGeo, pal.caseTrim);
      sock.position.set(modX + 0.0012, -0.019, -W * 0.28 + col * (W * 0.19));
      group.add(sock);
    }
  }

  // Rear honeycomb exhaust grille, recessed IEC C14 AC inlet with 3 prongs, and rocker power switch flush on PSU rear face (-X)
  const rx = cx - depth / 2 - 0.0012;
  const grille = meshPanel(W * 0.78, Hh * 0.56, 0.002, pal);
  grille.rotation.y = Math.PI / 2;
  grille.position.set(rx, 0.01, -0.01);
  const iecBody = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.02, 0.026), pal.heatsinkDark);
  iecBody.position.set(rx - 0.0005, -0.024, 0.044);
  for (const [py, pz] of [[-0.003, -0.005], [-0.003, 0.005], [0.0035, 0]]) {
    const prong = new THREE.Mesh(new THREE.BoxGeometry(0.0038, 0.0022, 0.0016), pal.caseChrome);
    prong.position.set(rx - 0.0012, -0.024 + py, 0.044 + pz);
    group.add(prong);
  }
  const swFrame = new THREE.Mesh(new THREE.BoxGeometry(0.0034, 0.015, 0.011), pal.caseTrim);
  swFrame.position.set(rx - 0.0006, -0.024, 0.021);
  const swRocker = new THREE.Mesh(new THREE.BoxGeometry(0.0044, 0.011, 0.0075), pal.heatsinkDark);
  swRocker.position.set(rx - 0.0012, -0.024, 0.021);
  group.add(grille, iecBody, swFrame, swRocker);

  tagSlot(group, 'PSU');
  return group;
}

export function buildAssembledPC(
  components: Record<ComponentCategory, ComponentDto | null>,
  pal: ForgeMaterialPalette,
): AssembledPCResult {
  const root = new THREE.Group();
  const slotGroups: Partial<Record<ComponentCategory, THREE.Group>> = {};
  const basePositions = new Map<ComponentCategory, THREE.Vector3>();
  const spinningFans: THREE.Object3D[] = [];


  const currentCase = components.CASE;
  const dims = caseDims(currentCase?.model3d, currentCase?.id);
  const caseProfile = caseVisualProfile(currentCase?.name, currentCase?.model3d, currentCase?.id);
  const radSupport = caseRadiatorSupport(currentCase?.id, currentCase?.name);
  const shroud = caseShroud(dims, caseProfile.openFrontShroud, radSupport.frontShroudCutout);
  const trayZ = -dims.W / 2 + 0.042;
  const moboOrigin = new THREE.Vector3(moboOriginX(dims), moboOriginY(dims), trayZ);
  const board = motherboardProfile(components.MOTHERBOARD?.specs.formFactor);
  const isItx = board.dimmSlots === 2;

  const { group: caseGroup, glassPanel } = buildCase(components.CASE, pal, spinningFans);
  slotGroups.CASE = caseGroup;
  basePositions.set('CASE', caseGroup.position.clone());
  root.add(caseGroup);

  if (components.MOTHERBOARD) {
    const mobo = buildMotherboard(components.MOTHERBOARD, pal);
    mobo.position.copy(moboOrigin);
    slotGroups.MOTHERBOARD = mobo;
    basePositions.set('MOTHERBOARD', mobo.position.clone());
    root.add(mobo);
  }

  if (components.CPU) {
    const cpu = buildCpu(components.CPU, pal);
    cpu.position.set(moboOrigin.x - 0.018, moboOrigin.y + 0.068, moboOrigin.z + 0.008);
    slotGroups.CPU = cpu;
    basePositions.set('CPU', cpu.position.clone());
    root.add(cpu);
  }

  if (components.MEMORY) {
    const ram = buildRam(components.MEMORY, pal, board.dimmSlots);
    ram.position.copy(moboOrigin);
    slotGroups.MEMORY = ram;
    basePositions.set('MEMORY', ram.position.clone());
    root.add(ram);
  }

  if (components.STORAGE) {
    const drive = buildStorage(components.STORAGE, pal);
    const driveProfile = storageDriveProfile(components.STORAGE.name, components.STORAGE.specs);
    if (driveProfile.kind === 'SATA_35') {
      // 3.5" HDD rests flat on the solid mid-left PSU shroud deck clear of GPU cable & front cutout
      drive.rotation.x = -Math.PI / 2;
      drive.position.set(-0.035, shroud.top + driveProfile.thicknessMm / 2000 + 0.002, 0.032);
    } else if (driveProfile.kind === 'SATA_25') {
      // 2.5" SATA SSD rests flat on the solid mid-left PSU shroud deck (always supported even in Focus 2)
      drive.rotation.x = -Math.PI / 2;
      drive.position.set(-0.045, shroud.top + driveProfile.thicknessMm / 2000 + 0.002, 0.036);
    } else {
      // M.2 NVMe seated cleanly on the motherboard M.2_1 socket & standoff above the GPU backplate
      drive.position.set(moboOrigin.x - 0.042, moboOrigin.y + (isItx ? 0.022 : 0.009), moboOrigin.z + 0.007);
    }
    slotGroups.STORAGE = drive;
    basePositions.set('STORAGE', drive.position.clone());
    root.add(drive);
  }

  let gpuWorldMaxX: number | undefined;

  if (components.GPU) {
    const { group: gpu, powerSocket } = buildGpu(components.GPU, pal, spinningFans);
    gpu.position.set(moboOrigin.x + (isItx ? 0.011 : 0), moboOrigin.y - (isItx ? 0.018 : 0.024), moboOrigin.z + 0.01);
    const gpuLenM = (components.GPU.specs.lengthMm ?? 300) / 1000;
    gpuWorldMaxX = gpu.position.x - 0.105 + gpuLenM;
    slotGroups.GPU = gpu;
    basePositions.set('GPU', gpu.position.clone());
    root.add(gpu);
    gpu.userData.powerSocket = powerSocket.add(gpu.position);
  }

  if (components.COOLER) {
    const coolerPos = new THREE.Vector3(moboOrigin.x - 0.018, moboOrigin.y + 0.068, moboOrigin.z + 0.015);
    const innerTop = dims.baseY + dims.H - dims.t - 0.002;
    const innerRear = -dims.L / 2 + dims.t + 0.012;
    // Stock intake centres sit 32 mm behind the fascia, plus 11 mm
    // half-depth and bevel. Leave an air gap behind the entire intake bank.
    const innerFront = dims.L / 2 - 0.049;
    const glassWorldZ = dims.W / 2 - 0.012;
    const cooler = buildCooler(components.COOLER, pal, spinningFans, {
      topY: innerTop - coolerPos.y,
      rearX: innerRear - coolerPos.x,
      frontX: innerFront - coolerPos.x,
      bottomY: dims.baseY + dims.t + 0.008 - coolerPos.y,
      shroudTopY: shroud.top - coolerPos.y,
      glassZ: glassWorldZ - coolerPos.z,
      topMaxMm: radSupport.topMaxMm,
      frontMaxMm: radSupport.frontMaxMm,
      frontShroudCutout: radSupport.frontShroudCutout,
      caseMaxMm: currentCase?.specs.maxRadiatorMm,
      gpuMaxX: gpuWorldMaxX !== undefined ? gpuWorldMaxX - coolerPos.x : undefined,
    });
    cooler.position.copy(coolerPos);
    slotGroups.COOLER = cooler;
    basePositions.set('COOLER', cooler.position.clone());
    root.add(cooler);
  }

  if (components.PSU) {
    // Anchor PSU flush with case rear cutout and bottom deck across all chassis lengths & heights
    const psuPos = new THREE.Vector3(-dims.L / 2 + 0.003, dims.baseY + 0.043, -0.01);
    const psu = buildPsu(components.PSU, pal);
    psu.position.copy(psuPos);
    slotGroups.PSU = psu;
    basePositions.set('PSU', psu.position.clone());
    root.add(psu);
  }

  const gpuPowerCable = buildPowerHarness(components, pal, slotGroups, basePositions);
  if (gpuPowerCable) root.add(gpuPowerCable);

  // Static submesh draw-call batching per slot (NFR01): preserves 100% Ultra geometry,
  // per-slot highlighting, exploded-view offsets, removable glassPanel, and spinning fan rotors.
  // Keep AIO sub-assemblies (aio-pump, aio-radiator, aio-hoses) batched independently so
  // radiator and pump bounding boxes stay cleanly decoupled without exceeding the mesh budget.
  const dynamicSkipSet = new Set<THREE.Object3D>(spinningFans);
  dynamicSkipSet.add(glassPanel);
  const frontFans = slotGroups.CASE?.getObjectByName('case-front-fans');
  if (frontFans) dynamicSkipSet.add(frontFans);
  const aioSubGroups: THREE.Group[] = [];
  if (slotGroups.COOLER) {
    for (const child of slotGroups.COOLER.children) {
      if (
        child instanceof THREE.Group &&
        (child.name === 'aio-radiator' || child.name === 'aio-hoses')
      ) {
        dynamicSkipSet.add(child);
        aioSubGroups.push(child);
      }
    }
  }
  for (const [slotKey, grp] of Object.entries(slotGroups) as Array<
    [ComponentCategory, THREE.Group | undefined]
  >) {
    if (grp) {
      batchStaticMeshes(grp, dynamicSkipSet, slotKey);
    }
  }
  for (const sub of aioSubGroups) {
    batchStaticMeshes(sub, dynamicSkipSet, 'COOLER');
  }
  batchStaticMeshes(glassPanel, new Set(), 'CASE');
  if (frontFans instanceof THREE.Group) batchStaticMeshes(frontFans, new Set(spinningFans), 'CASE');
  syncFrontIntakeFans(slotGroups);

  // Measure only once, outside the render loop. Even during a fast swap the
  // animated part must stay below the roof and behind a closed side panel.
  for (const slot of ['COOLER', 'MEMORY', 'GPU', 'MOTHERBOARD', 'CPU', 'STORAGE'] as const) {
    const part = slotGroups[slot];
    if (!part) continue;
    const { max } = new THREE.Box3().setFromObject(part, true);
    part.userData.seatClearance = [
      Math.max(0, dims.baseY + dims.H - dims.t - 0.002 - max.y),
      Math.max(0, dims.W / 2 - 0.009 - max.z),
    ];
  }

  const explodedOffsets: Record<ComponentCategory, THREE.Vector3> = {
    CASE: new THREE.Vector3(0, 0, 0),
    MOTHERBOARD: new THREE.Vector3(0, 0, 0.05),
    CPU: new THREE.Vector3(0, 0.03, 0.16),
    COOLER: new THREE.Vector3(0, 0.08, 0.28),
    MEMORY: new THREE.Vector3(0.06, 0.02, 0.22),
    STORAGE: new THREE.Vector3(0, 0.01, 0.14),
    GPU: new THREE.Vector3(0, -0.05, 0.29),
    PSU: new THREE.Vector3(-0.18, -0.04, 0.06),
  };

  const dispose = () => {
    const geometries = new Set<THREE.BufferGeometry>();
    const localMaterials = new Set<THREE.Material>();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        geometries.add(obj.geometry);
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && m.userData?.localDisposable) localMaterials.add(m);
        }
      }
    });
    geometries.forEach((g) => g.dispose());
    localMaterials.forEach((m) => m.dispose());
  };

  return {
    root,
    slotGroups,
    glassPanel,
    gpuPowerCable,
    spinningFans,
    basePositions,
    explodedOffsets,
    dispose,
  };
}

/** A front-mounted AIO radiator brings its own fans, so the stock front intake fans come out. */
export function syncFrontIntakeFans(slots: AssembledPCResult['slotGroups']): void {
  const frontFans = slots.CASE?.getObjectByName('case-front-fans');
  if (frontFans) frontFans.visible = !slots.COOLER?.userData.frontRadiator;
}

// The harness spans multiple slots. Recompute its routes from the mounted parts
// on swaps rather than reusing the wiring of a previously cached GPU.
export function buildPowerHarness(
  components: Record<ComponentCategory, ComponentDto | null>,
  pal: ForgeMaterialPalette,
  slots: AssembledPCResult['slotGroups'],
  basePositions: AssembledPCResult['basePositions'],
): THREE.Group | null {
  if (!components.PSU) return null;
  const currentCase = components.CASE;
  const dims = caseDims(currentCase?.model3d, currentCase?.id);
  const caseProfile = caseVisualProfile(currentCase?.name, currentCase?.model3d, currentCase?.id);
  const radSupport = caseRadiatorSupport(currentCase?.id, currentCase?.name);
  const shroud = caseShroud(dims, caseProfile.openFrontShroud, radSupport.frontShroudCutout);
  const trayZ = -dims.W / 2 + 0.042;
  const moboOrigin = new THREE.Vector3(moboOriginX(dims), moboOriginY(dims), trayZ);
  const board = motherboardProfile(components.MOTHERBOARD?.specs.formFactor);
  const isItx = board.dimmSlots === 2;

  // Unified inter-component cable harness (hidden automatically in Exploded View — zero floating cables)
  const cableHarness = new THREE.Group();
  cableHarness.name = 'cable-harness';
  let hasHarnessCables = false;
  const powerSocket = slots.GPU?.userData.powerSocket as THREE.Vector3 | undefined;
  if (components.GPU && powerSocket) {
    const gpuCable = buildGpuPowerCable(
      powerSocket,
      dims,
      pal,
      caseProfile.openFrontShroud,
      radSupport.frontShroudCutout,
      gpuPowerSpec(components.GPU.name, components.GPU.specs),
    );
    if (gpuCable) {
      cableHarness.add(gpuCable);
      hasHarnessCables = true;
    }
  }
  if (components.MOTHERBOARD) {
    const mbStyle = motherboardVisualStyle(
      components.MOTHERBOARD.name,
      components.MOTHERBOARD.specs,
      components.MOTHERBOARD.brand,
    );
    const zt = moboOrigin.z;
    const atxY = moboOrigin.y + 0.045;
    const atxX = moboOrigin.x + board.width / 2 - 0.01;
    const grommet24X = isItx ? atxX + 0.026 : moboOrigin.x + 0.152;

    // 1. 24-pin ATX: out of the right-side tray grommet, around cable bar with 2 combs, into 24-pin header
    const atxPoints = [
      new THREE.Vector3(grommet24X, atxY - 0.022, zt - 0.01),
      new THREE.Vector3(grommet24X - 0.004, atxY - 0.002, zt + 0.014),
      new THREE.Vector3(THREE.MathUtils.lerp(grommet24X, atxX, 0.45), atxY + 0.003, zt + 0.03),
      new THREE.Vector3(atxX + 0.01, atxY, zt + 0.022),
      new THREE.Vector3(atxX, atxY, zt + 0.012),
    ];
    const atx = cableBundle(atxPoints, 8, new THREE.Vector3(0, 0.0034, 0), 0.00155, pal, 20);
    atx.name = 'atx-24-pin';
    cableHarness.add(atx);
    const atxComb1 = createCableComb(0.005, 0.031, 0.006, pal);
    atxComb1.position.copy(atxPoints[2]);
    const atxComb2 = createCableComb(0.005, 0.031, 0.006, pal);
    atxComb2.position.copy(atxPoints[3]);
    const atxPlug = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.032, 0.012), pal.caseChassis);
    atxPlug.position.set(atxX, atxY, zt + 0.012);
    cableHarness.add(atxComb1, atxComb2, atxPlug);

    // 2. EPS 8-pin CPU power (1 or 2 connectors by board): from upper-left tray grommet beneath inner roof
    const epsY = moboOrigin.y + 0.147;
    const epsBaseX = moboOrigin.x - (isItx ? 0.058 : 0.086);
    const epsRoofLimit = dims.baseY + dims.H - dims.t - 0.008;
    const epsHighY = Math.min(epsY + 0.022, epsRoofLimit);
    const epsMidY = Math.min(epsY + 0.016, epsRoofLimit - 0.003);
    for (let e = 0; e < mbStyle.eps8PinCount; e += 1) {
      const epsX = epsBaseX + e * 0.018;
      const epsGrommetX = isItx ? moboOrigin.x - 0.074 : moboOrigin.x - 0.106 + e * 0.016;
      const epsPoints = [
        new THREE.Vector3(epsGrommetX, epsHighY, zt - 0.008),
        new THREE.Vector3(epsGrommetX + 0.004, epsMidY, zt + 0.015),
        new THREE.Vector3(epsX - 0.004, Math.min(epsY + 0.01, epsRoofLimit - 0.005), zt + 0.021),
        new THREE.Vector3(epsX, epsY, zt + 0.012),
      ];
      const eps = cableBundle(epsPoints, 4, new THREE.Vector3(0.003, 0, 0), 0.00145, pal, 16);
      eps.name = 'eps-8-pin';
      cableHarness.add(eps);
      const epsComb = createCableComb(0.014, 0.004, 0.0055, pal);
      epsComb.position.copy(epsPoints[2]);
      const epsPlug = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.008, 0.01), pal.caseChassis);
      epsPlug.position.set(epsX, epsY, zt + 0.012);
      cableHarness.add(epsComb, epsPlug);
    }

    // 3. SATA power + data leads when a 2.5" or 3.5" SATA drive is installed
    if (components.STORAGE) {
      const driveProfile = storageDriveProfile(components.STORAGE.name, components.STORAGE.specs);
      if (driveProfile.kind === 'SATA_25' || driveProfile.kind === 'SATA_35') {
        const drivePos = basePositions.get('STORAGE');
        if (drivePos) {
          const rearX = drivePos.x - driveProfile.lengthMm / 2000;
          const leadY = Math.max(shroud.top + 0.01, drivePos.y);
          // Visible SATA power (3-strand flat ribbon) + SATA data lead with metallic clip curving cleanly to the tray seam
          const sataPowerPts = [
            new THREE.Vector3(rearX - 0.002, leadY, drivePos.z - 0.008),
            new THREE.Vector3(rearX - 0.024, leadY + 0.008, drivePos.z - 0.004),
            new THREE.Vector3(rearX - 0.046, shroud.top + 0.009, zt + 0.018),
            new THREE.Vector3(rearX - 0.038, shroud.top + 0.007, zt - 0.004),
          ];
          const sataDataPts = [
            new THREE.Vector3(rearX - 0.002, leadY, drivePos.z + 0.014),
            new THREE.Vector3(rearX - 0.022, leadY + 0.014, drivePos.z + 0.018),
            new THREE.Vector3(rearX - 0.042, shroud.top + 0.014, zt + 0.026),
            new THREE.Vector3(rearX - 0.034, shroud.top + 0.008, zt - 0.004),
          ];
          cableHarness.add(
            cableBundle(sataPowerPts, 3, new THREE.Vector3(0, 0, 0.0032), 0.0016, pal, 16),
            cableBundle(sataDataPts, 1, new THREE.Vector3(), 0.0022, pal, 16),
          );
          const sataPowerPlug = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.006, 0.019), pal.caseChassis);
          sataPowerPlug.position.set(rearX - 0.004, leadY, drivePos.z - 0.008);
          const sataDataPlug = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.0065, 0.012), pal.caseTrim);
          sataDataPlug.position.set(rearX - 0.004, leadY, drivePos.z + 0.014);
          const sataClip = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.0022, 0.005), pal.caseChrome);
          sataClip.position.set(rearX - 0.005, leadY + 0.0038, drivePos.z + 0.014);
          cableHarness.add(sataPowerPlug, sataDataPlug, sataClip);
        }
      }
    }

    // Exit at the tray-side frame corner, behind the rotor plane.
    const fanY = Math.min(dims.baseY + dims.H - 0.105, moboOrigin.y + 0.092);
    const leadY = fanY + caseProfile.rearFanRadius * 0.9;
    const leadX = -dims.L / 2 + 0.0034;
    cableHarness.add(cableBundle([
      new THREE.Vector3(leadX, leadY, dims.W / 2 - 0.075 - caseProfile.rearFanRadius),
      new THREE.Vector3(leadX, leadY + 0.003, zt + 0.004),
      new THREE.Vector3(leadX, leadY, zt - 0.009),
    ], 1, new THREE.Vector3(), 0.001, pal, 12));

    // 5. Short AIO pump lead (when AIO installed) tucked from pump top up to CPU_FAN / AIO_PUMP header
    if (components.COOLER && coolerGeometry(components.COOLER.specs).kind === 'AIO') {
      const pumpX = moboOrigin.x - 0.018;
      const pumpY = moboOrigin.y + 0.068;
      const headerX = moboOrigin.x + 0.03;
      const headerY = moboOrigin.y + 0.146;
      const pumpLead = cableBundle(
        [
          new THREE.Vector3(pumpX + 0.012, pumpY + 0.034, zt + 0.035),
          new THREE.Vector3(pumpX + 0.026, pumpY + 0.062, zt + 0.032),
          new THREE.Vector3(headerX, headerY, zt + 0.031),
          new THREE.Vector3(headerX, headerY, zt + 0.006),
        ],
        1,
        new THREE.Vector3(),
        0.0013,
        pal,
        12,
      );
      cableHarness.add(pumpLead);
    }

    hasHarnessCables = true;
  }

  if (!hasHarnessCables) return null;
  tagSlot(cableHarness, 'PSU');
  batchStaticMeshes(cableHarness, new Set(), 'PSU');
  return cableHarness;
}
