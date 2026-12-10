import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CATEGORY_META, CATEGORY_ORDER } from '../types/domain';
import type { ComponentCategory, ComponentDto } from '../types/domain';
import type { CameraPreset } from '../types/ui';
import { useForge } from '../store/useForgeStore';
import { useTelemetrySetter } from '../store/TelemetryContext';
import {
  createBackdropTexture,
  createFloorTexture,
  createForgeMaterialPalette,
  createStudioEnvironment,
  OBSIDIAN_STAGE,
  type ForgeMaterialPalette,
  type StudioEnvironmentHandle,
} from './materials';
import { buildAssembledPC, type AssembledPCResult } from './components3d';
import { createStudioReflection } from './studioReflection';
import {
  advanceStage,
  CAMERA_DURATION_MS,
  computeInstallOffset,
  computeIntroState,
  computeRetireOffset,
  createAdaptiveQualityState,
  easeEditorial,
  EXPLODE_DURATION_MS,
  getAdaptiveQualityConfig,
  GLASS_CLEAR_PHASE,
  GLASS_DURATION_MS,
  INSTALL_DURATION_MS,
  INSTALL_TRAVEL,
  stepAdaptiveQuality,
  STUDIO_INTRO_DURATION_MS,
  STUDIO_INTRO_FRAME,
  STUDIO_OVERLAY_ATTR,
  STUDIO_OVERLAY_ROLE,
  stagePhase,
  type AdaptiveQualityTierConfig,
} from './studioMotion';

interface ForgeViewport3DProps {
  compact?: boolean;
  onSlotPicked?: (slot: ComponentCategory) => void;
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  hero: { pos: [0.76, 0.44, 1.04], target: [0.0, 0.24, 0.0] },
  front: { pos: [0.96, 0.30, 0.56], target: [0.0, 0.24, 0.0] },
  interior: { pos: [0.05, 0.30, 0.72], target: [-0.03, 0.27, -0.02] },
  gpu: { pos: [0.16, 0.24, 0.48], target: [-0.02, 0.25, 0.03] },
  cpu: { pos: [0.05, 0.40, 0.46], target: [-0.05, 0.35, -0.02] },
};

const STUDIO_EXPOSURE = 1.16;
const STUDIO_BACKDROP_URL = new URL('./assets/studio-cyclorama.webp', import.meta.url).href;

export interface SafeStageRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

const FRAMING_DIRECTIONS: Record<CameraPreset | 'exploded', THREE.Vector3> = {
  hero: new THREE.Vector3(0.55, 0.24, 0.80).normalize(),
  front: new THREE.Vector3(0.85, 0.14, 0.51).normalize(),
  interior: new THREE.Vector3(0.06, 0.08, 0.995).normalize(),
  gpu: new THREE.Vector3(0.26, 0.08, 0.96).normalize(),
  cpu: new THREE.Vector3(0.12, 0.20, 0.97).normalize(),
  exploded: new THREE.Vector3(0.47, 0.26, 0.84).normalize(),
};

export function measureSafeStageRect(
  container: HTMLElement,
  compact: boolean,
  fullW: number,
  fullH: number,
): SafeStageRect {
  if (compact) {
    return {
      left: 0,
      right: fullW,
      top: 0,
      bottom: fullH,
      width: fullW,
      height: fullH,
      centerX: fullW * 0.5,
      centerY: fullH * 0.5,
    };
  }
  const main = container.closest('main');
  const canvasRect = container.getBoundingClientRect();
  let leftInset = 0;
  let rightInset = 0;
  let bottomInset = 0;

  if (main && canvasRect.width > 0 && canvasRect.height > 0) {
    const leftRail = main.querySelector(`[${STUDIO_OVERLAY_ATTR}="${STUDIO_OVERLAY_ROLE.leftRail}"]`);
    if (leftRail) {
      const r = leftRail.getBoundingClientRect();
      if (r.width > 0) leftInset = Math.max(0, r.right - canvasRect.left);
    }
    const rightInsp = main.querySelector(`[${STUDIO_OVERLAY_ATTR}="${STUDIO_OVERLAY_ROLE.rightInspector}"]`);
    if (rightInsp) {
      const r = rightInsp.getBoundingClientRect();
      if (r.width > 0) rightInset = Math.max(0, canvasRect.right - r.left);
    }
    const dock = main.querySelector(`[${STUDIO_OVERLAY_ATTR}="${STUDIO_OVERLAY_ROLE.bottomDock}"]`);
    if (dock) {
      const r = dock.getBoundingClientRect();
      if (r.height > 0) bottomInset = Math.max(0, canvasRect.bottom - r.top);
    }
  }

  const padX = fullW < 1160 ? 14 : 24;
  const padTop = fullH < 700 ? 14 : 22;
  const padBottom = 14;
  const left = Math.min(fullW - 180, leftInset + padX);
  const right = Math.max(left + 180, fullW - rightInset - padX);
  const top = Math.min(fullH - 180, padTop);
  const bottom = Math.max(top + 180, fullH - bottomInset - padBottom);
  return {
    left,
    right,
    top,
    bottom,
    width: right - left,
    height: bottom - top,
    centerX: (left + right) * 0.5,
    centerY: (top + bottom) * 0.5,
  };
}

export function applySafeViewOffset(
  camera: THREE.PerspectiveCamera,
  fullW: number,
  fullH: number,
  safe: SafeStageRect,
  compact: boolean,
) {
  camera.aspect = fullW / fullH;
  if (compact) {
    camera.clearViewOffset();
  } else {
    const offsetX = fullW * 0.5 - safe.centerX;
    const offsetY = fullH * 0.5 - safe.centerY;
    if (Math.abs(offsetX) < 0.5 && Math.abs(offsetY) < 0.5) {
      camera.clearViewOffset();
    } else {
      camera.setViewOffset(fullW, fullH, offsetX, offsetY, fullW, fullH);
    }
  }
  camera.updateProjectionMatrix();
}

export function computeAssemblyBounds(
  assembled: AssembledPCResult,
  mode: 'assembled' | 'exploded' | 'interior' | 'gpu' | 'cpu',
  options?: { glassRemoved?: boolean },
): THREE.Box3 {
  const box = new THREE.Box3();
  const meshBox = new THREE.Box3();
  const relMatrix = new THREE.Matrix4();
  const invGroup = new THREE.Matrix4();
  const shift = new THREE.Vector3();

  assembled.root.updateMatrixWorld(true);

  const includeCats: ComponentCategory[] =
    mode === 'gpu'
      ? ['GPU']
      : mode === 'cpu'
        ? ['CPU', 'MEMORY']
        : mode === 'interior'
          ? ['MOTHERBOARD', 'GPU', 'COOLER', 'MEMORY', 'CPU', 'STORAGE']
          : [...CATEGORY_ORDER];

  const addSlotGroup = (cat: ComponentCategory, applyExplode: boolean) => {
    const grp = assembled.slotGroups[cat];
    const base = assembled.basePositions.get(cat);
    if (!grp || !base || !grp.visible) return;
    invGroup.copy(grp.matrixWorld).invert();
    const exp = assembled.explodedOffsets[cat];
    shift.set(
      base.x + (applyExplode ? exp.x : 0),
      base.y + (applyExplode ? exp.y : 0),
      base.z + (applyExplode ? exp.z : 0),
    );
    const isInsideGlassPanel = (obj: THREE.Object3D): boolean => {
      if (!assembled.glassPanel) return false;
      let cur: THREE.Object3D | null = obj;
      while (cur && cur !== grp) {
        if (cur === assembled.glassPanel) return true;
        cur = cur.parent;
      }
      return false;
    };
    const isBranchVisible = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur && cur !== grp) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    };
    const skipSidePanel = mode !== 'assembled' || Boolean(options?.glassRemoved);
    grp.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      if (!isBranchVisible(child)) return;
      if (skipSidePanel && isInsideGlassPanel(child)) return;
      if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
      if (!child.geometry.boundingBox) return;
      relMatrix.multiplyMatrices(invGroup, child.matrixWorld);
      meshBox.copy(child.geometry.boundingBox).applyMatrix4(relMatrix);
      meshBox.translate(shift);
      box.union(meshBox);
    });
  };

  for (const cat of includeCats) {
    addSlotGroup(cat, mode === 'exploded');
  }

  // For GPU / CPU / interior close-ups on sparse builds, fall back gracefully to full chassis.
  if (box.isEmpty()) {
    for (const cat of CATEGORY_ORDER) addSlotGroup(cat, false);
  }
  if (box.isEmpty()) {
    box.setFromCenterAndSize(new THREE.Vector3(0, 0.24, 0), new THREE.Vector3(0.46, 0.46, 0.22));
  }
  return box;
}

export function computeFramedPose(
  preset: CameraPreset,
  exploded: boolean,
  assembled: AssembledPCResult | null,
  camera: THREE.PerspectiveCamera,
  fullW: number,
  fullH: number,
  safe: SafeStageRect,
  compact: boolean,
  glassRemoved = false,
): { pos: THREE.Vector3; target: THREE.Vector3 } {
  if (!assembled) {
    const fallback = CAMERA_PRESETS[preset];
    return {
      pos: new THREE.Vector3(...fallback.pos),
      target: new THREE.Vector3(...fallback.target),
    };
  }

  const mode = exploded
    ? 'exploded'
    : preset === 'interior' || preset === 'gpu' || preset === 'cpu'
      ? preset
      : 'assembled';
  const box = computeAssemblyBounds(assembled, mode, { glassRemoved });
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  // Anchor full-case shots slightly lower visually so the chassis sits solidly on the floor line.
  if (mode === 'assembled' || mode === 'exploded') {
    center.y -= size.y * 0.015;
  }

  const dirKey: CameraPreset | 'exploded' = exploded ? 'exploded' : preset;
  const forward = FRAMING_DIRECTIONS[dirKey].clone();
  const right = new THREE.Vector3().crossVectors(WORLD_UP, forward).normalize();
  const up = new THREE.Vector3().crossVectors(forward, right).normalize();

  const corners = [
    new THREE.Vector3(box.min.x, box.min.y, box.min.z),
    new THREE.Vector3(box.min.x, box.min.y, box.max.z),
    new THREE.Vector3(box.min.x, box.max.y, box.min.z),
    new THREE.Vector3(box.min.x, box.max.y, box.max.z),
    new THREE.Vector3(box.max.x, box.min.y, box.min.z),
    new THREE.Vector3(box.max.x, box.min.y, box.max.z),
    new THREE.Vector3(box.max.x, box.max.y, box.min.z),
    new THREE.Vector3(box.max.x, box.max.y, box.max.z),
  ];

  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const tanHalfV = Math.tan(vFov * 0.5);
  const tanHalfH = tanHalfV * (fullW / fullH);

  const fillW = compact ? 0.88 : mode === 'exploded' ? 0.92 : mode === 'interior' ? 0.90 : mode === 'gpu' || mode === 'cpu' ? 0.80 : 0.94;
  const fillH = compact ? 0.88 : mode === 'exploded' ? 0.89 : mode === 'interior' ? 0.88 : mode === 'gpu' || mode === 'cpu' ? 0.76 : 0.89;

  const availFracW = Math.max(0.18, (safe.width / fullW) * fillW);
  const availFracH = Math.max(0.18, (safe.height / fullH) * fillH);

  let requiredDist = 0.42;
  const delta = new THREE.Vector3();
  for (const c of corners) {
    delta.subVectors(c, center);
    const rx = Math.abs(delta.dot(right));
    const ry = Math.abs(delta.dot(up));
    const rz = delta.dot(forward);
    const dx = rz + rx / (tanHalfH * availFracW);
    const dy = rz + ry / (tanHalfV * availFracH);
    if (dx > requiredDist) requiredDist = dx;
    if (dy > requiredDist) requiredDist = dy;
  }

  const dist = THREE.MathUtils.clamp(requiredDist, 0.38, 2.65);
  return {
    pos: center.clone().addScaledVector(forward, dist),
    target: center,
  };
}

type CameraFlight = ReturnType<typeof createCameraFlight>;

function createCameraFlight(
  position: THREE.Vector3,
  target: THREE.Vector3,
  nextPosition: THREE.Vector3,
  nextTarget: THREE.Vector3,
  startMs: number,
  durationMs = CAMERA_DURATION_MS,
) {
  const start = new THREE.Spherical().setFromVector3(position.clone().sub(target));
  const end = new THREE.Spherical().setFromVector3(nextPosition.clone().sub(nextTarget));
  const angle = THREE.MathUtils.euclideanModulo(end.theta - start.theta + Math.PI, 2 * Math.PI) - Math.PI;
  const previousTarget = target.clone();
  const orbit = new THREE.Spherical();
  return {
    update(now: number, immediate: boolean, outputPosition: THREE.Vector3, outputTarget: THREE.Vector3) {
      const raw = durationMs > 0 ? Math.max(0, Math.min(1, (now - startMs) / durationMs)) : 1;
      const progress = immediate ? 1 : easeEditorial(raw);
      outputTarget.lerpVectors(previousTarget, nextTarget, progress);
      orbit.set(
        THREE.MathUtils.lerp(start.radius, end.radius, progress),
        THREE.MathUtils.lerp(start.phi, end.phi, progress),
        start.theta + angle * progress,
      );
      outputPosition.setFromSpherical(orbit).add(outputTarget);
      return raw >= 1 || immediate;
    },
  };
}

const SLOT_FOCUS_DIRECTIONS: Record<ComponentCategory, THREE.Vector3> = {
  CASE: new THREE.Vector3(0.55, 0.24, 0.80).normalize(),
  MOTHERBOARD: new THREE.Vector3(0.08, 0.12, 0.99).normalize(),
  CPU: new THREE.Vector3(0.12, 0.20, 0.97).normalize(),
  COOLER: new THREE.Vector3(0.18, 0.22, 0.96).normalize(),
  MEMORY: new THREE.Vector3(0.14, 0.24, 0.96).normalize(),
  STORAGE: new THREE.Vector3(0.10, 0.22, 0.97).normalize(),
  GPU: new THREE.Vector3(0.26, 0.10, 0.96).normalize(),
  PSU: new THREE.Vector3(-0.48, 0.18, 0.86).normalize(),
};

export function computeSlotFramedPose(
  slot: ComponentCategory,
  assembled: AssembledPCResult | null,
  camera: THREE.PerspectiveCamera,
  fullW: number,
  fullH: number,
  safe: SafeStageRect,
  compact: boolean,
  glassRemoved = false,
): { pos: THREE.Vector3; target: THREE.Vector3 } {
  if (!assembled || slot === 'CASE') {
    return computeFramedPose('hero', false, assembled, camera, fullW, fullH, safe, compact, glassRemoved);
  }
  const grp = assembled.slotGroups[slot];
  if (!grp || !grp.visible) {
    return computeFramedPose('hero', false, assembled, camera, fullW, fullH, safe, compact, glassRemoved);
  }
  assembled.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(grp);
  if (box.isEmpty()) {
    return computeFramedPose('hero', false, assembled, camera, fullW, fullH, safe, compact, glassRemoved);
  }
  const center = box.getCenter(new THREE.Vector3());
  const forward = SLOT_FOCUS_DIRECTIONS[slot].clone();
  const right = new THREE.Vector3().crossVectors(WORLD_UP, forward).normalize();
  const up = new THREE.Vector3().crossVectors(forward, right).normalize();
  const corners = [
    new THREE.Vector3(box.min.x, box.min.y, box.min.z),
    new THREE.Vector3(box.min.x, box.min.y, box.max.z),
    new THREE.Vector3(box.min.x, box.max.y, box.min.z),
    new THREE.Vector3(box.min.x, box.max.y, box.max.z),
    new THREE.Vector3(box.max.x, box.min.y, box.min.z),
    new THREE.Vector3(box.max.x, box.min.y, box.max.z),
    new THREE.Vector3(box.max.x, box.max.y, box.min.z),
    new THREE.Vector3(box.max.x, box.max.y, box.max.z),
  ];
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const tanHalfV = Math.tan(vFov * 0.5);
  const tanHalfH = tanHalfV * (fullW / fullH);
  const availFracW = Math.max(0.18, (safe.width / fullW) * 0.62);
  const availFracH = Math.max(0.18, (safe.height / fullH) * 0.62);

  let requiredDist = 0.36;
  const delta = new THREE.Vector3();
  for (const c of corners) {
    delta.subVectors(c, center);
    const rx = Math.abs(delta.dot(right));
    const ry = Math.abs(delta.dot(up));
    const rz = delta.dot(forward);
    const dx = rz + rx / (tanHalfH * availFracW);
    const dy = rz + ry / (tanHalfV * availFracH);
    if (dx > requiredDist) requiredDist = dx;
    if (dy > requiredDist) requiredDist = dy;
  }
  const dist = THREE.MathUtils.clamp(requiredDist, 0.36, 1.35);
  return {
    pos: center.clone().addScaledVector(forward, dist),
    target: center,
  };
}

interface CachedSlotEntry {
  slot: ComponentCategory;
  group: THREE.Group;
  basePos: THREE.Vector3;
  explodedOffset: THREE.Vector3;
  fans: THREE.Object3D[];
  gpuPowerCable: THREE.Group | null;
  highlightMats: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

const MAX_SLOT_CACHE_ENTRIES = 28;

function collectSubtreeFans(root: THREE.Object3D, allFans: THREE.Object3D[]): THREE.Object3D[] {
  const fanSet = new Set(allFans);
  const owned: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (fanSet.has(obj)) owned.push(obj);
  });
  return owned;
}

function disposeObjectGeometries(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
    }
  });
}

function attachSlotHighlights(
  cat: ComponentCategory,
  grp: THREE.Group,
  palette: ForgeMaterialPalette,
): THREE.MeshStandardMaterial[] {
  if (cat === 'CASE') return [];
  const cloneMap = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
  const slotHighlights: THREE.MeshStandardMaterial[] = [];
  grp.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const mat = child.material;
    if (
      !(mat instanceof THREE.MeshStandardMaterial) ||
      mat === palette.accentEmissive ||
      mat === palette.pumpDisplay ||
      mat === palette.ramDiffuse ||
      mat.emissiveMap ||
      mat === palette.caseGlass
    ) {
      return;
    }
    let cloned = cloneMap.get(mat);
    if (!cloned) {
      cloned = mat.clone();
      cloneMap.set(mat, cloned);
      slotHighlights.push(cloned);
    }
    child.material = cloned;
  });
  grp.userData.highlightMats = slotHighlights;
  return slotHighlights;
}

export const ForgeViewport3D: React.FC<ForgeViewport3DProps> = ({
  compact = false,
  onSlotPicked,
}) => {
  const {
    build,
    catalog,
    validation,
    selectedSlot,
    setSelectedSlot,
    sceneControls,
    reducedMotion,
    introVisible,
    lastInstalledSlot,
    cameraPresetVersion,
    savedCameraRef,
  } = useForge();
  const setTelemetry = useTelemetrySetter();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredSlot, setHoveredSlot] = useState<ComponentCategory | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const handledPresetVersionRef = useRef<number>(cameraPresetVersion);
  const handledInstallTsRef = useRef<number>(lastInstalledSlot?.timestamp ?? 0);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const paletteRef = useRef<ForgeMaterialPalette | null>(null);
  const envHandleRef = useRef<StudioEnvironmentHandle | null>(null);
  const assembledRef = useRef<AssembledPCResult | null>(null);
  const interiorLightRef = useRef<THREE.PointLight | null>(null);
  const floorMeshRef = useRef<THREE.Mesh | null>(null);
  const needsRenderRef = useRef<boolean>(true);
  const viewportSizeRef = useRef<{ w: number; h: number }>({ w: 800, h: 600 });
  const safeRectRef = useRef<SafeStageRect>({
    left: 0,
    right: 800,
    top: 0,
    bottom: 600,
    width: 800,
    height: 600,
    centerX: 400,
    centerY: 300,
  });
  const userOrbitedRef = useRef<boolean>(false);
  const hasInitialFramedRef = useRef<boolean>(false);
  const lastCaseIdRef = useRef<string | null>(null);
  const syncStageLayoutRef = useRef<((reframe: boolean) => void) | null>(null);

  const reducedMotionRef = useRef(reducedMotion);
  const introVisibleRef = useRef(introVisible);
  const controlsStateRef = useRef(sceneControls);
  const selectedSlotRef = useRef(selectedSlot);
  const hoveredSlotRef = useRef<ComponentCategory | null>(null);
  const conflictSlotsRef = useRef<Set<ComponentCategory>>(new Set());
  const installAnimRef = useRef<{ slot: ComponentCategory; startMs: number } | null>(null);
  const retireAnimRef = useRef<{
    slot: ComponentCategory;
    group: THREE.Group;
    basePos: THREE.Vector3;
    startMs: number;
  } | null>(null);
  const slotCacheRef = useRef<Map<string, CachedSlotEntry>>(new Map());
  const prevResolvedRef = useRef<Record<ComponentCategory, ComponentDto | null> | null>(null);
  const adaptiveQualityRef = useRef(createAdaptiveQualityState());
  const appliedQualityTierRef = useRef<number>(0);
  const cameraFlightRef = useRef<CameraFlight | null>(null);
  const assembledCameraRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const explodeProgressRef = useRef(sceneControls.exploded ? 1 : 0);
  const glassProgressRef = useRef(sceneControls.glassRemoved ? 1 : 0);

  reducedMotionRef.current = reducedMotion;
  introVisibleRef.current = introVisible;
  controlsStateRef.current = sceneControls;
  selectedSlotRef.current = selectedSlot;

  const conflictSlots = useMemo(() => {
    const set = new Set<ComponentCategory>();
    for (const issue of validation?.issues ?? []) {
      if (issue.severity === 'CONFLICT') {
        issue.affectedSlots.forEach((s) => set.add(s));
      }
    }
    return set;
  }, [validation]);
  conflictSlotsRef.current = conflictSlots;

  const resolvedComponents = useMemo(() => {
    const map = {} as Record<ComponentCategory, ComponentDto | null>;
    for (const cat of CATEGORY_ORDER) {
      const id = build.slots[cat];
      map[cat] = id ? (catalog.find((c) => c.id === id) ?? null) : null;
    }
    return map;
  }, [build.slots, catalog]);

  useEffect(() => {
    needsRenderRef.current = true;
  }, [sceneControls, selectedSlot, conflictSlots, reducedMotion, introVisible]);

  useEffect(() => {
    if (cameraPresetVersion === handledPresetVersionRef.current) return;
    handledPresetVersionRef.current = cameraPresetVersion;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const container = containerRef.current;
    if (!camera || !controls || !container) return;
    userOrbitedRef.current = false;
    const { w, h } = viewportSizeRef.current;
    const safe = measureSafeStageRect(container, compact, w, h);
    safeRectRef.current = safe;
    applySafeViewOffset(camera, w, h, safe, compact);
    const pose = computeFramedPose(
      sceneControls.cameraPreset,
      false,
      assembledRef.current,
      camera,
      w,
      h,
      safe,
      compact,
      controlsStateRef.current.glassRemoved,
    );
    cameraFlightRef.current = createCameraFlight(
      camera.position,
      controls.target,
      pose.pos,
      pose.target,
      performance.now(),
    );
    needsRenderRef.current = true;
  }, [cameraPresetVersion, compact, sceneControls.cameraPreset]);

  useEffect(() => {
    if (!lastInstalledSlot) return;
    if (lastInstalledSlot.timestamp === handledInstallTsRef.current) return;
    handledInstallTsRef.current = lastInstalledSlot.timestamp;
    installAnimRef.current = null;
    if (!reducedMotionRef.current && INSTALL_TRAVEL[lastInstalledSlot.slot]) {
      installAnimRef.current = {
        slot: lastInstalledSlot.slot,
        startMs: performance.now(),
      };
      needsRenderRef.current = true;
    }
  }, [lastInstalledSlot]);

  // 1. Initialize Ultra WebGL2 Renderer + 4x MSAA EffectComposer + Studio Lighting
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL2 недоступний у цьому середовищі.');
      return;
    }

    const initW = Math.max(container.clientWidth || 800, 100);
    const initH = Math.max(container.clientHeight || 600, 100);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(initW, initH, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = STUDIO_EXPOSURE;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.info.autoReset = false;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    let gpuRenderer = 'WebGL2 GPU';
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        const raw = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
        if (typeof raw === 'string' && raw.length > 0) {
          gpuRenderer = raw.replace(/^ANGLE \(([^,]+),\s*/, '').replace(/\)$/, '');
        }
      }
    } catch {
      // Ignore masked renderer info
    }

    const scene = new THREE.Scene();
    const fallbackBackdrop = createBackdropTexture();
    scene.background = fallbackBackdrop;
    const envHandle = createStudioEnvironment(renderer);
    scene.environment = envHandle.texture;
    envHandleRef.current = envHandle;
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(compact ? 38 : 34, initW / initH, 0.04, 18);
    viewportSizeRef.current = { w: initW, h: initH };
    safeRectRef.current = measureSafeStageRect(container, compact, initW, initH);
    applySafeViewOffset(camera, initW, initH, safeRectRef.current, compact);
    const restored = savedCameraRef.current;
    const initialPreset = CAMERA_PRESETS[controlsStateRef.current.cameraPreset];
    camera.position.set(...(restored ? restored.pos : initialPreset.pos));
    cameraRef.current = camera;

    const fitBackdrop = (texture: THREE.Texture) => {
      const { width, height } = texture.image as HTMLImageElement;
      const imageAspect = width / height;
      const scaleX = Math.min(1, camera.aspect / imageAspect);
      const scaleY = Math.min(1, imageAspect / camera.aspect);
      texture.repeat.set(scaleX, scaleY);
      const { w } = viewportSizeRef.current;
      const shiftX = compact ? 0 : (safeRectRef.current.centerX - w * 0.5) / Math.max(w, 1);
      const offsetX = THREE.MathUtils.clamp((1 - scaleX) * 0.5 - shiftX * scaleX, 0, Math.max(0, 1 - scaleX));
      texture.offset.set(offsetX, 0); // Keep the photographic floor visible and aligned to clear stage center.
    };
    let disposed = false;
    const studioBackdrop = compact ? null : new THREE.TextureLoader().load(STUDIO_BACKDROP_URL, (texture) => {
      if (disposed) return;
      texture.colorSpace = THREE.SRGBColorSpace;
      fitBackdrop(texture);
      scene.background = texture;
      needsRenderRef.current = true;
    });

    const rt = new THREE.WebGLRenderTarget(initW * dpr, initH * dpr, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const composer = new EffectComposer(renderer, rt);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(initW * dpr, initH * dpr),
      0.08,
      0.34,
      1.32,
    );
    const outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    composer.setPixelRatio(dpr);
    composer.setSize(initW, initH);
    composerRef.current = composer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...(restored ? restored.target : initialPreset.target));
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 0.34;
    controls.maxDistance = 2.8;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minPolarAngle = 0.16;
    controls.enablePan = false;
    controls.update();
    controlsRef.current = controls;
    let introPending = !compact && !restored && introVisibleRef.current;
    let introStartedAt: number | null = null;
    let hasRenderedAssembly = false;
    hasInitialFramedRef.current = Boolean(restored);
    userOrbitedRef.current = Boolean(restored);

    const saveCameraState = () => {
      // StrictMode can clean up the initial viewport before it has presented a frame.
      if (!hasRenderedAssembly || introStartedAt !== null) return;
      savedCameraRef.current = {
        pos: [camera.position.x, camera.position.y, camera.position.z],
        target: [controls.target.x, controls.target.y, controls.target.z],
      };
    };

    const onControlStart = () => {
      cameraFlightRef.current = null;
      userOrbitedRef.current = true;
      introPending = false;
      introStartedAt = null;
      restoreStudioLights();
      controls.enableDamping = !reducedMotionRef.current;
      needsRenderRef.current = true;
    };
    const onControlChange = () => {
      needsRenderRef.current = true;
      saveCameraState();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    // Cinema Studio Rig: neutral-cool daylight key/fill + low grazing warm rim + cool right kicker
    const hemi = new THREE.HemisphereLight(0xeaf0f8, 0x1a202c, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xf2f5fa, 1.42);
    keyLight.position.set(1.45, 2.55, 1.95);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 7.5;
    keyLight.shadow.camera.left = -0.95;
    keyLight.shadow.camera.right = 0.95;
    keyLight.shadow.camera.top = 0.95;
    keyLight.shadow.camera.bottom = -0.95;
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.normalBias = 0.01;
    keyLight.shadow.radius = 2.5;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbe5f7, 0.78);
    fillLight.position.set(-1.9, 1.15, 1.65);
    scene.add(fillLight);

    // Neutral-cool silver rim behind rear-left — avoids beige Fresnel cast on horizontal bottom/PSU shroud in Front view
    const rimLight = new THREE.DirectionalLight(0xdce6f5, 1.08);
    rimLight.position.set(-2.1, 0.45, -1.8);
    scene.add(rimLight);

    // Crisp cool rim kicker behind right to separate front bezel & intake slats cleanly from dark graphite
    const backRimLight = new THREE.DirectionalLight(0xe4edff, 1.24);
    backRimLight.position.set(1.95, 0.95, -1.65);
    scene.add(backRimLight);

    const interiorLight = new THREE.PointLight(
      OBSIDIAN_STAGE.interiorTint,
      controlsStateRef.current.accentLighting ? OBSIDIAN_STAGE.interiorIntensity : OBSIDIAN_STAGE.interiorQuietIntensity,
      1.2,
      1.55,
    );
    interiorLight.position.set(-0.015, 0.42, 0.3);
    scene.add(interiorLight);
    interiorLightRef.current = interiorLight;

    const floorTex = createFloorTexture();
    const floorMat = new THREE.MeshBasicMaterial({
      map: floorTex,
      transparent: true,
      depthWrite: false,
    });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.35), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0.001;
    floorMesh.renderOrder = -2;
    scene.add(floorMesh);
    floorMeshRef.current = floorMesh;

    const shadowCatcherGeo = new THREE.PlaneGeometry(2.6, 2.6);
    const shadowCatcherMat = new THREE.ShadowMaterial({
      color: 0x05070c,
      opacity: 0.36,
      depthWrite: false,
    });
    const shadowCatcher = new THREE.Mesh(shadowCatcherGeo, shadowCatcherMat);
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.0014;
    shadowCatcher.receiveShadow = true;
    shadowCatcher.renderOrder = -1;
    scene.add(shadowCatcher);

    const floorReflection = compact ? null : createStudioReflection(floorMesh);
    if (floorReflection) {
      floorReflection.mesh.renderOrder = -3;
      scene.add(floorReflection.mesh);
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const pickSlotAtClientPos = (clientX: number, clientY: number): ComponentCategory | null => {
      const assembled = assembledRef.current;
      if (!assembled) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hits = raycaster.intersectObjects(assembled.root.children.filter((child) => child.visible), true);
      let fallbackCase: ComponentCategory | null = null;
      for (const hit of hits) {
        if (!hit.object.visible) continue;
        const slot = hit.object.userData.slot as ComponentCategory | undefined;
        if (!slot) continue;
        if (slot === 'CASE') {
          if (!fallbackCase) fallbackCase = 'CASE';
          if (controlsStateRef.current.glassRemoved) continue;
          if (hit.object instanceof THREE.Mesh && hit.object.material === paletteRef.current?.caseGlass) {
            continue;
          }
        }
        return slot;
      }
      return fallbackCase;
    };

    const onPointerMove = (e: PointerEvent) => {
      const slot = pickSlotAtClientPos(e.clientX, e.clientY);
      if (hoveredSlotRef.current !== slot) {
        hoveredSlotRef.current = slot;
        setHoveredSlot(slot);
        needsRenderRef.current = true;
      }
      renderer.domElement.style.cursor = slot ? 'pointer' : 'grab';
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;
      const slot = pickSlotAtClientPos(e.clientX, e.clientY);
      if (slot) {
        setSelectedSlot(slot);
        onSlotPicked?.(slot);
        needsRenderRef.current = true;
      }
    };

    const onPointerLeave = () => {
      if (hoveredSlotRef.current !== null) {
        hoveredSlotRef.current = null;
        setHoveredSlot(null);
        needsRenderRef.current = true;
      }
    };

    const onDoubleClick = (e: MouseEvent) => {
      const slot = pickSlotAtClientPos(e.clientX, e.clientY);
      if (!slot) return;
      setSelectedSlot(slot);
      onSlotPicked?.(slot);
      userOrbitedRef.current = true;
      const { w, h } = viewportSizeRef.current;
      const safe = measureSafeStageRect(container, compact, w, h);
      safeRectRef.current = safe;
      applySafeViewOffset(camera, w, h, safe, compact);
      const pose = computeSlotFramedPose(
        slot,
        assembledRef.current,
        camera,
        w,
        h,
        safe,
        compact,
        controlsStateRef.current.glassRemoved,
      );
      cameraFlightRef.current = createCameraFlight(
        camera.position,
        controls.target,
        pose.pos,
        pose.target,
        performance.now(),
        CAMERA_DURATION_MS,
      );
      needsRenderRef.current = true;
    };

    const onWheelInterrupt = () => {
      if (cameraFlightRef.current) {
        cameraFlightRef.current = null;
        userOrbitedRef.current = true;
        needsRenderRef.current = true;
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('dblclick', onDoubleClick);
    renderer.domElement.addEventListener('wheel', onWheelInterrupt, { passive: true });

    const syncStageLayout = (reframe: boolean) => {
      const w = Math.max(Math.floor(container.clientWidth), 100);
      const h = Math.max(Math.floor(container.clientHeight), 100);
      viewportSizeRef.current = { w, h };
      const safe = measureSafeStageRect(container, compact, w, h);
      const prevSafe = safeRectRef.current;
      safeRectRef.current = safe;
      applySafeViewOffset(camera, w, h, safe, compact);
      if (studioBackdrop && scene.background === studioBackdrop) fitBackdrop(studioBackdrop);
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      const safeChanged =
        Math.abs(prevSafe.width - safe.width) > 2 ||
        Math.abs(prevSafe.height - safe.height) > 2 ||
        Math.abs(prevSafe.centerX - safe.centerX) > 2;
      if ((reframe || safeChanged) && !userOrbitedRef.current && assembledRef.current) {
        const sc = controlsStateRef.current;
        const pose = computeFramedPose(
          sc.cameraPreset,
          sc.exploded,
          assembledRef.current,
          camera,
          w,
          h,
          safe,
          compact,
          sc.glassRemoved,
        );
        cameraFlightRef.current = null;
        camera.position.copy(pose.pos);
        controls.target.copy(pose.target);
        controls.update();
      }
      needsRenderRef.current = true;
    };
    syncStageLayoutRef.current = syncStageLayout;

    const resizeObserver = new ResizeObserver(() => {
      syncStageLayout(true);
    });
    resizeObserver.observe(container);

    // Watch Studio overlay panels (e.g. right inspector open/close) so clear stage stays centered
    const mainParent = compact ? null : container.closest('main');
    const layoutMutationObserver = mainParent
      ? new MutationObserver(() => {
          syncStageLayout(false);
        })
      : null;
    if (mainParent && layoutMutationObserver) {
      layoutMutationObserver.observe(mainParent, { childList: true });
    }

    const baseLightIntensities = {
      hemi: hemi.intensity,
      key: keyLight.intensity,
      fill: fillLight.intensity,
      rim: rimLight.intensity,
      backRim: backRimLight.intensity,
    };

    const restoreStudioLights = () => {
      renderer.toneMappingExposure = STUDIO_EXPOSURE;
      hemi.intensity = baseLightIntensities.hemi;
      keyLight.intensity = baseLightIntensities.key;
      fillLight.intensity = baseLightIntensities.fill;
      rimLight.intensity = baseLightIntensities.rim;
      backRimLight.intensity = baseLightIntensities.backRim;
      interiorLight.intensity = controlsStateRef.current.accentLighting
        ? OBSIDIAN_STAGE.interiorIntensity
        : OBSIDIAN_STAGE.interiorQuietIntensity;
    };

    const applyQualityTier = (cfg: AdaptiveQualityTierConfig) => {
      appliedQualityTierRef.current = cfg.tier;
      if (floorReflection) {
        floorReflection.mesh.visible = cfg.reflection;
        if (cfg.reflection) floorReflection.invalidate();
      }
      renderer.shadowMap.enabled = cfg.shadows;
      keyLight.castShadow = cfg.shadows;
      shadowCatcher.visible = cfg.shadows;
      const baseDpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetDpr = Math.max(0.75, Number((baseDpr * cfg.pixelRatioScale).toFixed(2)));
      if (Math.abs(renderer.getPixelRatio() - targetDpr) > 0.01) {
        renderer.setPixelRatio(targetDpr);
        composer.setPixelRatio(targetDpr);
        const { w, h } = viewportSizeRef.current;
        renderer.setSize(w, h, false);
        composer.setSize(w, h);
      }
      needsRenderRef.current = true;
    };

    let rafId = 0;
    let lastFrameTime = performance.now();
    const frameTimeWindow: number[] = [];
    let lastTelemetryEmit = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const rawFrameMs = now - lastFrameTime;
      lastFrameTime = now;
      const dt = Math.min(rawFrameMs / 1000, 0.1);

      const isReduced = reducedMotionRef.current;
      const sc = controlsStateRef.current;
      const assembled = assembledRef.current;

      if (isReduced || sc.exploded || explodeProgressRef.current > 0) {
        installAnimRef.current = null;
        if (retireAnimRef.current && assembled) {
          assembled.root.remove(retireAnimRef.current.group);
          retireAnimRef.current = null;
        }
      }
      if (isReduced && !needsRenderRef.current && !cameraFlightRef.current) {
        return;
      }

      // Ignore tab-sleep pauses (>2s) while honestly recording slow low-end / software GPU frames
      if (rawFrameMs > 0 && rawFrameMs <= 2000) {
        frameTimeWindow.push(rawFrameMs);
        if (frameTimeWindow.length > 60) frameTimeWindow.shift();
      }

      const canPlayIntro = introVisibleRef.current && !isReduced;
      let firstIntroFrame = false;
      if (introPending && assembled && hasRenderedAssembly) {
        introPending = false;
        if (canPlayIntro && !cameraFlightRef.current && !sc.exploded) {
          const endPosition = camera.position.clone();
          const endTarget = controls.target.clone();
          const startSph = new THREE.Spherical().setFromVector3(endPosition.clone().sub(endTarget));
          startSph.radius *= 1.24;
          startSph.theta += 0.36;
          startSph.phi = Math.min(Math.PI * 0.48, startSph.phi + 0.09);
          camera.position.setFromSpherical(startSph).add(endTarget);
          cameraFlightRef.current = createCameraFlight(
            camera.position,
            controls.target,
            endPosition,
            endTarget,
            now,
            STUDIO_INTRO_DURATION_MS,
          );
          introStartedAt = now;
          firstIntroFrame = true;
        }
      }

      const cameraFlight = cameraFlightRef.current;
      const skipIntro = introStartedAt !== null && !canPlayIntro;
      if (cameraFlight?.update(now, isReduced || skipIntro, camera.position, controls.target)) {
        cameraFlightRef.current = null;
      }
      if (introStartedAt !== null) {
        if (skipIntro || now - introStartedAt >= STUDIO_INTRO_DURATION_MS) {
          introStartedAt = null;
          restoreStudioLights();
        } else {
          const intro = computeIntroState(now - introStartedAt, STUDIO_EXPOSURE);
          renderer.toneMappingExposure = intro.exposure;
          hemi.intensity = baseLightIntensities.hemi * (0.12 + 0.88 * intro.fillGain);
          keyLight.intensity = baseLightIntensities.key * intro.keyGain;
          fillLight.intensity = baseLightIntensities.fill * intro.fillGain;
          rimLight.intensity = baseLightIntensities.rim * intro.rimGain;
          backRimLight.intensity = baseLightIntensities.backRim * intro.rimGain;
          const targetInterior = sc.accentLighting
            ? OBSIDIAN_STAGE.interiorIntensity
            : OBSIDIAN_STAGE.interiorQuietIntensity;
          interiorLight.intensity = targetInterior * intro.interiorGain;
        }
      }

      controls.enableDamping = !isReduced && !cameraFlight;
      controls.update();
      if (cameraFlight) saveCameraState();

      if (assembled) {
        const previousExplode = explodeProgressRef.current;
        const previousGlass = glassProgressRef.current;
        if (!isReduced) {
          for (const fan of assembled.spinningFans) {
            fan.rotation.z -= dt * 5.6;
          }
        }

        explodeProgressRef.current = isReduced ? Number(sc.exploded) :
          advanceStage(explodeProgressRef.current, sc.exploded, rawFrameMs, EXPLODE_DURATION_MS);
        glassProgressRef.current = isReduced ? Number(sc.glassRemoved) :
          advanceStage(glassProgressRef.current, sc.glassRemoved, rawFrameMs, GLASS_DURATION_MS);

        const explodePlayhead = explodeProgressRef.current;
        const parts = stagePhase(explodePlayhead, GLASS_CLEAR_PHASE, 1);
        const glass = Math.max(stagePhase(explodePlayhead, 0, GLASS_CLEAR_PHASE),
          stagePhase(glassProgressRef.current, 0, 1));
        if (assembled.glassPanel) {
          assembled.glassPanel.position.z = glass * 0.34;
          assembled.glassPanel.visible = glass < 0.96;
        }

        const install = installAnimRef.current;
        const retire = retireAnimRef.current;
        if (
          previousExplode !== explodePlayhead ||
          previousGlass !== glassProgressRef.current ||
          install ||
          retire
        ) {
          floorReflection?.invalidate();
        }

        if (retire) {
          const retState = computeRetireOffset(retire.slot, now - retire.startMs);
          if (retState.done) {
            assembled.root.remove(retire.group);
            retire.group.position.copy(retire.basePos);
            retire.group.scale.setScalar(1);
            retireAnimRef.current = null;
          } else {
            retire.group.position.set(
              retire.basePos.x + retState.offset[0],
              retire.basePos.y + retState.offset[1],
              retire.basePos.z + retState.offset[2],
            );
            retire.group.scale.setScalar(0.88 + 0.12 * retState.opacity);
          }
        }

        let installOffset: readonly [number, number, number] = [0, 0, 0];
        if (install) {
          const elapsed = now - install.startMs;
          if (elapsed >= INSTALL_DURATION_MS) {
            installAnimRef.current = null;
          } else {
            installOffset = computeInstallOffset(install.slot, elapsed);
          }
        }
        if (assembled.gpuPowerCable) {
          assembled.gpuPowerCable.visible = parts === 0 && installAnimRef.current?.slot !== 'GPU';
        }
        for (const cat of CATEGORY_ORDER) {
          const grp = assembled.slotGroups[cat];
          const base = assembled.basePositions.get(cat);
          if (!grp || !base) continue;

          const exp = assembled.explodedOffsets[cat];
          let x = base.x + exp.x * parts;
          let y = base.y + exp.y * parts;
          let z = base.z + exp.z * parts;
          if (cat === installAnimRef.current?.slot) {
            x += installOffset[0];
            y += installOffset[1];
            z += installOffset[2];
          }

          grp.position.set(x, y, z);

          const isConflict = conflictSlotsRef.current.has(cat);
          const isSelected = selectedSlotRef.current === cat;
          const isHovered = hoveredSlotRef.current === cat;

          const highlightMats = grp.userData.highlightMats as
            | THREE.MeshStandardMaterial[]
            | undefined;
          if (highlightMats) {
            const pulse = isReduced ? 0.25 : 0.24 + 0.09 * Math.sin(now * 0.006);
            for (const mat of highlightMats) {
              if (isConflict && cat !== 'CASE') {
                mat.emissive.setHex(0xf87171);
                mat.emissiveIntensity = pulse;
              } else if (isHovered && cat !== 'CASE') {
                mat.emissive.setHex(OBSIDIAN_STAGE.accent);
                mat.emissiveIntensity = 0.065;
              } else if (isSelected && cat !== 'CASE') {
                mat.emissive.setHex(OBSIDIAN_STAGE.accent);
                mat.emissiveIntensity = 0.018;
              } else {
                mat.emissive.setHex(0x000000);
                mat.emissiveIntensity = 0;
              }
            }
          }
        }
      }

      if (needsRenderRef.current) floorReflection?.invalidate();
      renderer.info.reset();
      composer.render();
      hasRenderedAssembly ||= Boolean(assembled);
      if (firstIntroFrame) window.dispatchEvent(new Event(STUDIO_INTRO_FRAME));
      needsRenderRef.current = false;

      if (!compact && now - lastTelemetryEmit >= 500 && frameTimeWindow.length >= 4) {
        const sampleWindowMs = now - lastTelemetryEmit;
        lastTelemetryEmit = now;
        const avgMs =
          frameTimeWindow.reduce((sum, v) => sum + v, 0) / frameTimeWindow.length;
        const sorted = [...frameTimeWindow].sort((a, b) => a - b);
        const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
        const fps = avgMs > 0 ? Math.min(Math.round(1000 / avgMs), 240) : 60;

        // Adaptive quality ladder (tier 0..3) with optional test hook for benchmark verification
        const forcedTier = (window as unknown as { __FORGE_FORCE_QUALITY_TIER__?: number })
          .__FORGE_FORCE_QUALITY_TIER__;
        let activeTierCfg: AdaptiveQualityTierConfig;
        if (typeof forcedTier === 'number' && Number.isFinite(forcedTier)) {
          activeTierCfg = getAdaptiveQualityConfig(forcedTier);
        } else {
          adaptiveQualityRef.current = stepAdaptiveQuality(
            adaptiveQualityRef.current,
            p95Ms,
            sampleWindowMs,
          );
          activeTierCfg = getAdaptiveQualityConfig(adaptiveQualityRef.current.tier);
        }
        if (activeTierCfg.tier !== appliedQualityTierRef.current) {
          applyQualityTier(activeTierCfg);
        }

        const telemetrySnapshot = {
          fps,
          frameTimeMs: Number(avgMs.toFixed(1)),
          p95FrameTimeMs: Number(p95Ms.toFixed(1)),
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          width: renderer.domElement.clientWidth,
          height: renderer.domElement.clientHeight,
          dpr: renderer.getPixelRatio(),
          gpuRenderer,
          modeLabel: 'ULTRA' as const,
          qualityTier: activeTierCfg.tier,
          qualityLabel: activeTierCfg.label,
        };
        setTelemetry(telemetrySnapshot);
        (window as unknown as { __FORGE_PERF__?: typeof telemetrySnapshot }).__FORGE_PERF__ =
          telemetrySnapshot;
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      saveCameraState();
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      layoutMutationObserver?.disconnect();
      syncStageLayoutRef.current = null;
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('dblclick', onDoubleClick);
      renderer.domElement.removeEventListener('wheel', onWheelInterrupt);
      floorTex.dispose();
      floorReflection?.dispose();
      floorMat.dispose();
      floorMesh.geometry.dispose();
      floorMeshRef.current = null;
      shadowCatcherMat.dispose();
      shadowCatcherGeo.dispose();
      studioBackdrop?.dispose();
      fallbackBackdrop.dispose();
      slotCacheRef.current.forEach((entry) => entry.dispose());
      slotCacheRef.current.clear();
      prevResolvedRef.current = null;
      retireAnimRef.current = null;
      assembledRef.current?.dispose();
      assembledRef.current = null;
      paletteRef.current?.dispose();
      paletteRef.current = null;
      envHandleRef.current?.dispose();
      envHandleRef.current = null;
      outputPass.dispose();
      bloomPass.dispose();
      composer.dispose();
      rt.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
      rendererRef.current = null;
      composerRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      cameraFlightRef.current = null;
      sceneRef.current = null;
      interiorLightRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact]);

  useEffect(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const container = containerRef.current;
    if (compact || !camera || !controls || !container) return;
    const { w, h } = viewportSizeRef.current;
    const safe = measureSafeStageRect(container, compact, w, h);
    safeRectRef.current = safe;
    applySafeViewOffset(camera, w, h, safe, compact);
    let destination: { pos: THREE.Vector3; target: THREE.Vector3 };
    if (sceneControls.exploded) {
      assembledCameraRef.current ??= { pos: camera.position.clone(), target: controls.target.clone() };
      destination = computeFramedPose(
        controlsStateRef.current.cameraPreset,
        true,
        assembledRef.current,
        camera,
        w,
        h,
        safe,
        compact,
      );
    } else {
      const previous = assembledCameraRef.current;
      if (!previous) return;
      destination = userOrbitedRef.current
        ? previous
        : computeFramedPose(
            controlsStateRef.current.cameraPreset,
            false,
            assembledRef.current,
            camera,
            w,
            h,
            safe,
            compact,
            controlsStateRef.current.glassRemoved,
          );
      assembledCameraRef.current = null;
    }
    cameraFlightRef.current = createCameraFlight(camera.position, controls.target,
      destination.pos, destination.target, performance.now());
    needsRenderRef.current = true;
  }, [compact, sceneControls.exploded]);

  // 2a. Accent lighting toggle: zero-cost in-place emissive + interior point light update
  useEffect(() => {
    const palette = paletteRef.current;
    if (!palette) return;
    palette.accentEmissive.emissiveIntensity = sceneControls.accentLighting ? OBSIDIAN_STAGE.accentIntensity : 0.08;
    palette.pumpDisplay.emissiveIntensity = sceneControls.accentLighting ? OBSIDIAN_STAGE.pumpIntensity : 0.32;
    if (interiorLightRef.current) {
      interiorLightRef.current.intensity = sceneControls.accentLighting
        ? OBSIDIAN_STAGE.interiorIntensity : OBSIDIAN_STAGE.interiorQuietIntensity;
    }
    needsRenderRef.current = true;
  }, [sceneControls.accentLighting]);

  // 2b. Hardware assembly rebuild / incremental slot-cached swap when selected components change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const palette = paletteRef.current ??= createForgeMaterialPalette(controlsStateRef.current.accentLighting);
    const cache = slotCacheRef.current;
    const prev = prevResolvedRef.current;
    const caseKey = `${resolvedComponents.CASE?.id ?? 'default'}|${resolvedComponents.CASE?.model3d ?? ''}`;
    const prevCaseKey = prev ? `${prev.CASE?.id ?? 'default'}|${prev.CASE?.model3d ?? ''}` : null;
    const moboFormKey = String(resolvedComponents.MOTHERBOARD?.specs.formFactor ?? 'ATX');
    const prevMoboFormKey = prev ? String(prev.MOTHERBOARD?.specs.formFactor ?? 'ATX') : null;

    const makeSlotCacheKey = (cat: ComponentCategory, compId: string) =>
      `${caseKey}|${moboFormKey}|${cat}|${compId}|${cat === 'GPU' ? (resolvedComponents.PSU ? 'psu1' : 'psu0') : ''}`;

    const putCacheEntry = (key: string, entry: CachedSlotEntry, activeGroups: Set<THREE.Object3D>) => {
      if (cache.has(key)) {
        cache.delete(key);
      }
      cache.set(key, entry);
      if (cache.size > MAX_SLOT_CACHE_ENTRIES) {
        for (const [oldKey, oldEntry] of cache) {
          if (cache.size <= MAX_SLOT_CACHE_ENTRIES) break;
          if (activeGroups.has(oldEntry.group) || retireAnimRef.current?.group === oldEntry.group) {
            continue;
          }
          oldEntry.dispose();
          cache.delete(oldKey);
        }
      }
    };

    const existing = assembledRef.current;
    const canIncrementalSwap =
      Boolean(existing && prev) &&
      caseKey === prevCaseKey &&
      moboFormKey === prevMoboFormKey;

    if (canIncrementalSwap && existing && prev) {
      const changedSlots = CATEGORY_ORDER.filter(
        (cat) => cat !== 'CASE' && (prev[cat]?.id ?? null) !== (resolvedComponents[cat]?.id ?? null),
      );
      if (changedSlots.length > 0) {
        // Clear any in-flight retire animation before starting a new swap
        if (retireAnimRef.current) {
          existing.root.remove(retireAnimRef.current.group);
          retireAnimRef.current.group.position.copy(retireAnimRef.current.basePos);
          retireAnimRef.current.group.scale.setScalar(1);
          retireAnimRef.current = null;
        }

        const activeGroups = new Set<THREE.Object3D>(
          Object.values(existing.slotGroups).filter((g): g is THREE.Group => Boolean(g)),
        );

        // If PSU toggled while GPU is installed, GPU power cable needs refreshing too
        const slotsToRefresh = new Set<ComponentCategory>(changedSlots);
        if (slotsToRefresh.has('PSU') && resolvedComponents.GPU) {
          slotsToRefresh.add('GPU');
        }

        for (const cat of slotsToRefresh) {
          const oldGrp = existing.slotGroups[cat];
          const oldBase = existing.basePositions.get(cat)?.clone();
          const nextComp = resolvedComponents[cat];

          if (oldGrp) {
            existing.root.remove(oldGrp);
            activeGroups.delete(oldGrp);
            // Animate outgoing component sliding away when replacing an existing part
            if (
              !reducedMotionRef.current &&
              nextComp &&
              oldBase &&
              INSTALL_TRAVEL[cat] &&
              changedSlots.includes(cat) &&
              !controlsStateRef.current.exploded
            ) {
              existing.root.add(oldGrp);
              retireAnimRef.current = {
                slot: cat,
                group: oldGrp,
                basePos: oldBase,
                startMs: performance.now(),
              };
            }
          }

          if (cat === 'GPU' && existing.gpuPowerCable) {
            existing.root.remove(existing.gpuPowerCable);
            existing.gpuPowerCable = null;
          }

          if (!nextComp) {
            delete existing.slotGroups[cat];
            existing.basePositions.delete(cat);
            continue;
          }

          const key = makeSlotCacheKey(cat, nextComp.id);
          let entry = cache.get(key);
          if (entry) {
            // LRU bump — instant O(1) cache hit (< 0.5 ms, zero geometry/material creation)
            cache.delete(key);
            cache.set(key, entry);
          } else {
            // Cold cache miss: build only this slot with minimal context, keeping all other 7 slots untouched
            const minimal = {} as Record<ComponentCategory, ComponentDto | null>;
            for (const c of CATEGORY_ORDER) minimal[c] = null;
            minimal.CASE = resolvedComponents.CASE;
            if (cat === 'MOTHERBOARD' || cat === 'MEMORY' || cat === 'STORAGE' || cat === 'GPU') {
              minimal.MOTHERBOARD = resolvedComponents.MOTHERBOARD;
            }
            if (cat === 'GPU' || cat === 'PSU') {
              minimal.PSU = resolvedComponents.PSU;
            }
            minimal[cat] = nextComp;

            const temp = buildAssembledPC(minimal, palette);
            const builtGrp = temp.slotGroups[cat];
            const builtBase = temp.basePositions.get(cat)?.clone() ?? new THREE.Vector3();
            const builtExp = temp.explodedOffsets[cat].clone();
            const builtCable = cat === 'GPU' ? temp.gpuPowerCable : null;

            if (builtGrp) {
              temp.root.remove(builtGrp);
              if (builtCable) temp.root.remove(builtCable);
              const fans = collectSubtreeFans(builtGrp, temp.spinningFans);
              const highlightMats = attachSlotHighlights(cat, builtGrp, palette);
              entry = {
                slot: cat,
                group: builtGrp,
                basePos: builtBase,
                explodedOffset: builtExp,
                fans,
                gpuPowerCable: builtCable,
                highlightMats,
                dispose: () => {
                  disposeObjectGeometries(builtGrp);
                  if (builtCable) disposeObjectGeometries(builtCable);
                  highlightMats.forEach((m) => m.dispose());
                },
              };
              putCacheEntry(key, entry, activeGroups);
            }
            temp.dispose();
          }

          if (entry) {
            entry.group.position.copy(entry.basePos);
            entry.group.scale.setScalar(1);
            existing.root.add(entry.group);
            existing.slotGroups[cat] = entry.group;
            existing.basePositions.set(cat, entry.basePos.clone());
            existing.explodedOffsets[cat] = entry.explodedOffset.clone();
            activeGroups.add(entry.group);
            if (cat === 'GPU' && entry.gpuPowerCable) {
              existing.root.add(entry.gpuPowerCable);
              existing.gpuPowerCable = entry.gpuPowerCable;
            }
          }
        }

        // Rebuild spinningFans list cleanly from active case + active slot groups
        const caseFans = existing.slotGroups.CASE
          ? collectSubtreeFans(existing.slotGroups.CASE, existing.spinningFans)
          : [];
        const nextFans: THREE.Object3D[] = [...caseFans];
        for (const cat of CATEGORY_ORDER) {
          if (cat === 'CASE') continue;
          const comp = resolvedComponents[cat];
          if (!comp) continue;
          const cached = cache.get(makeSlotCacheKey(cat, comp.id));
          if (cached) nextFans.push(...cached.fans);
        }
        existing.spinningFans.length = 0;
        existing.spinningFans.push(...nextFans);

        palette.pruneLabels(existing.root, Array.from(cache.values(), (e) => e.group));
        prevResolvedRef.current = resolvedComponents;
        needsRenderRef.current = true;
        return;
      }
      prevResolvedRef.current = resolvedComponents;
      return;
    }

    // Full assembly rebuild (initial mount or CASE / motherboard form-factor change)
    if (retireAnimRef.current && existing) {
      existing.root.remove(retireAnimRef.current.group);
      retireAnimRef.current = null;
    }
    if (existing) {
      // Detach any cached slot groups before disposing the old root so cached geometries stay intact
      const cachedGroupSet = new Set<THREE.Object3D>();
      cache.forEach((e) => {
        cachedGroupSet.add(e.group);
        if (e.gpuPowerCable) cachedGroupSet.add(e.gpuPowerCable);
      });
      for (const child of [...existing.root.children]) {
        if (cachedGroupSet.has(child)) existing.root.remove(child);
      }
      scene.remove(existing.root);
      existing.dispose();
    }

    const assembled = buildAssembledPC(resolvedComponents, palette);
    const activeGroups = new Set<THREE.Object3D>();
    for (const cat of CATEGORY_ORDER) {
      if (cat === 'CASE') continue;
      const grp = assembled.slotGroups[cat];
      const comp = resolvedComponents[cat];
      if (!grp || !comp) continue;
      const highlightMats = attachSlotHighlights(cat, grp, palette);
      activeGroups.add(grp);
      const key = makeSlotCacheKey(cat, comp.id);
      if (!cache.has(key)) {
        const cable = cat === 'GPU' ? assembled.gpuPowerCable : null;
        putCacheEntry(
          key,
          {
            slot: cat,
            group: grp,
            basePos: assembled.basePositions.get(cat)?.clone() ?? grp.position.clone(),
            explodedOffset: assembled.explodedOffsets[cat].clone(),
            fans: collectSubtreeFans(grp, assembled.spinningFans),
            gpuPowerCable: cable,
            highlightMats,
            dispose: () => {
              disposeObjectGeometries(grp);
              if (cable) disposeObjectGeometries(cable);
              highlightMats.forEach((m) => m.dispose());
            },
          },
          activeGroups,
        );
      }
    }

    palette.pruneLabels(assembled.root, Array.from(cache.values(), (e) => e.group));
    assembledRef.current = assembled;
    prevResolvedRef.current = resolvedComponents;
    scene.add(assembled.root);

    // Scale studio floor contact shadow cleanly to match the active chassis footprint (Define 7 vs Torrent).
    const caseBox = computeAssemblyBounds(assembled, 'assembled', {
      glassRemoved: controlsStateRef.current.glassRemoved,
    });
    const caseSize = caseBox.getSize(new THREE.Vector3());
    if (floorMeshRef.current) {
      const scaleX = THREE.MathUtils.clamp(caseSize.x / 0.44, 0.92, 1.42);
      const scaleZ = THREE.MathUtils.clamp(caseSize.z / 0.23, 0.92, 1.42);
      floorMeshRef.current.scale.set(scaleX, scaleZ, 1);
    }

    // Frame camera on initial assembly load and whenever the active case changes (unless user manually orbited).
    const nextCaseId = resolvedComponents.CASE?.id ?? null;
    const caseChanged = lastCaseIdRef.current !== null && lastCaseIdRef.current !== nextCaseId;
    lastCaseIdRef.current = nextCaseId;

    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const container = containerRef.current;
    if (camera && controls && container) {
      const { w, h } = viewportSizeRef.current;
      const safe = measureSafeStageRect(container, compact, w, h);
      safeRectRef.current = safe;
      applySafeViewOffset(camera, w, h, safe, compact);
      if (!hasInitialFramedRef.current) {
        hasInitialFramedRef.current = true;
        const sc = controlsStateRef.current;
        const pose = computeFramedPose(
          sc.cameraPreset,
          sc.exploded,
          assembled,
          camera,
          w,
          h,
          safe,
          compact,
          sc.glassRemoved,
        );
        camera.position.copy(pose.pos);
        controls.target.copy(pose.target);
        controls.update();
      } else if (caseChanged && !userOrbitedRef.current) {
        const sc = controlsStateRef.current;
        const pose = computeFramedPose(
          sc.cameraPreset,
          sc.exploded,
          assembled,
          camera,
          w,
          h,
          safe,
          compact,
          sc.glassRemoved,
        );
        cameraFlightRef.current = createCameraFlight(
          camera.position,
          controls.target,
          pose.pos,
          pose.target,
          performance.now(),
        );
      }
    }

    needsRenderRef.current = true;
  }, [resolvedComponents]);

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center p-6 text-center text-[16px] text-[var(--text-secondary)]">
        <div className="forge-panel max-w-md p-5">
          <p className="text-[var(--text-primary)]">{webglError}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative h-full w-full overflow-hidden select-none"
      title="Інтерактивна 3D-сцена збірки ПК (орієнтовна геометрія, не інженерна CAD/CFD симуляція)"
    >
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Інтерактивна 3D-сцена збірки ПК FORGE (орієнтовна геометрія)"
        role="img"
      />

      {/* Hover Tooltip Tag — appears strictly on direct component hover */}
      {hoveredSlot && (
        <div className="pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[color-mix(in_srgb,var(--bg-elevated)_94%,transparent)] px-3.5 py-1.5 shadow-xl backdrop-blur-md">
          <div className="flex items-center gap-2 text-[15px]">
            <span className="font-mono text-[13px] uppercase tracking-wider text-[var(--accent)]">
              {CATEGORY_META[hoveredSlot].shortUk}
            </span>
            <span className="font-medium text-[var(--text-primary)]">
              {resolvedComponents[hoveredSlot]?.name ?? `${CATEGORY_META[hoveredSlot].labelUk} не обрано`}
            </span>
            {conflictSlots.has(hoveredSlot) && (
              <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[13px] text-[var(--status-conflict)]">
                CONFLICT
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ForgeViewport3D;
