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
import {
  createBackdropTexture,
  createFloorTexture,
  createForgeMaterialPalette,
  createStudioEnvironment,
  getConceptStageColors,
  type ForgeMaterialPalette,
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
    setTelemetry,
  } = useForge();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredSlot, setHoveredSlot] = useState<ComponentCategory | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const paletteRef = useRef<ForgeMaterialPalette | null>(null);
  const assembledRef = useRef<AssembledPCResult | null>(null);
  const floorMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const interiorLightRef = useRef<THREE.PointLight | null>(null);

  const reducedMotionRef = useRef(reducedMotion);
  const controlsStateRef = useRef(sceneControls);
  const selectedSlotRef = useRef(selectedSlot);
  const hoveredSlotRef = useRef<ComponentCategory | null>(null);
  const conflictSlotsRef = useRef<Set<ComponentCategory>>(new Set());
  const installAnimRef = useRef<{ slot: ComponentCategory; startMs: number } | null>(null);
  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);
  const targetCamLookRef = useRef<THREE.Vector3 | null>(null);
  const explodeProgressRef = useRef(0);
  const glassProgressRef = useRef(0);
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

  useEffect(() => {
    const preset = CAMERA_PRESETS[sceneControls.cameraPreset];
    targetCamPosRef.current = new THREE.Vector3(...preset.pos);
    targetCamLookRef.current = new THREE.Vector3(...preset.target);
    if (reducedMotionRef.current && cameraRef.current && controlsRef.current) {
      cameraRef.current.position.copy(targetCamPosRef.current);
      controlsRef.current.target.copy(targetCamLookRef.current);
      controlsRef.current.update();
      targetCamPosRef.current = null;
      targetCamLookRef.current = null;
    }
  }, [sceneControls.cameraPreset]);

  useEffect(() => {
    if (lastInstalledSlot && !reducedMotionRef.current) {
      installAnimRef.current = {
        slot: lastInstalledSlot.slot,
        startMs: performance.now(),
      };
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
    renderer.setSize(initW, initH);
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
    scene.background = createBackdropTexture(concept);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(compact ? 38 : 34, initW / initH, 0.04, 18);
    const initialPreset = CAMERA_PRESETS[controlsStateRef.current.cameraPreset];
    camera.position.set(...initialPreset.pos);
    cameraRef.current = camera;

    // WebGL2 native 4x MSAA HalfFloat render target + restrained studio UnrealBloomPass
    const rt = new THREE.WebGLRenderTarget(initW * dpr, initH * dpr, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(dpr);
    composer.setSize(initW, initH);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.22, 0.42, 1.15);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
    composerRef.current = composer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPreset.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 0.34;
    controls.maxDistance = 1.65;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minPolarAngle = 0.16;
    controls.enablePan = false;
    controls.update();
    controlsRef.current = controls;

    const onControlStart = () => {
      targetCamPosRef.current = null;
      targetCamLookRef.current = null;
    };
    controls.addEventListener('start', onControlStart);

    // Cinema 4-Point Studio Rig + Interior Hardware Showcase Light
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

    // Dedicated interior key light positioned softly to illuminate VRM, GPU & AIO without specular glare
    const interiorLight = new THREE.PointLight(stage.interiorTint, 0.55, 1.35, 1.3);
    interiorLight.position.set(0.02, 0.43, 0.28);
    scene.add(interiorLight);
    interiorLightRef.current = interiorLight;

    // Studio floor plinth & contact shadow
    const floorTex = createFloorTexture(concept);
    const floorMat = new THREE.MeshBasicMaterial({
      map: floorTex,
      transparent: true,
      depthWrite: false,
    });
    floorMatRef.current = floorMat;
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 1.85), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0.001;
    scene.add(floorMesh);

    // Raycaster for hover & click component picking
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const pickSlotAtClientPos = (clientX: number, clientY: number): ComponentCategory | null => {
      const assembled = assembledRef.current;
      if (!assembled) return null;
      const rect = renderer.domElement.getBoundingClientRect();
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
      hoveredSlotRef.current = slot;
      setHoveredSlot(slot);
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
      }
    };

    const onPointerLeave = () => {
      hoveredSlotRef.current = null;
      setHoveredSlot(null);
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
        composer.setSize(w, h);
        bloomPass.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let lastFrameTime = performance.now();
    const frameTimeWindow: number[] = [];
    let lastTelemetryEmit = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
      const frameMs = now - lastFrameTime;
      lastFrameTime = now;

      frameTimeWindow.push(frameMs);
      if (frameTimeWindow.length > 60) frameTimeWindow.shift();

      const isReduced = reducedMotionRef.current;
      const sc = controlsStateRef.current;
      const assembled = assembledRef.current;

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

          grp.traverse((child) => {
            if (!(child instanceof THREE.Mesh) || !child.userData.highlightMat) return;
            const mat = child.material;
            if (!(mat instanceof THREE.MeshStandardMaterial)) return;

            const pulse = isReduced ? 0.5 : 0.35 + 0.25 * Math.sin(now * 0.006);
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
          });
        }

        assembled.airflowGroup.visible = sc.showAirflow;
      }

      renderer.info.reset();
      composer.render();

      if (now - lastTelemetryEmit >= 500 && frameTimeWindow.length >= 4) {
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
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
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
      if (scene.environment) scene.environment.dispose();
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

  // 2. Rebuild studio backdrop, PMREM environment, PBR materials & assembled PC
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

    const prevEnv = scene.environment;
    scene.environment = createStudioEnvironment(renderer, concept);
    prevEnv?.dispose();

    if (assembledRef.current) {
      scene.remove(assembledRef.current.root);
      assembledRef.current.dispose();
    }
    paletteRef.current?.dispose();

    const palette = createForgeMaterialPalette(concept, sceneControls.accentLighting);
    paletteRef.current = palette;

    const assembled = buildAssembledPC(resolvedComponents, palette);

    for (const cat of CATEGORY_ORDER) {
      if (cat === 'CASE') continue;
      const grp = assembled.slotGroups[cat];
      if (!grp) continue;
      let cloned = false;
      grp.traverse((child) => {
        if (
          !cloned &&
          child instanceof THREE.Mesh &&
          child.material instanceof THREE.MeshStandardMaterial &&
          child.material !== palette.accentEmissive &&
          child.material !== palette.pumpDisplay
        ) {
          child.material = child.material.clone();
          child.userData.highlightMat = true;
          cloned = true;
        }
      });
    }

    assembledRef.current = assembled;
    scene.add(assembled.root);

    return () => {
      assembled.root.traverse((child) => {
        if (child instanceof THREE.Mesh && child.userData.highlightMat) {
          (child.material as THREE.Material).dispose();
        }
      });
    };
  }, [concept, resolvedComponents, sceneControls.accentLighting]);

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

      {concept === 'kinetic' && !compact && (
        <div className="pointer-events-none absolute inset-4 opacity-45">
          <div className="absolute top-0 left-0 h-5 w-5 border-t border-l border-[var(--accent)]" />
          <div className="absolute top-0 right-0 h-5 w-5 border-t border-r border-[var(--accent)]" />
          <div className="absolute bottom-0 left-0 h-5 w-5 border-b border-l border-[var(--accent)]" />
          <div className="absolute bottom-0 right-0 h-5 w-5 border-b border-r border-[var(--accent)]" />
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
