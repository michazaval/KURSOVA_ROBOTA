import * as THREE from 'three';
import type { VisualConcept } from '../types/ui';

export interface ForgeMaterialPalette {
  caseChassis: THREE.MeshStandardMaterial;
  caseTrim: THREE.MeshStandardMaterial;
  caseChrome: THREE.MeshStandardMaterial;
  caseWoodSlat: THREE.MeshStandardMaterial;
  caseGlass: THREE.MeshPhysicalMaterial;
  caseGlassBorder: THREE.MeshStandardMaterial;
  pcbMatte: THREE.MeshStandardMaterial;
  pcbSubstrate: THREE.MeshStandardMaterial;
  heatsinkDark: THREE.MeshStandardMaterial;
  heatsinkBrushed: THREE.MeshStandardMaterial;
  copperPipe: THREE.MeshStandardMaterial;
  nickelIhs: THREE.MeshStandardMaterial;
  gpuShroud: THREE.MeshStandardMaterial;
  gpuBackplate: THREE.MeshStandardMaterial;
  gpuFinStack: THREE.MeshStandardMaterial;
  ramSpread: THREE.MeshStandardMaterial;
  fanBlade: THREE.MeshStandardMaterial;
  braidedCable: THREE.MeshStandardMaterial;
  pumpDisplay: THREE.MeshStandardMaterial;
  accentEmissive: THREE.MeshStandardMaterial;
  statusEmissiveConflict: THREE.MeshStandardMaterial;
  airflowIntake: THREE.MeshBasicMaterial;
  airflowExhaust: THREE.MeshBasicMaterial;
  dispose: () => void;
}

const CONCEPT_STAGE_COLORS: Record<
  VisualConcept,
  { bg: number; cycloramaPeak: string; accent: number; rimColor: number; interiorTint: number }
> = {
  obsidian: {
    bg: 0x07070a,
    cycloramaPeak: '#161b28',
    accent: 0x7699ff,
    rimColor: 0x8aabff,
    interiorTint: 0xdbe7ff,
  },
  titanium: {
    bg: 0x0a0c0f,
    cycloramaPeak: '#1f1c16',
    accent: 0xd4a853,
    rimColor: 0xf0ca7a,
    interiorTint: 0xfff3dc,
  },
  kinetic: {
    bg: 0x05080d,
    cycloramaPeak: '#0e1d2b',
    accent: 0x38bdf8,
    rimColor: 0x5cd2ff,
    interiorTint: 0xd9f3ff,
  },
};

export function getConceptStageColors(concept: VisualConcept) {
  return CONCEPT_STAGE_COLORS[concept];
}

function createBrushedMetalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#848484';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 1) {
      const n = Math.sin(y * 0.9) * 10 + Math.cos(y * 3.1) * 7 + ((y * 53) % 15);
      const v = Math.max(85, Math.min(185, Math.floor(126 + n)));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, 512, 1);
    }
    // Fine micro-scratches for realistic anodized roughness variation
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i < 160; i += 1) {
      const y = (i * 29) % 512;
      const x = (i * 73) % 512;
      ctx.fillRect(x, y, 48 + (i % 90), 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createPcbTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0d1016';
    ctx.fillRect(0, 0, 1024, 1024);

    // Subtle diagonal precision bus traces (real high-end ATX PCB look)
    ctx.strokeStyle = 'rgba(148, 168, 200, 0.11)';
    ctx.lineWidth = 1.5;
    for (let i = 24; i < 1000; i += 18) {
      ctx.beginPath();
      ctx.moveTo(i, 20);
      ctx.lineTo(i, 420);
      ctx.lineTo(i + 34, 454);
      ctx.lineTo(i + 34, 1000);
      ctx.stroke();
    }

    // Horizontal bus traces around PCIe/M.2 lanes
    ctx.strokeStyle = 'rgba(180, 195, 220, 0.08)';
    for (let y = 520; y < 840; y += 12) {
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(640, y);
      ctx.lineTo(680, y + 28);
      ctx.lineTo(960, y + 28);
      ctx.stroke();
    }

    // Precision silkscreen border & mounting standoffs
    ctx.strokeStyle = 'rgba(244, 244, 245, 0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, 976, 976);

    const standoffs = [
      [56, 56],
      [512, 56],
      [968, 56],
      [56, 512],
      [512, 512],
      [968, 512],
      [56, 968],
      [512, 968],
      [968, 968],
    ];
    for (const [sx, sy] of standoffs) {
      ctx.beginPath();
      ctx.arc(sx, sy, 14, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(218, 185, 115, 0.45)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#07080a';
      ctx.fill();
    }

    // Micro silkscreen markings
    ctx.fillStyle = 'rgba(244, 244, 245, 0.28)';
    ctx.font = '600 22px monospace';
    ctx.fillText('FORGE // ATX-ULTRA-PCB', 56, 932);
    ctx.font = '500 15px monospace';
    ctx.fillStyle = 'rgba(244, 244, 245, 0.18)';
    ctx.fillText('PCIe 5.0 x16 · DDR5 EXPO · 18+2+1 VRM', 56, 958);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createGpuBackplateTexture(concept: VisualConcept): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#242933';
    ctx.fillRect(0, 0, 1024, 512);

    // Fine horizontal brushed grain
    for (let y = 0; y < 512; y += 2) {
      const alpha = 0.03 + ((y * 19) % 11) * 0.004;
      ctx.fillStyle = `rgba(255,255,255,${alpha})`;
      ctx.fillRect(0, y, 1024, 1);
    }

    // Diagonal machined architectural groove
    const accentHex =
      concept === 'titanium' ? '#d4a853' : concept === 'kinetic' ? '#38bdf8' : '#7699ff';
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(460, 0);
    ctx.lineTo(540, 512);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Laser-etched industrial typography
    ctx.fillStyle = 'rgba(244, 244, 245, 0.42)';
    ctx.font = '700 32px sans-serif';
    ctx.fillText('FORGE // STUDIO RTX', 48, 92);
    ctx.fillStyle = 'rgba(244, 244, 245, 0.20)';
    ctx.font = '500 16px monospace';
    ctx.fillText('CNC ANODIZED THERMAL BACKPLATE', 48, 122);

    // Precision pass-through louver fins on right side
    ctx.fillStyle = '#0d0f14';
    for (let x = 620; x < 950; x += 22) {
      ctx.fillRect(x, 76, 11, 360);
    }

    // Corner Torx fasteners
    ctx.fillStyle = '#9aa3b2';
    for (const [x, y] of [
      [34, 34],
      [990, 34],
      [34, 478],
      [990, 478],
      [440, 34],
      [440, 478],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createPumpDisplayTexture(concept: VisualConcept): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, 512, 512);

    const accent =
      concept === 'titanium' ? '#d4a853' : concept === 'kinetic' ? '#38bdf8' : '#7699ff';

    // Outer calibrated telemetry ring
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(256, 256, 206, 0, Math.PI * 2);
    ctx.stroke();

    // Active gauge arc
    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(256, 256, 206, -Math.PI * 0.75, Math.PI * 0.42);
    ctx.stroke();

    // Tick marks
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 36; i += 1) {
      const a = (i / 36) * Math.PI * 2;
      const r1 = i % 3 === 0 ? 168 : 178;
      const r2 = 188;
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(a) * r1, 256 + Math.sin(a) * r1);
      ctx.lineTo(256 + Math.cos(a) * r2, 256 + Math.sin(a) * r2);
      ctx.stroke();
    }

    // Crisp monochrome studio display readout (illustrative thermal label)
    ctx.fillStyle = '#f4f4f5';
    ctx.textAlign = 'center';
    ctx.font = '600 84px monospace';
    ctx.fillText('38°', 256, 272);
    ctx.fillStyle = accent;
    ctx.font = '600 24px monospace';
    ctx.fillText('FORGE AIO', 256, 326);
    ctx.fillStyle = 'rgba(244,244,245,0.45)';
    ctx.font = '500 18px monospace';
    ctx.fillText('ULTRA 360', 256, 178);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createBackdropTexture(concept: VisualConcept): THREE.CanvasTexture {
  const stage = CONCEPT_STAGE_COLORS[concept];
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich studio cyclorama radial glow behind the PC silhouette so dark aluminum pops dramatically
    const grad = ctx.createRadialGradient(512, 460, 40, 512, 500, 620);
    grad.addColorStop(0, stage.cycloramaPeak);
    grad.addColorStop(0.5, '#0b0d13');
    grad.addColorStop(1, '#050608');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 1024);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFloorTexture(concept: VisualConcept): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 1024, 1024);

    // Rich grounded contact shadow directly under the chassis
    const grad = ctx.createRadialGradient(512, 512, 55, 512, 512, 490);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.82)');
    grad.addColorStop(0.38, 'rgba(0, 0, 0, 0.42)');
    grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.12)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 1024);

    // Subtle specular plinth highlight + calibrated precision rings
    const lineColor =
      concept === 'titanium'
        ? 'rgba(212, 168, 83, 0.12)'
        : concept === 'kinetic'
          ? 'rgba(56, 189, 248, 0.16)'
          : 'rgba(244, 244, 245, 0.07)';

    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1;

    if (concept === 'kinetic' || concept === 'titanium') {
      const step = 32;
      for (let i = 0; i <= 1024; i += step) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 1024);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(1024, i);
        ctx.stroke();
      }
    }

    const ringColor =
      concept === 'titanium'
        ? 'rgba(212, 168, 83, 0.28)'
        : concept === 'kinetic'
          ? 'rgba(56, 189, 248, 0.30)'
          : 'rgba(118, 153, 255, 0.22)';
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(512, 512, 248, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(512, 512, 340, 0, Math.PI * 2);
    ctx.stroke();

    // Soft radial vignette mask
    ctx.globalCompositeOperation = 'destination-in';
    const mask = ctx.createRadialGradient(512, 512, 140, 512, 512, 505);
    mask.addColorStop(0, 'rgba(255,255,255,1)');
    mask.addColorStop(0.68, 'rgba(255,255,255,0.75)');
    mask.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, 1024, 1024);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export interface StudioEnvironmentHandle {
  texture: THREE.Texture;
  dispose: () => void;
}

/**
 * Procedural Multi-Softbox Cinema Studio HDRI Environment (PMREM).
 * Casts crisp architectural studio reflections across anodized aluminum,
 * nickel IHS, copper heatpipes, and physical tempered glass.
 */
export function createStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  concept: VisualConcept,
): StudioEnvironmentHandle {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0d1018);

  const stage = CONCEPT_STAGE_COLORS[concept];

  const makeSoftbox = (
    w: number,
    h: number,
    colorHex: number,
    intensity: number,
    pos: [number, number, number],
    lookAt: [number, number, number] = [0, 0, 0],
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
  };

  // Large overhead diffused studio ceiling bank
  makeSoftbox(10, 4.2, 0xffffff, 4.2, [0, 6.2, 1.8]);
  // Crisp front-left specular strip (creates signature Apple anodized edge gleam)
  makeSoftbox(2.2, 6.5, 0xeef4ff, 3.6, [-5.2, 2.2, 4.8]);
  // Broad warm-neutral fill panel
  makeSoftbox(6.0, 4.0, 0xdbe4f0, 1.9, [4.8, 1.5, 5.2]);
  // Concept-colored precision rim bank
  makeSoftbox(2.4, 6.8, stage.rimColor, 4.0, [5.8, 2.0, -2.2]);
  // Back-left hairline rim strip for tempered glass & backplate outline
  makeSoftbox(2.8, 5.6, 0xffffff, 3.4, [-4.8, 2.8, -5.0]);
  // Floor soft bounce so underside GPU fans and shroud stay legible
  makeSoftbox(9, 9, 0x3b4456, 1.1, [0, -5, 0], [0, 0, 0]);

  const envRT = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();

  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material.dispose();
    }
  });

  return {
    texture: envRT.texture,
    dispose: () => {
      envRT.dispose();
    },
  };
}

export function createForgeMaterialPalette(
  concept: VisualConcept,
  accentLighting: boolean,
): ForgeMaterialPalette {
  const stage = CONCEPT_STAGE_COLORS[concept];
  const brushedTex = createBrushedMetalTexture();
  const pcbTex = createPcbTexture();
  const gpuBackTex = createGpuBackplateTexture(concept);
  const pumpTex = createPumpDisplayTexture(concept);

  const textures = [brushedTex, pcbTex, gpuBackTex, pumpTex];

  const caseChassis = new THREE.MeshStandardMaterial({
    color: concept === 'titanium' ? 0x262a32 : 0x1e2128,
    metalness: 0.84,
    roughness: 0.3,
    roughnessMap: brushedTex,
    envMapIntensity: 1.55,
  });

  const caseTrim = new THREE.MeshStandardMaterial({
    color: concept === 'titanium' ? 0x525763 : 0x3e434f,
    metalness: 0.92,
    roughness: 0.2,
    roughnessMap: brushedTex,
    envMapIntensity: 1.85,
  });

  const caseChrome = new THREE.MeshStandardMaterial({
    color: 0xdbe2ec,
    metalness: 0.98,
    roughness: 0.12,
    envMapIntensity: 2.0,
  });

  const caseWoodSlat = new THREE.MeshStandardMaterial({
    color: concept === 'titanium' ? 0x735238 : 0x573b29,
    metalness: 0.1,
    roughness: 0.54,
    envMapIntensity: 0.95,
  });

  const caseGlass = new THREE.MeshPhysicalMaterial({
    color: 0xdce9ff,
    metalness: 0.04,
    roughness: 0.04,
    transmission: 0.85,
    transparent: true,
    opacity: 0.24,
    ior: 1.5,
    thickness: 0.008,
    reflectivity: 0.8,
    clearcoat: 0.9,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.25,
    depthWrite: false,
  });

  const caseGlassBorder = new THREE.MeshStandardMaterial({
    color: 0x0c0e13,
    metalness: 0.45,
    roughness: 0.22,
  });

  const pcbMatte = new THREE.MeshStandardMaterial({
    map: pcbTex,
    color: 0x242a36,
    metalness: 0.26,
    roughness: 0.5,
    envMapIntensity: 1.0,
  });

  const pcbSubstrate = new THREE.MeshStandardMaterial({
    color: 0x164235,
    metalness: 0.25,
    roughness: 0.4,
  });

  const heatsinkDark = new THREE.MeshStandardMaterial({
    color: 0x252a34,
    metalness: 0.88,
    roughness: 0.24,
    roughnessMap: brushedTex,
    envMapIntensity: 1.65,
  });

  const heatsinkBrushed = new THREE.MeshStandardMaterial({
    color: 0xa4acb9,
    metalness: 0.95,
    roughness: 0.18,
    roughnessMap: brushedTex,
    envMapIntensity: 1.9,
  });

  const copperPipe = new THREE.MeshStandardMaterial({
    color: 0xd98a5e,
    metalness: 0.96,
    roughness: 0.16,
    envMapIntensity: 1.85,
  });

  const nickelIhs = new THREE.MeshStandardMaterial({
    color: 0xd2d8e2,
    metalness: 0.97,
    roughness: 0.14,
    envMapIntensity: 2.0,
  });

  const gpuShroud = new THREE.MeshStandardMaterial({
    color: 0x222731,
    metalness: 0.86,
    roughness: 0.22,
    roughnessMap: brushedTex,
    envMapIntensity: 1.7,
  });

  const gpuBackplate = new THREE.MeshStandardMaterial({
    map: gpuBackTex,
    color: 0xffffff,
    metalness: 0.88,
    roughness: 0.24,
    roughnessMap: brushedTex,
    envMapIntensity: 1.65,
  });

  const gpuFinStack = new THREE.MeshStandardMaterial({
    color: 0x949ca9,
    metalness: 0.92,
    roughness: 0.25,
    envMapIntensity: 1.6,
  });

  const ramSpread = new THREE.MeshStandardMaterial({
    color: 0x2a2f3b,
    metalness: 0.9,
    roughness: 0.19,
    roughnessMap: brushedTex,
    envMapIntensity: 1.75,
  });

  const fanBlade = new THREE.MeshStandardMaterial({
    color: 0x1b1f28,
    metalness: 0.35,
    roughness: 0.36,
    envMapIntensity: 1.15,
  });

  const braidedCable = new THREE.MeshStandardMaterial({
    color: 0x1a1d26,
    metalness: 0.16,
    roughness: 0.72,
    envMapIntensity: 0.85,
  });

  const pumpDisplay = new THREE.MeshStandardMaterial({
    map: pumpTex,
    emissiveMap: pumpTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: accentLighting ? 1.15 : 0.32,
    metalness: 0.1,
    roughness: 0.12,
  });

  // Restrained emissive intensity triggers subtle physical UnrealBloomPass halo without white clipping
  const accentEmissive = new THREE.MeshStandardMaterial({
    color: stage.accent,
    emissive: new THREE.Color(stage.accent),
    emissiveIntensity: accentLighting ? 1.45 : 0.12,
    metalness: 0.2,
    roughness: 0.22,
    toneMapped: false,
  });

  const statusEmissiveConflict = new THREE.MeshStandardMaterial({
    color: 0xf87171,
    emissive: new THREE.Color(0xf87171),
    emissiveIntensity: 2.1,
    metalness: 0.2,
    roughness: 0.25,
    toneMapped: false,
  });

  const airflowIntake = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });

  const airflowExhaust = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });

  const allMaterials: THREE.Material[] = [
    caseChassis,
    caseTrim,
    caseChrome,
    caseWoodSlat,
    caseGlass,
    caseGlassBorder,
    pcbMatte,
    pcbSubstrate,
    heatsinkDark,
    heatsinkBrushed,
    copperPipe,
    nickelIhs,
    gpuShroud,
    gpuBackplate,
    gpuFinStack,
    ramSpread,
    fanBlade,
    braidedCable,
    pumpDisplay,
    accentEmissive,
    statusEmissiveConflict,
    airflowIntake,
    airflowExhaust,
  ];

  return {
    caseChassis,
    caseTrim,
    caseChrome,
    caseWoodSlat,
    caseGlass,
    caseGlassBorder,
    pcbMatte,
    pcbSubstrate,
    heatsinkDark,
    heatsinkBrushed,
    copperPipe,
    nickelIhs,
    gpuShroud,
    gpuBackplate,
    gpuFinStack,
    ramSpread,
    fanBlade,
    braidedCable,
    pumpDisplay,
    accentEmissive,
    statusEmissiveConflict,
    airflowIntake,
    airflowExhaust,
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
