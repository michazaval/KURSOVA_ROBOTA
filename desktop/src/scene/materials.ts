import * as THREE from 'three';

export interface ForgeMaterialPalette {
  caseChassis: THREE.MeshStandardMaterial;
  caseTrim: THREE.MeshStandardMaterial;
  caseChrome: THREE.MeshStandardMaterial;
  caseWoodSlat: THREE.MeshStandardMaterial;
  /** Perforated steel mesh (alpha cutout); one texture tile = 12 mm, scale UVs per panel. */
  caseMesh: THREE.MeshStandardMaterial;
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
  ramDiffuse: THREE.MeshStandardMaterial;
  fanBlade: THREE.MeshStandardMaterial;
  braidedCable: THREE.MeshStandardMaterial;
  pumpDisplay: THREE.MeshStandardMaterial;
  accentEmissive: THREE.MeshStandardMaterial;
  statusEmissiveConflict: THREE.MeshStandardMaterial;
  labels: Map<string, THREE.MeshStandardMaterial>;
  pruneLabels: (root: THREE.Object3D, extraRoots?: Iterable<THREE.Object3D>) => void;
  dispose: () => void;
}

export const OBSIDIAN_STAGE = {
  bg: 0x14161b,
  cycloramaPeak: '#353a46',
  accent: 0xf5a524,
  rimColor: 0xffe4bd,
  interiorTint: 0xeef2f8,
  accentIntensity: 0.62,
  pumpIntensity: 0.72,
  interiorIntensity: 0.05,
  interiorQuietIntensity: 0.018,
} as const;

function createPerforationTexture(): THREE.CanvasTexture {
  // White = metal, black = hole; hex pattern of round holes, ~55% open area.
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#000000';
    const r = size * 0.21;
    for (const [cx, cy] of [
      [size * 0.25, size * 0.25],
      [size * 0.75, size * 0.25],
      [size * 0.5, size * 0.75],
      [0, size * 0.75],
      [size, size * 0.75],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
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

    ctx.strokeStyle = 'rgba(148, 168, 200, 0.2)';
    ctx.lineWidth = 1.5;
    for (let i = 24; i < 1000; i += 18) {
      ctx.beginPath();
      ctx.moveTo(i, 20);
      ctx.lineTo(i, 420);
      ctx.lineTo(i + 34, 454);
      ctx.lineTo(i + 34, 1000);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(180, 195, 220, 0.15)';
    for (let y = 520; y < 840; y += 12) {
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(640, y);
      ctx.lineTo(680, y + 28);
      ctx.lineTo(960, y + 28);
      ctx.stroke();
    }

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

    ctx.fillStyle = 'rgba(244, 244, 245, 0.28)';
    ctx.font = '600 22px monospace';
    ctx.fillText('FORGE // ATX-REF-PCB', 56, 932);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createGpuBackplateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#242933';
    ctx.fillRect(0, 0, 1024, 512);

    for (let y = 0; y < 512; y += 2) {
      const alpha = 0.03 + ((y * 19) % 11) * 0.004;
      ctx.fillStyle = `rgba(255,255,255,${alpha})`;
      ctx.fillRect(0, y, 1024, 1);
    }

    ctx.strokeStyle = '#7699ff';
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(460, 0);
    ctx.lineTo(540, 512);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.fillStyle = 'rgba(244, 244, 245, 0.42)';
    ctx.font = '700 32px sans-serif';
    ctx.fillText('FORGE // STUDIO RTX', 48, 92);
    ctx.fillStyle = 'rgba(244, 244, 245, 0.20)';
    ctx.font = '500 16px monospace';
    ctx.fillText('CNC ANODIZED THERMAL BACKPLATE', 48, 122);

    ctx.fillStyle = '#0d0f14';
    for (let x = 620; x < 950; x += 22) {
      ctx.fillRect(x, 76, 11, 360);
    }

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

function createPumpDisplayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(256, 256, 206, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#b7a99a';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(256, 256, 206, -Math.PI * 0.75, Math.PI * 0.42);
    ctx.stroke();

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

    ctx.fillStyle = '#f4f4f5';
    ctx.textAlign = 'center';
    ctx.font = '700 58px sans-serif';
    ctx.fillText('AIO', 256, 275);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createBackdropTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Cool midnight-graphite studio cyclorama matching #14161B UI chrome & studio-cyclorama.webp.
    const wall = ctx.createLinearGradient(0, 0, 0, 1024);
    wall.addColorStop(0, '#0d1015');
    wall.addColorStop(0.45, '#20242e');
    wall.addColorStop(0.65, '#191d26');
    wall.addColorStop(0.685, '#272c38');
    wall.addColorStop(0.76, '#1b1f28');
    wall.addColorStop(1, '#0b0d12');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, 1024, 1024);

    // Sculpted graphite wall softbox behind the black chassis silhouette.
    ctx.save();
    ctx.translate(512, 450);
    ctx.scale(1.1, 0.85);
    const softbox = ctx.createRadialGradient(0, 0, 30, 0, 0, 440);
    softbox.addColorStop(0, 'rgba(66, 72, 86, 0.52)');
    softbox.addColorStop(0.48, 'rgba(46, 51, 63, 0.24)');
    softbox.addColorStop(1, 'rgba(20, 22, 27, 0)');
    ctx.fillStyle = softbox;
    ctx.fillRect(-450, -450, 900, 900);
    ctx.restore();

    // Subtle satin-graphite floor sheen + restrained warm champagne whisper along horizon cove.
    ctx.save();
    ctx.translate(512, 720);
    ctx.scale(1.25, 0.34);
    const floorSheen = ctx.createRadialGradient(0, 0, 18, 0, 0, 380);
    floorSheen.addColorStop(0, 'rgba(130, 140, 162, 0.20)');
    floorSheen.addColorStop(0.5, 'rgba(72, 78, 94, 0.10)');
    floorSheen.addColorStop(1, 'rgba(14, 16, 20, 0)');
    ctx.fillStyle = floorSheen;
    ctx.fillRect(-400, -400, 800, 800);
    ctx.restore();

    // Outer vignette framing the 3D hero cleanly against dark graphite UI panels.
    const edge = ctx.createLinearGradient(0, 0, 1024, 0);
    edge.addColorStop(0, 'rgba(9, 11, 15, 0.72)');
    edge.addColorStop(0.28, 'rgba(9, 11, 15, 0)');
    edge.addColorStop(0.72, 'rgba(9, 11, 15, 0)');
    edge.addColorStop(1, 'rgba(9, 11, 15, 0.72)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, 1024, 1024);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 1024, 1024);

    // Pure photographic satin-graphite studio floor pool (no synthetic rings, no muddy brown).
    const pool = ctx.createRadialGradient(512, 512, 24, 512, 512, 480);
    pool.addColorStop(0, 'rgba(156, 168, 190, 0.13)');
    pool.addColorStop(0.36, 'rgba(108, 118, 138, 0.068)');
    pool.addColorStop(0.70, 'rgba(54, 62, 78, 0.02)');
    pool.addColorStop(1, 'rgba(14, 16, 20, 0)');
    ctx.fillStyle = pool;
    ctx.fillRect(0, 0, 1024, 1024);

    // Tight, grounded dark contact shadow directly beneath the chassis footprint so reflection peeks cleanly around edges.
    ctx.save();
    ctx.translate(512, 512);
    ctx.scale(1.42, 0.80);
    const contact = ctx.createRadialGradient(0, 0, 14, 0, 0, 112);
    contact.addColorStop(0, 'rgba(4, 6, 10, 0.94)');
    contact.addColorStop(0.54, 'rgba(5, 7, 11, 0.68)');
    contact.addColorStop(0.84, 'rgba(6, 8, 12, 0.20)');
    contact.addColorStop(1, 'rgba(6, 8, 12, 0)');
    ctx.fillStyle = contact;
    ctx.fillRect(-116, -116, 232, 232);
    ctx.restore();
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

export function createStudioEnvironment(renderer: THREE.WebGLRenderer): StudioEnvironmentHandle {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b0e14);

  // Soft-feathered studio softbox texture so solid side/front panels show a broad silky gradient, never a sharp white hotspot.
  const softboxCanvas = document.createElement('canvas');
  softboxCanvas.width = 256;
  softboxCanvas.height = 256;
  const sctx = softboxCanvas.getContext('2d');
  if (sctx) {
    sctx.clearRect(0, 0, 256, 256);
    const grad = sctx.createRadialGradient(128, 128, 12, 128, 128, 126);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.68)');
    grad.addColorStop(0.78, 'rgba(255, 255, 255, 0.18)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 256, 256);
  }
  const softboxTex = new THREE.CanvasTexture(softboxCanvas);
  softboxTex.colorSpace = THREE.SRGBColorSpace;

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
      alphaMap: softboxTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
  };

  // Broad, soft overhead studio bank — keeps horizontal PSU shroud dark graphite (no beige tint, no harsh hotspot).
  makeSoftbox(14.0, 9.0, 0xe8effa, 1.08, [0, 6.8, 0.2]);
  // Wide front-left cool studio fill bank — smooth gradient across solid side panels & brushed metal.
  makeSoftbox(8.5, 8.5, 0xe2ebfa, 0.96, [-6.2, 2.2, 4.2]);
  // Wide front-right neutral studio softbox — broad sheen across Define 7 / Focus 2 / Torrent front faces.
  makeSoftbox(9.5, 7.5, 0xeef3fa, 0.82, [6.2, 2.2, 4.0]);
  // Rear-left cool titanium rim strip — keeps Front-view grazing reflection on PSU shroud & case floor pure graphite.
  makeSoftbox(4.2, 5.4, 0xdfe8f6, 1.25, [-6.0, 0.75, -4.8]);
  // Restrained high-elevation warm-neutral edge hint — subtle studio warmth on top/rear bezels without tinting the floor.
  makeSoftbox(3.8, 3.6, 0xf2eae0, 0.68, [-4.6, 3.4, -5.2]);
  // Rear-right broad cool rim bank — clean silhouette separation on front-right bezel & intake slats.
  makeSoftbox(4.8, 7.6, 0xe4edff, 1.55, [6.0, 1.9, -3.6]);
  // Cool graphite floor bounce.
  makeSoftbox(12.0, 12.0, 0x1a202c, 0.55, [0, -5, 0], [0, 0, 0]);

  const envRT = pmrem.fromScene(envScene, 0.06);
  pmrem.dispose();
  softboxTex.dispose();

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

export function createForgeMaterialPalette(accentLighting: boolean): ForgeMaterialPalette {
  const brushedTex = createBrushedMetalTexture();
  const pcbTex = createPcbTexture();
  const gpuBackTex = createGpuBackplateTexture();
  const pumpTex = createPumpDisplayTexture();
  const perforationTex = createPerforationTexture();
  const textures = [brushedTex, pcbTex, gpuBackTex, pumpTex, perforationTex];
  const labels = new Map<string, THREE.MeshStandardMaterial>();

  const caseChassis = new THREE.MeshStandardMaterial({
    color: 0x1b1e25,
    metalness: 0.35,
    roughness: 0.55,
    roughnessMap: brushedTex,
    envMapIntensity: 0.95,
  });

  const caseTrim = new THREE.MeshStandardMaterial({
    color: 0x3a3f4b,
    metalness: 0.6,
    roughness: 0.34,
    roughnessMap: brushedTex,
    envMapIntensity: 1.35,
  });

  const caseChrome = new THREE.MeshStandardMaterial({
    color: 0xd0d8e4,
    metalness: 0.96,
    roughness: 0.16,
    envMapIntensity: 1.45,
  });

  const caseMesh = new THREE.MeshStandardMaterial({
    color: 0x1f232b,
    metalness: 0.45,
    roughness: 0.5,
    alphaMap: perforationTex,
    alphaTest: 0.5,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
  });

  const caseWoodSlat = new THREE.MeshStandardMaterial({
    color: 0x573b29,
    metalness: 0.08,
    roughness: 0.56,
    envMapIntensity: 0.75,
  });

  const caseGlass = new THREE.MeshPhysicalMaterial({
    color: 0xcbdcf7,
    metalness: 0.02,
    roughness: 0.12,
    transmission: 0.86,
    transparent: true,
    opacity: 0.195,
    ior: 1.48,
    thickness: 0.006,
    reflectivity: 0.32,
    clearcoat: 0.28,
    clearcoatRoughness: 0.12,
    envMapIntensity: 0.58,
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
    roughness: 0.61,
    roughnessMap: brushedTex,
    envMapIntensity: 0.88,
  });

  const heatsinkBrushed = new THREE.MeshStandardMaterial({
    color: 0xa4acb9,
    metalness: 0.95,
    roughness: 0.31,
    roughnessMap: brushedTex,
    envMapIntensity: 1.28,
  });

  const copperPipe = new THREE.MeshStandardMaterial({
    color: 0xd98a5e,
    metalness: 0.96,
    roughness: 0.23,
    envMapIntensity: 1.58,
  });

  const nickelIhs = new THREE.MeshStandardMaterial({
    color: 0xd2d8e2,
    metalness: 0.97,
    roughness: 0.32,
    envMapIntensity: 1.25,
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
    color: 0x68717d,
    metalness: 0.74,
    roughness: 0.56,
    roughnessMap: brushedTex,
    envMapIntensity: 0.73,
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

  const ramDiffuse = new THREE.MeshStandardMaterial({
    color: 0xdcd9d6,
    metalness: 0,
    roughness: 0.62,
    emissive: 0xcbb9a4,
    emissiveIntensity: 0.12,
  });

  const fanBlade = new THREE.MeshStandardMaterial({
    color: 0x1b1f28,
    metalness: 0.02,
    roughness: 0.58,
    envMapIntensity: 0.79,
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
    emissiveIntensity: accentLighting ? OBSIDIAN_STAGE.pumpIntensity : 0.32,
    metalness: 0.1,
    roughness: 0.12,
  });

  const accentEmissive = new THREE.MeshStandardMaterial({
    color: OBSIDIAN_STAGE.accent,
    emissive: new THREE.Color(OBSIDIAN_STAGE.accent),
    emissiveIntensity: accentLighting ? OBSIDIAN_STAGE.accentIntensity : 0.08,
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

  const allMaterials: THREE.Material[] = [
    caseChassis,
    caseTrim,
    caseChrome,
    caseWoodSlat,
    caseMesh,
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
    ramDiffuse,
    fanBlade,
    braidedCable,
    pumpDisplay,
    accentEmissive,
    statusEmissiveConflict,
  ];

  const releaseLabel = (label: THREE.MeshStandardMaterial) => {
    // The color and emissive maps share a single texture.
    label.map?.dispose();
    label.dispose();
  };

  return {
    caseChassis,
    caseTrim,
    caseChrome,
    caseWoodSlat,
    caseMesh,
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
    ramDiffuse,
    fanBlade,
    braidedCable,
    pumpDisplay,
    accentEmissive,
    statusEmissiveConflict,
    labels,
    pruneLabels: (root, extraRoots) => {
      // The batched meshes keep their material, including when source mesh metadata is gone.
      const usedMaterials = new Set<THREE.Material>();
      const collect = (obj: THREE.Object3D) => {
        obj.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          if (Array.isArray(child.material)) child.material.forEach((material) => usedMaterials.add(material));
          else usedMaterials.add(child.material);
        });
      };
      collect(root);
      if (extraRoots) {
        for (const extra of extraRoots) collect(extra);
      }
      for (const [key, label] of labels) {
        if (usedMaterials.has(label)) continue;
        releaseLabel(label);
        labels.delete(key);
      }
    },
    dispose: () => {
      labels.forEach(releaseLabel);
      labels.clear();
      allMaterials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
