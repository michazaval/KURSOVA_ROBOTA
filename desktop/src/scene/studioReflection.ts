import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

const reflectionSize = 512;

export function createStudioReflection(floor: THREE.Mesh) {
  const geometry = new THREE.PlaneGeometry(1.3, 1.3);
  const reflection = new Reflector(geometry, {
    textureWidth: reflectionSize,
    textureHeight: reflectionSize,
    multisample: 0,
    clipBias: 0.001,
    shader: {
      name: 'StudioFloorReflection',
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        texel: { value: 1 / reflectionSize },
      },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix;
        varying vec4 projected;
        varying vec2 floorUV;
        void main() {
          floorUV = uv;
          projected = textureMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float texel;
        varying vec4 projected;
        varying vec2 floorUV;
        vec3 sampleSoft(vec2 uv) {
          vec3 c = texture2D(tDiffuse, uv).rgb;
          // Soft knee compresses pinpoint HDR speculars (RAM/edges) so they melt smoothly instead of stamping white dots.
          return c / (vec3(1.0) + c * 0.85);
        }
        void main() {
          vec2 uv = projected.xy / projected.w;
          vec2 edge = min(uv, 1.0 - uv);
          float frameFade = smoothstep(0.0, 0.05, min(edge.x, edge.y));
          float radius = length((floorUV - 0.5) * vec2(0.94, 1.14));
          float floorFade = 1.0 - smoothstep(0.10, 0.46, radius);
          // 9-tap isotropic Gaussian blur (axis + diagonals) removes blocky '+' cross artifacts.
          float r1 = texel * 1.4;
          float r2 = texel * 2.2;
          vec3 echo = 0.24 * sampleSoft(uv);
          echo += 0.12 * sampleSoft(uv + vec2(r1, 0.0));
          echo += 0.12 * sampleSoft(uv - vec2(r1, 0.0));
          echo += 0.12 * sampleSoft(uv + vec2(0.0, r1));
          echo += 0.12 * sampleSoft(uv - vec2(0.0, r1));
          echo += 0.07 * sampleSoft(uv + vec2(r2, r2));
          echo += 0.07 * sampleSoft(uv + vec2(-r2, r2));
          echo += 0.07 * sampleSoft(uv + vec2(r2, -r2));
          echo += 0.07 * sampleSoft(uv + vec2(-r2, -r2));
          gl_FragColor = vec4(echo, 0.15 * frameFade * floorFade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    },
  });
  reflection.rotation.x = -Math.PI / 2;
  reflection.position.y = 0.0007;
  reflection.renderOrder = -2;
  const material = reflection.material as THREE.ShaderMaterial;
  material.transparent = true;
  material.depthWrite = false;
  material.blending = THREE.AdditiveBlending;

  const renderReflection = reflection.onBeforeRender;
  const black = new THREE.Color(0x000000);
  let dirty = true;
  reflection.onBeforeRender = function (renderer, scene, camera, geo, mat, group) {
    if (!dirty) return;
    dirty = false;
    // Capture the assembly alone; the photo and contact patch belong to the main view.
    const background = scene.background;
    const floorVisible = floor.visible;
    scene.background = black;
    floor.visible = false;
    try {
      renderReflection.call(this, renderer, scene, camera, geo, mat, group);
    } finally {
      scene.background = background;
      floor.visible = floorVisible;
    }
  };

  return {
    mesh: reflection,
    invalidate: () => { dirty = true; },
    dispose: () => {
      reflection.dispose();
      geometry.dispose();
    },
  };
}
