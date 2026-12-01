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
  getConceptStageColors,
  type ForgeMaterialPalette,
  type StudioEnvironmentHandle,
} from './materials';
import { buildAssembledPC, type AssembledPCResult } from './components3d';

interface ForgeViewport3DProps {
  compact?: boolean;
  onSlotPicked?: (slot: ComponentCategory) => void;
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  hero: { pos: [0.64, 0.44, 0.76], target: [0.0, 0.27, 0.0] },
  front: { pos: [0.8, 0.29, 0.3], target: [0.02, 0.26, 0.0] },
  interior: { pos: [0.04, 0.3, 0.64], target: [-0.04, 0.27, -0.04] },
  gpu: { pos: [0.16, 0.24, 0.45], target: [-0.02, 0.25, 0.03] },
  cpu: { pos: [0.04, 0.42, 0.43], target: [-0.06, 0.35, -0.02] },
};

export const ForgeViewport3D: React.FC<ForgeViewport3DProps> = ({
  compact = false,
  onSlotPicked,
}) => {
  const {
    build,
    catalog,
    validation,
    concept,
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
  const [cameraAngles, setCameraAngles] = useState<{ az: number; el: number }>(() => ({
    az: savedCameraRef.current?.azimuthDeg ?? 41,
    el: savedCameraRef.current?.elevationDeg ?? 19,
  }));
  // Track already-handled cameraPresetVersion on mount so switching Studio <-> Workspace
  // restores savedCameraRef manual orbit instead of snapping back to an old preset!
  const handledPresetVersionRef = useRef<number>(cameraPresetVersion);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const paletteRef = useRef<ForgeMaterialPalette | null>(null);
  const envHandleRef = useRef<StudioEnvironmentHandle | null>(null);
  const assembledRef = useRef<AssembledPCResult | null>(null);
  const floorMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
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
  const explodeProgressRef = useRef(sceneControls.exploded ? 1 : 0);
  const glassProgressRef = useRef(sceneControls.glassRemoved || sceneControls.exploded ? 1 : 0);
  const conceptRef = useRef(concept);

  reducedMotionRef.current = reducedMotion;
  controlsStateRef.current = sceneControls;
  selectedSlotRef.current = selectedSlot;
  conceptRef.current = concept;

  const conflictSlots = useMemo(() => {
    const set = new Set<ComponentCategory>();
    for (const issue of validation.issues) {
      if (issue.severity === 'CONFLICT') {
        issue.affectedSlots.forEach((s) => set.add(s));
      }
    }
    return set;
  }, [validation.issues]);
  conflictSlotsRef.current = conflictSlots;

  const resolvedComponents = useMemo(() => {
    const map = {} as Record<ComponentCategory, ComponentDto | null>;
    for (const cat of CATEGORY_ORDER) {
      const id = build.slots[cat];
      map[cat] = id ? (catalog.find((c) => c.id === id) ?? null) : null;
    }
    return map;
  }, [build.slots, catalog]);

  // Mark scene dirty whenever controls/selection/conflicts change (critical for on-demand Reduced Motion)
  useEffect(() => {
    needsRenderRef.current = true;
  }, [sceneControls, selectedSlot, conflictSlots, reducedMotion, concept]);

  // Trigger camera transition ONLY when cameraPresetVersion advances after mount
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
    if (lastInstalledSlot && !reducedMotionRef.current) {
      installAnimRef.current = {
        slot: lastInstalledSlot.slot,
        startMs: performance.now(),
      };
      needsRenderRef.current = true;
    }
  }, [lastInstalledSlot]);

  // 1. Initialize Ultra WebGL2 Renderer + 4x MSAA EffectComposer + Subtle Physical Bloom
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
    // Keep CSS dimensions fluid 100% so window resizes never clip canvas or break raycasting
    renderer.setSize(initW, initH, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.24;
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
    const stage = getConceptStageColors(concept);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(compact ? 38 : 34, initW / initH, 0.04, 18);
    const restored = savedCameraRef.current;
    const initialPreset = CAMERA_PRESETS[controlsStateRef.current.cameraPreset];
    if (restored) {
      camera.position.set(...restored.pos);
    } else {
      camera.position.set(...initialPreset.pos);
    }
    cameraRef.current = camera;

    // WebGL2 native 4x MSAA HalfFloat render target + restrained studio UnrealBloomPass
    const rt = new THREE.WebGLRenderTarget(initW * dpr, initH * dpr, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const composer = new EffectComposer(renderer, rt);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(initW * dpr, initH * dpr),
      0.22,
      0.42,
      1.15,
    );
    const outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    composer.setPixelRatio(dpr);
    composer.setSize(initW, initH);
    composerRef.current = composer;

    const controls = new OrbitControls(camera, renderer.domElement);
    if (restored) {
      controls.target.set(...restored.target);
    } else {
      controls.target.set(...initialPreset.target);
    }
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
      const az = Math.round((controls.getAzimuthalAngle() * 180) / Math.PI);
      const el = Math.round(90 - (controls.getPolarAngle() * 180) / Math.PI);
      savedCameraRef.current = {
        pos: [camera.position.x, camera.position.y, camera.position.z],
        target: [controls.target.x, controls.target.y, controls.target.z],
        azimuthDeg: az,
        elevationDeg: el,
      };
      if (conceptRef.current === 'kinetic' && !compact) {
        setCameraAngles((prev) => (prev.az === az && prev.el === el ? prev : { az, el }));
      }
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

    // Cinema 4-Point Studio Rig + Soft Interior Showcase Light
    const hemi = new THREE.HemisphereLight(0xeef4ff, 0x151822, 0.6);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffcf7, 2.8);
    keyLight.position.set(1.6, 2.5, 1.9);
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

    const fillLight = new THREE.DirectionalLight(0xdbe6f5, 1.15);
    fillLight.position.set(-1.9, 1.2, 1.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(stage.rimColor, 2.1);
    rimLight.position.set(1.3, 1.1, -1.7);
    scene.add(rimLight);
    rimLightRef.current = rimLight;

    const interiorLight = new THREE.PointLight(stage.interiorTint, 0.55, 1.35, 1.3);
    interiorLight.position.set(0.02, 0.43, 0.28);
    scene.add(interiorLight);
    interiorLightRef.current = interiorLight;

    // Studio floor plinth & contact shadow (texture populated cleanly in concept effect)
    const floorMat = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
    });
    floorMatRef.current = floorMat;
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 1.85), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0.001;
    scene.add(floorMesh);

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

      const hits = raycaster.intersectObjects(assembled.root.children, true);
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
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        // EffectComposer.setSize automatically scales every pass (including UnrealBloomPass) by dpr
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

      // On-demand rendering under Reduced Motion: skip idle frames without degrading Ultra fidelity
      if (isReduced && !needsRenderRef.current && !targetCamPosRef.current) {
        return;
      }

      // Clamp background-tab wakeup spikes (> 250 ms) out of telemetry averages
      if (rawFrameMs > 0 && rawFrameMs <= 250) {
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
        if (!isReduced) {
          for (const fan of assembled.spinningFans) {
            fan.rotation.z -= dt * 5.6;
          }
        }

        const targetExplode = sc.exploded ? 1 : 0;
        const targetGlass = sc.glassRemoved || sc.exploded ? 1 : 0;
        const lerpRate = isReduced ? 1 : 1 - Math.exp(-dt * 7.5);
        explodeProgressRef.current += (targetExplode - explodeProgressRef.current) * lerpRate;
        glassProgressRef.current += (targetGlass - glassProgressRef.current) * lerpRate;

        if (assembled.glassPanel) {
          assembled.glassPanel.position.z = glassProgressRef.current * 0.34;
          assembled.glassPanel.visible = glassProgressRef.current < 0.96;
        }

        const installAnim = installAnimRef.current;
        for (const cat of CATEGORY_ORDER) {
          const grp = assembled.slotGroups[cat];
          const base = assembled.basePositions.get(cat);
          if (!grp || !base) continue;

          const exp = assembled.explodedOffsets[cat];
          let x = base.x + exp.x * explodeProgressRef.current;
          let y = base.y + exp.y * explodeProgressRef.current;
          let z = base.z + exp.z * explodeProgressRef.current;

          if (installAnim && installAnim.slot === cat && !isReduced) {
            const t = Math.min((now - installAnim.startMs) / 540, 1);
            const eased = 1 - Math.pow(1 - t, 3);
            const inv = 1 - eased;
            if (cat === 'CPU' || cat === 'RAM') {
              y += inv * 0.085;
              z += inv * 0.06;
            } else if (cat !== 'CASE') {
              z += inv * 0.16;
            }
            if (t >= 1) {
              installAnimRef.current = null;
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
            const pulse = isReduced ? 0.5 : 0.35 + 0.25 * Math.sin(now * 0.006);
            for (const mat of highlightMats) {
              if (isConflict && cat !== 'CASE') {
                mat.emissive.setHex(0xf87171);
                mat.emissiveIntensity = pulse;
              } else if (isHovered && cat !== 'CASE') {
                mat.emissive.setHex(getConceptStageColors(conceptRef.current).accent);
                mat.emissiveIntensity = 0.24;
              } else if (isSelected && cat !== 'CASE') {
                mat.emissive.setHex(getConceptStageColors(conceptRef.current).accent);
                mat.emissiveIntensity = 0.12;
              } else {
                mat.emissive.setHex(0x000000);
                mat.emissiveIntensity = 0;
              }
            }
          }
        }

        assembled.airflowGroup.visible = sc.showAirflow;
      }

      renderer.info.reset();
      composer.render();
      needsRenderRef.current = false;

      // Emit telemetry into isolated TelemetryContext ONLY in Studio mode (never causes Workspace re-renders)
      if (!compact && now - lastTelemetryEmit >= 500 && frameTimeWindow.length >= 4) {
        lastTelemetryEmit = now;
        const avgMs =
          frameTimeWindow.reduce((sum, v) => sum + v, 0) / frameTimeWindow.length;
        const sorted = [...frameTimeWindow].sort((a, b) => a - b);
        const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
        const fps = avgMs > 0 ? Math.min(Math.round(1000 / avgMs), 240) : 60;

        setTelemetry({
          fps,
          frameTimeMs: Number(avgMs.toFixed(1)),
          p95FrameTimeMs: Number(p95Ms.toFixed(1)),
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          width: renderer.domElement.clientWidth,
          height: renderer.domElement.clientHeight,
          dpr: renderer.getPixelRatio(),
          gpuRenderer,
          modeLabel: 'ULTRA',
        });
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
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
      floorMat.map?.dispose();
      floorMat.dispose();
      floorMesh.geometry.dispose();
      if (scene.background instanceof THREE.Texture) scene.background.dispose();
      assembledRef.current?.dispose();
      paletteRef.current?.dispose();
      envHandleRef.current?.dispose();
      envHandleRef.current = null;
      outputPass.dispose();
      bloomPass.dispose();
      composer.dispose();
      rt.dispose();
      renderer.dispose();
      rendererRef.current = null;
      composerRef.current = null;
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact]);

  // 2a. Concept effect: rebuild PMREM environment, backdrop & floor ONLY when visual concept changes
  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (!scene || !renderer) return;

    const stage = getConceptStageColors(concept);
    const prevBg = scene.background;
    scene.background = createBackdropTexture(concept);
    if (prevBg instanceof THREE.Texture) prevBg.dispose();

    if (rimLightRef.current) rimLightRef.current.color.setHex(stage.rimColor);
    if (interiorLightRef.current) interiorLightRef.current.color.setHex(stage.interiorTint);

    if (floorMatRef.current) {
      floorMatRef.current.map?.dispose();
      floorMatRef.current.map = createFloorTexture(concept);
      floorMatRef.current.needsUpdate = true;
    }

    const prevEnv = envHandleRef.current;
    const nextEnv = createStudioEnvironment(renderer, concept);
    scene.environment = nextEnv.texture;
    envHandleRef.current = nextEnv;
    prevEnv?.dispose();
    needsRenderRef.current = true;
  }, [concept]);

  // 2b. Accent lighting effect: zero-cost in-place emissive update (never rebuilds PMREM or meshes!)
  useEffect(() => {
    const palette = paletteRef.current;
    if (!palette) return;
    palette.accentEmissive.emissiveIntensity = sceneControls.accentLighting ? 1.45 : 0.12;
    palette.pumpDisplay.emissiveIntensity = sceneControls.accentLighting ? 1.15 : 0.32;
    needsRenderRef.current = true;
  }, [sceneControls.accentLighting]);

  // 2c. Hardware assembly effect: rebuild meshes/materials when components or concept palette changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (assembledRef.current) {
      scene.remove(assembledRef.current.root);
      assembledRef.current.dispose();
    }
    paletteRef.current?.dispose();

    const palette = createForgeMaterialPalette(concept, controlsStateRef.current.accentLighting);
    paletteRef.current = palette;

    const assembled = buildAssembledPC(resolvedComponents, palette);

    // Clone & share one highlight material per unique primary structural material within each slot,
    // ensuring ALL 4 RAM sticks and BOTH Air Cooler towers highlight together cleanly.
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
  }, [concept, resolvedComponents]);

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center p-6 text-center text-sm text-[var(--text-secondary)]">
        <div className="forge-panel max-w-md p-5">
          <div className="font-mono text-xs uppercase tracking-widest text-[var(--accent)]">
            ULTRA 3D ENGINE
          </div>
          <p className="mt-2 text-[var(--text-primary)]">{webglError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Інтерактивна 3D-сцена збірки ПК FORGE (Ultra)"
        role="img"
      />

      {/* Kinetic Telemetry CAD Corner Reticles & Live Azimuth/Elevation Readout positioned inside unobstructed center stage */}
      {concept === 'kinetic' && !compact && (
        <div className="pointer-events-none absolute top-14 right-[340px] bottom-16 left-[256px] hidden lg:block xl:right-[384px] xl:left-[288px]">
          <div className="absolute top-0 left-0 h-5 w-5 border-t border-l border-[var(--accent)] opacity-60" />
          <div className="absolute top-0 right-0 h-5 w-5 border-t border-r border-[var(--accent)] opacity-60" />
          <div className="absolute bottom-0 left-0 h-5 w-5 border-b border-l border-[var(--accent)] opacity-60" />
          <div className="absolute bottom-0 right-0 h-5 w-5 border-b border-r border-[var(--accent)] opacity-60" />
          <div className="absolute top-1.5 right-2.5 font-mono text-[10px] tracking-[0.14em] text-[var(--accent)] opacity-85">
            AZ {cameraAngles.az}° · EL {cameraAngles.el}° · CAD
          </div>
        </div>
      )}

      {/* Mandatory Approximate 3D Geometry Badge (FR07 / docs/DESIGN.md) */}
      <div
        className={`pointer-events-none absolute ${
          compact ? 'top-2.5 left-2.5' : 'top-4 left-1/2 -translate-x-1/2'
        } flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--bg-elevated)_84%,transparent)] px-3 py-1 backdrop-blur-md`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
        <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--text-secondary)]">
          ULTRA 3D · 4× MSAA · Орієнтовна геометрія
        </span>
        {sceneControls.showAirflow && (
          <span className="border-l border-[var(--border-subtle)] pl-2 font-mono text-[10px] text-[var(--status-warning)]">
            Потоки ілюстративні (не CFD)
          </span>
        )}
      </div>

      {hoveredSlot && (
        <div className="pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[color-mix(in_srgb,var(--bg-elevated)_92%,transparent)] px-3 py-1.5 shadow-lg backdrop-blur-md">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)]">
              {CATEGORY_META[hoveredSlot].shortUk}
            </span>
            <span className="font-medium text-[var(--text-primary)]">
              {resolvedComponents[hoveredSlot]?.name ?? `${CATEGORY_META[hoveredSlot].labelUk} не обрано`}
            </span>
            {conflictSlots.has(hoveredSlot) && (
              <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] text-[var(--status-conflict)]">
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
