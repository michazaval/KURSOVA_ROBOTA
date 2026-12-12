import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  applySafeViewOffset,
  computeAssemblyBounds,
  computeFramedPose,
  measureSafeStageRect,
} from '../scene/ForgeViewport3D';
import { STUDIO_OVERLAY_ATTR, STUDIO_OVERLAY_ROLE } from '../scene/studioMotion';
import type { AssembledPCResult } from '../scene/components3d';
import { CATEGORY_ORDER } from '../types/domain';
import type { ComponentCategory } from '../types/domain';
import { ForgeProvider } from '../store/useForgeStore';
import { StudioView } from '../components/StudioView';
import { createMockJavaBridge } from './testFixtures';

vi.mock('../scene/ForgeViewport3D', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../scene/ForgeViewport3D')>();
  return {
    ...actual,
    default: () => <div data-testid="mock-viewport-3d" />,
    ForgeViewport3D: () => <div data-testid="mock-viewport-3d" />,
  };
});

function mockRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function buildMockStageDom(
  fullW: number,
  fullH: number,
  opts: { leftW: number; rightW: number | null; dockH: number },
) {
  const main = document.createElement('main');
  const container = document.createElement('div');
  container.getBoundingClientRect = () => mockRect(0, 56, fullW, fullH);
  main.appendChild(container);

  const left = document.createElement('aside');
  left.setAttribute(STUDIO_OVERLAY_ATTR, STUDIO_OVERLAY_ROLE.leftRail);
  left.setAttribute('aria-label', 'Renamed Left Panel'); // Proves aria-label text is irrelevant
  left.getBoundingClientRect = () => mockRect(16, 72, opts.leftW, fullH - 32);
  main.appendChild(left);

  if (opts.rightW !== null) {
    const right = document.createElement('aside');
    right.setAttribute(STUDIO_OVERLAY_ATTR, STUDIO_OVERLAY_ROLE.rightInspector);
    right.setAttribute('aria-label', 'Renamed Right Panel');
    right.getBoundingClientRect = () =>
      mockRect(fullW - 16 - opts.rightW!, 72, opts.rightW!, fullH - 32);
    main.appendChild(right);
  }

  const dock = document.createElement('div');
  dock.setAttribute(STUDIO_OVERLAY_ATTR, STUDIO_OVERLAY_ROLE.bottomDock);
  dock.setAttribute('aria-label', 'Renamed Dock');
  dock.getBoundingClientRect = () => mockRect(200, 56 + fullH - 16 - opts.dockH, 500, opts.dockH);
  main.appendChild(dock);

  return container;
}

function buildMockTorrentAssembly(): AssembledPCResult {
  // Fractal Design Torrent physical dimensions: 544 mm (X) x 530 mm (Y) x 242 mm (Z)
  const root = new THREE.Group();
  const caseGroup = new THREE.Group();
  const boxGeo = new THREE.BoxGeometry(0.544, 0.53, 0.242);
  const mesh = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial());
  mesh.position.set(0, 0.265, 0);
  caseGroup.add(mesh);
  root.add(caseGroup);

  const slotGroups: Partial<Record<ComponentCategory, THREE.Group>> = { CASE: caseGroup };
  const basePositions = new Map<ComponentCategory, THREE.Vector3>([
    ['CASE', new THREE.Vector3(0, 0, 0)],
  ]);
  const explodedOffsets = Object.fromEntries(
    CATEGORY_ORDER.map((c) => [c, new THREE.Vector3(0, 0, 0)]),
  ) as Record<ComponentCategory, THREE.Vector3>;

  return {
    root,
    slotGroups,
    basePositions,
    explodedOffsets,
    glassPanel: null,
    gpuPowerCable: null,
    spinningFans: [],
    dispose: () => {
      boxGeo.dispose();
      (mesh.material as THREE.Material).dispose();
    },
  };
}

describe('Studio stage safe-area selectors and bounding-box framing (#118)', () => {
  afterEach(() => {
    cleanup();
  });
  it('measures safe stage rect via shared data-studio-overlay attributes regardless of aria-label changes', () => {
    const container1440 = buildMockStageDom(1440, 844, { leftW: 332, rightW: 376, dockH: 48 });
    const safe1440 = measureSafeStageRect(container1440, false, 1440, 844);
    expect(safe1440.left).toBe(332 + 16 + 24);
    expect(safe1440.right).toBe(1440 - 376 - 16 - 24);
    expect(safe1440.bottom).toBe(844 - 48 - 16 - 14);
    expect(safe1440.centerX).toBeLessThan(720); // Shifted left because right inspector is wider than left rail

    // Closing the right inspector expands the clear stage to the right
    const containerNoRight = buildMockStageDom(1440, 844, { leftW: 332, rightW: null, dockH: 48 });
    const safeNoRight = measureSafeStageRect(containerNoRight, false, 1440, 844);
    expect(safeNoRight.width).toBeGreaterThan(safe1440.width + 300);

    // Compact preview ignores overlays completely
    const safeCompact = measureSafeStageRect(container1440, true, 320, 180);
    expect(safeCompact).toEqual({
      left: 0,
      right: 320,
      top: 0,
      bottom: 180,
      width: 320,
      height: 180,
      centerX: 160,
      centerY: 90,
    });
  });

  it('frames all 8 corners of a Torrent (544x242x530) chassis strictly inside the safe stage on 1440 and 1024', () => {
    const assembly = buildMockTorrentAssembly();
    try {
      for (const cfg of [
        { w: 1440, h: 844, leftW: 332, rightW: 376, dockH: 48 },
        { w: 1024, h: 664, leftW: 300, rightW: 328, dockH: 48 },
      ]) {
        const container = buildMockStageDom(cfg.w, cfg.h, cfg);
        const safe = measureSafeStageRect(container, false, cfg.w, cfg.h);
        const camera = new THREE.PerspectiveCamera(34, cfg.w / cfg.h, 0.04, 18);
        applySafeViewOffset(camera, cfg.w, cfg.h, safe, false);

        for (const preset of ['hero', 'front'] as const) {
          const pose = computeFramedPose(preset, false, assembly, camera, cfg.w, cfg.h, safe, false);
          camera.position.copy(pose.pos);
          camera.lookAt(pose.target);
          camera.updateMatrixWorld(true);

          const corners = [
            new THREE.Vector3(-0.272, 0, -0.121),
            new THREE.Vector3(-0.272, 0, 0.121),
            new THREE.Vector3(-0.272, 0.53, -0.121),
            new THREE.Vector3(-0.272, 0.53, 0.121),
            new THREE.Vector3(0.272, 0, -0.121),
            new THREE.Vector3(0.272, 0, 0.121),
            new THREE.Vector3(0.272, 0.53, -0.121),
            new THREE.Vector3(0.272, 0.53, 0.121),
          ];

          for (const corner of corners) {
            const projected = corner.clone().project(camera);
            const px = (projected.x * 0.5 + 0.5) * cfg.w;
            const py = (1 - (projected.y * 0.5 + 0.5)) * cfg.h;
            expect(px).toBeGreaterThanOrEqual(safe.left - 1);
            expect(px).toBeLessThanOrEqual(safe.right + 1);
            expect(py).toBeGreaterThanOrEqual(safe.top - 1);
            expect(py).toBeLessThanOrEqual(safe.bottom + 1);
          }
        }
      }
    } finally {
      assembly.dispose();
    }
  });

  it('excludes invisible objects and removed solid side panels from Box3 so Solid cases frame at the same scale as TG cases', () => {
    const assembly = buildMockTorrentAssembly();
    const sidePanelGroup = new THREE.Group();
    const panelGeo = new THREE.BoxGeometry(0.52, 0.48, 0.004);
    const panelMat = new THREE.MeshBasicMaterial();
    const panelMesh = new THREE.Mesh(panelGeo, panelMat);
    panelMesh.position.set(0, 0.265, 0.121);
    sidePanelGroup.add(panelMesh);
    assembly.slotGroups.CASE!.add(sidePanelGroup);
    assembly.glassPanel = sidePanelGroup;

    try {
      const container = buildMockStageDom(1440, 844, { leftW: 332, rightW: 376, dockH: 48 });
      const safe = measureSafeStageRect(container, false, 1440, 844);
      const camera = new THREE.PerspectiveCamera(34, 1440 / 844, 0.04, 18);
      applySafeViewOffset(camera, 1440, 844, safe, false);

      // Baseline: TG case with flush side panel installed
      const flushBounds = computeAssemblyBounds(assembly, 'assembled', { glassRemoved: false });
      const flushPose = computeFramedPose('hero', false, assembly, camera, 1440, 844, safe, false, false);

      // Solid case with removed side panel slid +0.34m outward and hidden (visible = false)
      sidePanelGroup.position.z = 0.34;
      sidePanelGroup.visible = false;
      const hiddenBounds = computeAssemblyBounds(assembly, 'assembled', { glassRemoved: false });
      const hiddenPose = computeFramedPose('hero', false, assembly, camera, 1440, 844, safe, false, false);

      expect(hiddenBounds.max.z).toBeCloseTo(flushBounds.max.z, 2);
      expect(hiddenPose.pos.distanceTo(hiddenPose.target)).toBeCloseTo(
        flushPose.pos.distanceTo(flushPose.target),
        2,
      );

      // Even mid-slide while visible = true, glassRemoved = true keeps Box3 tightly bound to the chassis
      sidePanelGroup.visible = true;
      sidePanelGroup.position.z = 0.22;
      const slidingBounds = computeAssemblyBounds(assembly, 'assembled', { glassRemoved: true });
      expect(slidingBounds.max.z).toBeCloseTo(flushBounds.max.z, 2);
    } finally {
      panelGeo.dispose();
      panelMat.dispose();
      assembly.dispose();
    }
  });

  it('StudioView renders all three shared data-studio-overlay markers inside <main>', async () => {
    window.forgeBridge = createMockJavaBridge({ available: true }).bridge;
    const { container, unmount } = render(
      <ForgeProvider>
        <StudioView />
      </ForgeProvider>,
    );

    try {
      await waitFor(() => {
        expect(container.querySelector('[data-testid="mock-viewport-3d"]')).toBeTruthy();
        const main = container.querySelector('main');
        expect(main).toBeTruthy();
        expect(
          main?.querySelector(`[${STUDIO_OVERLAY_ATTR}="${STUDIO_OVERLAY_ROLE.leftRail}"]`),
        ).toBeTruthy();
        expect(
          main?.querySelector(`[${STUDIO_OVERLAY_ATTR}="${STUDIO_OVERLAY_ROLE.rightInspector}"]`),
        ).toBeTruthy();
        expect(
          main?.querySelector(`[${STUDIO_OVERLAY_ATTR}="${STUDIO_OVERLAY_ROLE.bottomDock}"]`),
        ).toBeTruthy();
      });
    } finally {
      unmount();
    }
  });
});
