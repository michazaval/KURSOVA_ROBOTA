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
  EXPLODE_DURATION_MS,
  GLASS_CLEAR_PHASE,
  GLASS_DURATION_MS,
  INSTALL_DURATION_MS,
  INSTALL_TRAVEL,
  installSeatFraction,
  STUDIO_INTRO_DURATION_MS,
  STUDIO_INTRO_FRAME,
  STUDIO_OVERLAY_ATTR,
  STUDIO_OVERLAY_ROLE,
  stagePhase,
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
      const progress = immediate ? 1 : stagePhase(now - startMs, 0, durationMs);
      outputTarget.lerpVectors(previousTarget, nextTarget, progress);
      orbit.set(
        THREE.MathUtils.lerp(start.radius, end.radius, progress),
        THREE.MathUtils.lerp(start.phi, end.phi, progress),
        start.theta + angle * progress,
      );
      outputPosition.setFromSpherical(orbit).add(outputTarget);
      return progress === 1;
    },
  };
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
      renderer.toneMappingExposure = STUDIO_EXPOSURE;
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

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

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

      if (isReduced || sc.exploded || explodeProgressRef.current > 0) installAnimRef.current = null;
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
          const offsetFromTarget = endPosition.clone().sub(endTarget);
          camera.position.copy(endTarget).addScaledVector(offsetFromTarget, 1.18).add(new THREE.Vector3(0.08, 0.05, 0));
          cameraFlightRef.current = createCameraFlight(camera.position, controls.target,
            endPosition, endTarget, now, STUDIO_INTRO_DURATION_MS);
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
          renderer.toneMappingExposure = STUDIO_EXPOSURE;
        } else {
          const light = stagePhase(now - introStartedAt, 0, STUDIO_INTRO_DURATION_MS * 0.87);
          renderer.toneMappingExposure = THREE.MathUtils.lerp(0.46, STUDIO_EXPOSURE, light);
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
        if (previousExplode !== explodePlayhead || previousGlass !== glassProgressRef.current || install) {
          floorReflection?.invalidate();
        }
        let travelFraction = 0;
        if (install) {
          travelFraction = installSeatFraction(now - install.startMs);
          if (travelFraction === 0) installAnimRef.current = null;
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
          const travel = cat === install?.slot ? INSTALL_TRAVEL[cat] : undefined;
          if (travel) {
            x += travel[0] * travelFraction;
            z += travel[1] * travelFraction;
            if (cat === 'GPU' && install) {
              const alignment = 1 - stagePhase(now - install.startMs, 0, INSTALL_DURATION_MS * 0.36);
              x += 0.012 * alignment;
              y += 0.006 * alignment;
            }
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
        lastTelemetryEmit = now;
        const avgMs =
          frameTimeWindow.reduce((sum, v) => sum + v, 0) / frameTimeWindow.length;
        const sorted = [...frameTimeWindow].sort((a, b) => a - b);
        const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
        const fps = avgMs > 0 ? Math.min(Math.round(1000 / avgMs), 240) : 60;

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
      floorTex.dispose();
      floorReflection?.dispose();
      floorMat.dispose();
      floorMesh.geometry.dispose();
      floorMeshRef.current = null;
      shadowCatcherMat.dispose();
      shadowCatcherGeo.dispose();
      studioBackdrop?.dispose();
      fallbackBackdrop.dispose();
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

  // 2b. Hardware assembly rebuild when selected components change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (assembledRef.current) {
      scene.remove(assembledRef.current.root);
      assembledRef.current.dispose();
    }
    // Keep procedural finishes on the GPU between catalog picks. Only a printed label
    // that no longer appears in the rebuilt assembly should release its texture.
    const palette = paletteRef.current ??= createForgeMaterialPalette(controlsStateRef.current.accentLighting);
    const assembled = buildAssembledPC(resolvedComponents, palette);
    palette.pruneLabels(assembled.root);

    const clonedForCleanup: THREE.MeshStandardMaterial[] = [];
    for (const cat of CATEGORY_ORDER) {
      if (cat === 'CASE') continue;
      const grp = assembled.slotGroups[cat];
      if (!grp) continue;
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
          clonedForCleanup.push(cloned);
        }
        child.material = cloned;
      });
      grp.userData.highlightMats = slotHighlights;
    }

    assembledRef.current = assembled;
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

    return () => {
      clonedForCleanup.forEach((m) => m.dispose());
    };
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
