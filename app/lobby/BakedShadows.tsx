'use client';
// Soft contact shadows under everything that stands on the floor (tables,
// chairs, sofas, the bar, planters, the stage and the walls' bases), baked
// once when the room has loaded. The room is drawn from straight above in an
// orthographic view; each surface's height becomes how dark its shadow is
// (low things cast dark, tight shadows; nothing above 2.4 m counts), then the
// result is blurred and laid on the floor as a see-through texture.
//
// People are left out (they move): anything marked userData.noBake, skinned
// characters, sprites and the floor itself are hidden while baking.

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';

const TOP = 2.4;

const heightMaterial = () => new THREE.ShaderMaterial({
  uniforms: { top: { value: TOP } },
  vertexShader: /* glsl */ `
    varying float vY;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vY = world.y;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
  fragmentShader: /* glsl */ `
    uniform float top;
    varying float vY;
    void main() {
      // Nothing for floor level surfaces (rugs, lanes), strongest for low
      // furniture, fading to nothing at the top of the window.
      float lift = smoothstep(0.02, 0.1, vY);
      float fall = pow(clamp(1.0 - vY / top, 0.0, 1.0), 1.3);
      gl_FragColor = vec4(0.0, 0.0, 0.0, min(1.0, 1.7 * lift * fall));
    }`,
  side: THREE.DoubleSide,
  // write the exact value of the highest surface, no blending
  blending: THREE.NoBlending,
});

const blurMaterial = (dir: string) => {
  const weights = [0.051, 0.0918, 0.12245, 0.1531, 0.1633, 0.1531, 0.12245, 0.0918, 0.051];
  const taps = weights.map((w, i) => `sum += texture2D(tDiffuse, vUv + ${dir} * ${(i - 4).toFixed(1)} * spread) * ${w};`).join('\n');
  return new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, spread: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float spread; varying vec2 vUv;
      void main() { vec4 sum = vec4(0.0); ${taps} gl_FragColor = sum; }`,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
};

/** Draws the baked shadow: black, as see-through as the bake says. */
const shadowMaterial = (map: THREE.Texture, opacity: number) => new THREE.ShaderMaterial({
  uniforms: { map: { value: map }, opacity: { value: opacity } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D map; uniform float opacity; varying vec2 vUv;
    void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, texture2D(map, vUv).a * opacity); }`,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
});

interface Targets { a: THREE.WebGLRenderTarget; b: THREE.WebGLRenderTarget; px: number; ph: number }

function bake(gl: THREE.WebGLRenderer, scene: THREE.Scene, self: THREE.Object3D | null, res: Targets, bounds: { x0: number; x1: number; z0: number; z1: number }) {
const { x0, x1, z0, z1 } = bounds;
  const cam = new THREE.OrthographicCamera(x0, x1, -z0, -z1, 0, TOP + 0.01);
  // Looking straight down: x across, -z up the picture.
  cam.position.set(0, TOP, 0);
  cam.up.set(0, 0, -1);
  cam.lookAt(0, 0, 0);
  cam.left = x0;
  cam.right = x1;
  cam.top = -z0;
  cam.bottom = -z1;
  cam.updateProjectionMatrix();

  const hidden: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (!o.visible) return;
    const skip = o.userData.noBake || (o as THREE.SkinnedMesh).isSkinnedMesh || (o as THREE.Sprite).isSprite || (o as THREE.Points).isPoints || o === self;
    if (skip) {
      o.visible = false;
      hidden.push(o);
    }
  });
  const height = heightMaterial();
  const prevOverride = scene.overrideMaterial;
  const prevBg = scene.background;
  const prevTarget = gl.getRenderTarget();
  const prevClear = gl.getClearColor(new THREE.Color());
  const prevAlpha = gl.getClearAlpha();
  const prevAuto = gl.autoClear;
  scene.overrideMaterial = height;
  scene.background = null;
  gl.setRenderTarget(res.a);
  gl.setClearColor(0x000000, 0);
  gl.autoClear = true;
  gl.clear();
  gl.render(scene, cam);
  scene.overrideMaterial = prevOverride;
  scene.background = prevBg;
  for (const o of hidden) o.visible = true;
  height.dispose();

  // Blur: wide first, then tighter, so contact edges stay a little crisp.
  const h = blurMaterial('vec2(1.0, 0.0)');
  const v = blurMaterial('vec2(0.0, 1.0)');
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), h);
  quad.frustumCulled = false;
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  for (const spread of [3.2, 2.2, 1.4, 0.8]) {
    h.uniforms.tDiffuse.value = res.a.texture;
    h.uniforms.spread.value = spread / res.px;
    quad.material = h;
    gl.setRenderTarget(res.b);
    gl.render(quad, flat);
    v.uniforms.tDiffuse.value = res.b.texture;
    v.uniforms.spread.value = spread / res.ph;
    quad.material = v;
    gl.setRenderTarget(res.a);
    gl.render(quad, flat);
  }
  quad.geometry.dispose();
  h.dispose();
  v.dispose();
  gl.setRenderTarget(prevTarget);
  gl.setClearColor(prevClear, prevAlpha);
  gl.autoClear = prevAuto;
  if (self) self.visible = true;
  if (process.env.NODE_ENV !== 'production') Object.assign(window, { __bakeRT: res.a, __bakeHidden: hidden.length });
}


export function BakedShadows({ x0, x1, z0, z1, opacity = 0.8, delayMs = 1800 }: {
  x0: number; x1: number; z0: number; z1: number; opacity?: number; delayMs?: number;
}) {
  const { gl, scene } = useThree();
  const w = x1 - x0;
  const d = z1 - z0;
  const res = useMemo(() => {
    const px = 1024;
    const ph = Math.round((px * d) / w);
    const make = () => new THREE.WebGLRenderTarget(px, ph, { type: THREE.HalfFloatType });
    return { a: make(), b: make(), px, ph };
  }, [w, d]);
  const mat = useMemo(() => shadowMaterial(res.a.texture, opacity), [res, opacity]);
  const self = useRef<THREE.Mesh>(null);
  // Bake soon after loading, and once more a little later in case some
  // furniture (the game tables) finished loading after the first bake.
  const state = useRef({ times: [] as number[] });

  useEffect(() => {
    const now = performance.now();
    state.current = { times: [now + delayMs, now + delayMs + 5000] };
  }, [delayMs, res]);

  useEffect(() => () => {
    res.a.dispose();
    res.b.dispose();
    mat.dispose();
  }, [res, mat]);

  useFrame(() => {
    const st = state.current;
    if (!st.times.length || performance.now() < st.times[0]) return;
    st.times.shift();
    bake(gl, scene, self.current, res, { x0, x1, z0, z1 });
  });

  return (
    <mesh ref={self} visible={false} rotation={[-Math.PI / 2, 0, 0]} position={[(x0 + x1) / 2, 0.004, (z0 + z1) / 2]} material={mat} renderOrder={2} userData={{ noBake: true }}>
      <planeGeometry args={[w, d]} />
    </mesh>
  );
}
