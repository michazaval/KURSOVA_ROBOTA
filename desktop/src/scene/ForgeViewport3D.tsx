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
  EXPLODE_DURATION_MS,
  GLASS_CLEAR_PHASE,
  GLASS_DURATION_MS,
  INSTALL_DURATION_MS,
  INSTALL_TRAVEL,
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
  hero: { pos: [0.64, 0.43, 0.76], target: [0.0, 0.26, 0.0] },
  front: { pos: [0.8, 0.29, 0.3], target: [0.02, 0.26, 0.0] },
  interior: { pos: [0.04, 0.3, 0.64], target: [-0.04, 0.27, -0.04] },
  gpu: { pos: [0.16, 0.24, 0.45], target: [-0.02, 0.25, 0.03] },
  cpu: { pos: [0.04, 0.42, 0.43], target: [-0.06, 0.35, -0.02] },
};

const STUDIO_BACKDROP_URL = new URL('./assets/studio-cyclorama.webp', import.meta.url).href;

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
  const needsRenderRef = useRef<boolean>(true);

  const reducedMotionRef = useRef(reducedMotion);
  const controlsStateRef = useRef(sceneControls);
  const selectedSlotRef = useRef(selectedSlot);
  const hoveredSlotRef = useRef<ComponentCategory | null>(null);
  const conflictSlotsRef = useRef<Set<ComponentCategory>>(new Set());
  const installAnimRef = useRef<{ slot: ComponentCategory; startMs: number } | null>(null);
  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);
  const targetCamLookRef = useRef<THREE.Vector3 | null>(null);
  const assembledCameraRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const explodeProgressRef = useRef(sceneControls.exploded ? 1 : 0);
  const glassProgressRef = useRef(sceneControls.glassRemoved ? 1 : 0);

  reducedMotionRef.current = reducedMotion;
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
  }, [sceneControls, selectedSlot, conflictSlots, reducedMotion]);

  useEffect(() => {
    if (cameraPresetVersion === handledPresetVersionRef.current) return;
    handledPresetVersionRef.current = cameraPresetVersion;
    const preset = CAMERA_PRESETS[sceneControls.cameraPreset];
    targetCamPosRef.current = new THREE.Vector3(...preset.pos);
    targetCamLookRef.current = new THREE.Vector3(...preset.target);
    needsRenderRef.current = true;
    if (reducedMotionRef.current && cameraRef.current && controlsRef.current) {
      cameraRef.current.position.copy(targetCamPosRef.current);
      controlsRef.current.target.copy(targetCamLookRef.current);
      controlsRef.current.update();
      targetCamPosRef.current = null;
      targetCamLookRef.current = null;
    }
  }, [cameraPresetVersion, sceneControls.cameraPreset]);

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
    renderer.toneMappingExposure = 1.14;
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
      texture.offset.set((1 - scaleX) * 0.5, 0); // Keep the photographic floor visible in wide windows.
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
      0.10,
      0.38,
      1.28,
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
    controls.maxDistance = 1.65;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minPolarAngle = 0.16;
    controls.enablePan = false;
    controls.update();
    controlsRef.current = controls;

    const saveCameraState = () => {
      savedCameraRef.current = {
        pos: [camera.position.x, camera.position.y, camera.position.z],
        target: [controls.target.x, controls.target.y, controls.target.z],
      };
    };

    const onControlStart = () => {
      targetCamPosRef.current = null;
      targetCamLookRef.current = null;
      needsRenderRef.current = true;
    };
    const onControlChange = () => {
      needsRenderRef.current = true;
      saveCameraState();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    // Cinema 4-Point Studio Rig
    const hemi = new THREE.HemisphereLight(0xf3eee8, 0x383036, 0.82);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1de, 1.55);
    keyLight.position.set(1.4, 2.8, 1.7);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 7;
    keyLight.shadow.camera.left = -0.85;
    keyLight.shadow.camera.right = 0.85;
    keyLight.shadow.camera.top = 0.85;
    keyLight.shadow.camera.bottom = -0.85;
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.normalBias = 0.01;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe7edf6, 0.84);
    fillLight.position.set(-1.9, 1.2, 1.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(OBSIDIAN_STAGE.rimColor, 1.34);
    rimLight.position.set(1.3, 1.1, -1.7);
    scene.add(rimLight);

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
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 1.85), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0.001;
    floorMesh.renderOrder = -1;
    scene.add(floorMesh);
    const floorReflection = compact ? null : createStudioReflection(floorMesh);
    if (floorReflection) scene.add(floorReflection.mesh);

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

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 100);
        const h = Math.max(Math.floor(entry.contentRect.height), 100);
        camera.aspect = w / h;
        if (studioBackdrop && scene.background === studioBackdrop) fitBackdrop(studioBackdrop);
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        composer.setSize(w, h);
        needsRenderRef.current = true;
      }
    });
    resizeObserver.observe(container);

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
      if (isReduced && !needsRenderRef.current && !targetCamPosRef.current) {
        return;
      }

      // Ignore tab-sleep pauses (>2s) while honestly recording slow low-end / software GPU frames
      if (rawFrameMs > 0 && rawFrameMs <= 2000) {
        frameTimeWindow.push(rawFrameMs);
        if (frameTimeWindow.length > 60) frameTimeWindow.shift();
      }

      if (targetCamPosRef.current && targetCamLookRef.current) {
        const alpha = isReduced ? 1 : 1 - Math.exp(-dt * 5.8);
        camera.position.lerp(targetCamPosRef.current, alpha);
        controls.target.lerp(targetCamLookRef.current, alpha);
        if (camera.position.distanceTo(targetCamPosRef.current) < 0.004) {
          camera.position.copy(targetCamPosRef.current);
          controls.target.copy(targetCamLookRef.current);
          targetCamPosRef.current = null;
          targetCamLookRef.current = null;
        }
        saveCameraState();
      }

      controls.enableDamping = !isReduced;
      controls.update();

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
          travelFraction = 1 - stagePhase(now - install.startMs, 0, INSTALL_DURATION_MS);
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
          const y = base.y + exp.y * parts;
          let z = base.z + exp.z * parts;
          const travel = cat === install?.slot ? INSTALL_TRAVEL[cat] : undefined;
          if (travel) {
            x += travel[0] * travelFraction;
            z += travel[1] * travelFraction;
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
      sceneRef.current = null;
      interiorLightRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact]);

  useEffect(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (compact || !camera || !controls) return;
    if (sceneControls.exploded) {
      assembledCameraRef.current ??= { pos: camera.position.clone(), target: controls.target.clone() };
      targetCamPosRef.current = new THREE.Vector3(0.78, 0.59, 1.3);
      targetCamLookRef.current = new THREE.Vector3(0, 0.28, 0.07);
    } else {
      const previous = assembledCameraRef.current;
      if (!previous) return;
      targetCamPosRef.current = previous.pos;
      targetCamLookRef.current = previous.target;
      assembledCameraRef.current = null;
    }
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
