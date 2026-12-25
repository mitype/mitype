'use client';
// Wish lanterns in the sky: paper, bamboo and a small flame.
//
// Every lantern is drawn from the same three instanced shapes, so a sky full
// of them costs three draws. The one you lit yourself also carries your
// handwriting, which only you see.

import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { canvas, toTexture } from './atriumTextures';
import { terraceHeightAt } from './gardenLayout';
import { forest } from './forestState';
import { HOUSE_LANTERNS, LANTERN_LIFE, MAX_LANTERNS, houseLantern, lanternAt, wishLines, type Lantern, type LanternPose } from './wishes';

/** The lanterns in the air, and what you wrote on yours. */
export interface Sky { lanterns: Lantern[]; wish: { id: string; text: string } | null }

const MOST = MAX_LANTERNS + HOUSE_LANTERNS;
const HEIGHT = 0.66;
const HALF = 0.21;

/** The paper: a soft square bag, open at the bottom and domed on top. */
/** `square`: how boxy it is seen from above; `belly`: how much it widens on the way up. */
export function paperGeometry(around = 40, up = 22, square = 4.2, belly = 0.26): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= up; i++) {
    const v = i / up;
    // narrow mouth, full shoulders, then the dome closes
    const wide = v < 0.72 ? 1 - belly + belly * Math.sin((v / 0.72) * (Math.PI / 2)) : Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.72) / 0.28, 2.4)));
    const y = HEIGHT * (v < 0.72 ? v * 1.08 : 0.7776 + 0.2224 * Math.sin(((v - 0.72) / 0.28) * (Math.PI / 2)));
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      // between a circle and a square
      const k = Math.pow(Math.pow(Math.abs(c), square) + Math.pow(Math.abs(s), square), -1 / square);
      const crease = 1 + 0.012 * Math.sin(a * 16) * (1 - v) + 0.01 * Math.sin(v * 19 + a * 3);
      pos.push(c * k * wide * HALF * crease, y, s * k * wide * HALF * crease);
      uv.push(j / around, v);
      if (i < up && j < around) {
        const p = i * (around + 1) + j;
        idx.push(p, p + around + 1, p + 1, p + 1, p + around + 1, p + around + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const PAPER_VERT = /* glsl */ `
#ifdef USE_INSTANCING
attribute vec3 state;
#else
uniform vec3 state;
#endif
varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vS;
void main() {
  vUv = uv; vP = position; vS = state;
  vec3 p = position;
  // before the air warms, the bag hangs loose and creased
  float slack = 1.0 - state.x;
  float a = uv.x * 6.283;
  p.xz *= 1.0 - slack * (0.34 + 0.16 * sin(a * 5.0 + p.y * 14.0) + 0.1 * sin(a * 9.0));
  p.y *= 1.0 - slack * 0.34;
  mat4 m = modelViewMatrix;
  #ifdef USE_INSTANCING
  m = modelViewMatrix * instanceMatrix;
  #endif
  vec4 mv = m * vec4(p, 1.0);
  vN = normalize(mat3(m) * normal); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

/** Light through rice paper: hottest near the flame, amber at the shoulders, fibres and seams showing. */
const PAPER_FRAG = /* glsl */ `
uniform float t;
#ifdef INK
uniform sampler2D ink;
#endif
varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vS;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float glow = vS.y; float seed = vS.z;
  float flick = 0.93 + 0.05 * sin(t * 11.0 + seed * 40.0) + 0.04 * sin(t * 17.3 + seed * 70.0) + 0.03 * sin(t * 5.1 + seed * 20.0);
  float d = distance(vP, vec3(0.0, 0.07, 0.0));
  float lit = exp(-d * 3.1) * 1.25 + 0.11;
  float facing = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
  float fibre = n2(vUv * vec2(150.0, 46.0)) * 0.55 + n2(vUv * vec2(34.0, 120.0)) * 0.45;
  float seam = 1.0 - 0.22 * smoothstep(0.012, 0.0, abs(fract(vUv.x * 4.0 + 0.5) - 0.5));
  vec3 warm = mix(vec3(0.98, 0.24, 0.045), vec3(1.0, 0.56, 0.19), smoothstep(0.14, 0.8, lit));
  vec3 c = warm * lit * (0.82 + 0.36 * fibre) * seam * (0.72 + 0.34 * facing) * glow * flick * 1.3;
  c = c / (1.0 + max(max(c.r, c.g), c.b) * 0.28);
  // unlit paper in the dusk
  c += vec3(0.115, 0.10, 0.12) * (0.75 + 0.35 * fibre) * (0.6 + 0.4 * facing) * (1.0 - glow * 0.7) * smoothstep(0.0, 0.08, vS.x + glow);
  #ifdef INK
  // written on two opposite sides
  float ix = (0.5 - fract(vUv.x * 2.0)) * 1.75 + 0.5;
  float w = texture2D(ink, vec2(ix, vUv.y)).a * step(0.0, ix) * step(ix, 1.0);
  c = mix(c, c * vec3(0.16, 0.09, 0.07), w * 0.92);
  #endif
  gl_FragColor = vec4(c, 1.0);
}`;

function paperMaterial(ink: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, toneMapped: false,
    defines: ink ? { INK: 1 } : {},
    uniforms: { t: { value: 0 }, ink: { value: ink }, state: { value: new THREE.Vector3() } },
    vertexShader: PAPER_VERT,
    fragmentShader: PAPER_FRAG,
  });
}

/** Bamboo hoop, crossed wires and the little burner at the mouth. */
function frameGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const mouth = HALF * 0.74;
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.CylinderGeometry(0.006, 0.006, mouth * 2, 6);
    bar.rotateZ(Math.PI / 2);
    bar.translate(0, 0, mouth);
    bar.rotateY((i * Math.PI) / 2);
    parts.push(bar);
  }
  for (const s of [1, -1]) {
    const wire = new THREE.CylinderGeometry(0.0022, 0.0022, mouth * 2.75, 4);
    wire.rotateZ(Math.PI / 2);
    wire.rotateY((s * Math.PI) / 4);
    parts.push(wire);
  }
  const cup = new THREE.CylinderGeometry(0.03, 0.024, 0.022, 14);
  cup.translate(0, 0.008, 0);
  parts.push(cup);
  const pos: number[] = [];
  for (const p of parts) {
    const flat = p.toNonIndexed();
    pos.push(...flat.getAttribute('position').array);
    p.dispose();
    flat.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** The flame, always turned to you, and a soft halo that keeps a far lantern visible as a warm star. */
function flameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { t: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 state; varying vec2 vUv; varying vec3 vS; varying float vFar;
      void main() {
        vUv = uv; vS = state;
        vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.07, 0.0, 1.0);
        float far = -c.z; vFar = far;
        float size = 0.17 + far * 0.012;
        gl_Position = projectionMatrix * (c + vec4(position.xy * size, 0.02, 0.0));
      }`,
    fragmentShader: /* glsl */ `
      uniform float t; varying vec2 vUv; varying vec3 vS; varying float vFar;
      void main() {
        vec2 p = vUv - 0.5;
        float wob = sin(t * 13.0 + vS.z * 50.0 + p.y * 9.0) * 0.022;
        float near = smoothstep(16.0, 5.0, vFar);
        vec2 q = vec2((p.x + wob * (p.y + 0.5)) * 2.7, p.y + 0.06);
        float body = smoothstep(0.30, 0.0, length(q * vec2(1.0, 0.62 + 0.5 * step(0.0, q.y))));
        float halo = exp(-dot(p, p) * 30.0) * 0.16 * smoothstep(0.5, 0.3, length(p));
        vec3 c = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.86, 0.52), body) * body * 1.5 * near + vec3(1.0, 0.50, 0.16) * halo;
        gl_FragColor = vec4(c * vS.y, 1.0);
      }`,
  });
}

/** Warm light a low lantern throws on the ground. */
function poolMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3,
    vertexShader: 'attribute vec3 state; varying vec2 vUv; varying float k; void main() { vUv = uv; k = state.x; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; varying float k; void main() { float d = length(vUv - 0.5) * 2.0; float a = pow(clamp(1.0 - d, 0.0, 1.0), 2.0); gl_FragColor = vec4(vec3(1.0, 0.50, 0.20) * a * k * 0.34, 1.0); }',
  });
}

/** Your wish, handwritten on the paper. */
function inkTexture(text: string): THREE.Texture {
  const [c, ctx] = canvas(512, 512);
  if (ctx) {
    const lines = wishLines(text);
    const size = lines.length > 3 ? 66 : 80;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `italic 600 ${size}px "Snell Roundhand", "Segoe Script", "Bradley Hand", "Brush Script MT", cursive`;
    lines.forEach((line, i) => {
      ctx.save();
      ctx.translate(256 + ((i % 2) * 2 - 1) * 5, 285 + (i - (lines.length - 1) / 2) * size * 1.05);
      ctx.rotate(-0.035);
      ctx.fillText(line, 0, 0, 460);
      ctx.restore();
    });
  }
  const t = toTexture(c, 1, 1);
  t.anisotropy = 8;
  return t;
}

function instanced(g: THREE.BufferGeometry, m: THREE.Material): THREE.InstancedMesh {
  g.setAttribute('state', new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3));
  const mesh = new THREE.InstancedMesh(g, m, MOST);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.userData.noBake = true;
  return mesh;
}

function build() {
  const paper = instanced(paperGeometry(), paperMaterial(null));
  const frame = new THREE.InstancedMesh(frameGeometry(), new THREE.MeshBasicMaterial({ color: '#5a3416' }), MOST);
  frame.count = 0;
  frame.frustumCulled = false;
  frame.userData.noBake = true;
  const flame = instanced(new THREE.PlaneGeometry(1, 1), flameMaterial());
  flame.renderOrder = 8;
  const pool = instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolMaterial());
  pool.renderOrder = 4;
  // your own lantern, with your writing on it
  const mine = new THREE.Mesh(paper.geometry.clone(), paperMaterial(new THREE.Texture()));
  mine.visible = false;
  mine.frustumCulled = false;
  mine.userData.noBake = true;
  const group = new THREE.Group();
  group.add(paper, frame, flame, pool, mine);
  // still drawn deep in the forest, when the rest of the terrace is not
  group.userData.unveiled = true;
  return { group, paper, frame, flame, pool, mine, inkFor: { id: '' } };
}
type Rig = ReturnType<typeof build>;

const M = new THREE.Matrix4();
const P = new THREE.Vector3();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const S = new THREE.Vector3();
const FLAT = new THREE.Quaternion();

function setState(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number) {
  (mesh.geometry.getAttribute('state') as THREE.InstancedBufferAttribute).setXYZ(i, x, y, z);
}

function writeInk(rig: Rig, wish: Sky['wish']) {
  const want = wish?.text ? wish.id : '';
  if (rig.inkFor.id === want) return;
  rig.inkFor.id = want;
  const mat = rig.mine.material as THREE.ShaderMaterial;
  (mat.uniforms.ink.value as THREE.Texture | null)?.dispose();
  mat.uniforms.ink.value = wish?.text ? inkTexture(wish.text) : null;
}

/** Puts every lantern where it should be this frame. */
function fly(rig: Rig, sky: Sky, now: number, time: number) {
  writeInk(rig, sky.wish);
  let papers = 0;
  let count = 0;
  let pools = 0;
  let written = false;
  const all: Array<{ id: string; seed: number; p: LanternPose }> = [];
  for (const l of sky.lanterns) {
    const age = (now - l.at) / 1000;
    if (age >= 0 && age <= LANTERN_LIFE) all.push({ id: l.id, seed: l.seed, p: lanternAt(l, age) });
  }
  // a few are always out over the river
  if (forest.here > 0) {
    const clock = Date.now();
    for (let i = 0; i < HOUSE_LANTERNS; i++) { const p = houseLantern(i, clock); all.push({ id: '', seed: p.seed, p }); }
  }
  for (const l of all) {
    const p = l.p;
    P.set(p.x, p.y, p.z);
    Q.setFromEuler(E.set(p.tiltX, p.turn, p.tiltZ, 'YXZ'));
    M.compose(P, Q, S.setScalar(p.scale));
    if (l.id && rig.inkFor.id === l.id) {
      written = true;
      rig.mine.matrixAutoUpdate = false;
      rig.mine.matrix.copy(M);
      ((rig.mine.material as THREE.ShaderMaterial).uniforms.state.value as THREE.Vector3).set(p.full, p.glow, l.seed);
    } else {
      rig.paper.setMatrixAt(papers, M);
      setState(rig.paper, papers++, p.full, p.glow, l.seed);
    }
    rig.frame.setMatrixAt(count, M);
    rig.flame.setMatrixAt(count, M);
    setState(rig.flame, count++, p.full, p.glow, l.seed);
    const floor = terraceHeightAt(p.x, p.z);
    const above = p.y - floor;
    if (above < 5 && p.z < 11) {
      const reach = 1.8 + above * 1.1;
      M.compose(P.set(p.x, floor + 0.015, p.z), FLAT, S.set(reach * 2, 1, reach * 2));
      rig.pool.setMatrixAt(pools, M);
      setState(rig.pool, pools++, (p.glow * (1 - above / 5) * 1.6) / (1 + above * 0.5), 0, 0);
    }
  }
  rig.mine.visible = written;
  rig.paper.count = papers;
  rig.frame.count = count;
  rig.flame.count = count;
  rig.pool.count = pools;
  for (const m of [rig.paper, rig.frame, rig.flame, rig.pool]) {
    m.visible = m.count > 0;
    m.instanceMatrix.needsUpdate = true;
    const st = m.geometry.getAttribute('state');
    if (st) st.needsUpdate = true;
  }
  for (const m of [rig.paper, rig.mine, rig.flame]) (m.material as THREE.ShaderMaterial).uniforms.t.value = time;
}

function disposeRig(rig: Rig) {
  ((rig.mine.material as THREE.ShaderMaterial).uniforms.ink.value as THREE.Texture | null)?.dispose();
  for (const m of [rig.paper, rig.frame, rig.flame, rig.pool, rig.mine]) {
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  }
}

export function WishLanterns({ sky }: { sky: MutableRefObject<Sky> }) {
  const rig = useMemo(() => build(), []);
  useEffect(() => () => disposeRig(rig), [rig]);
  const idle = useRef(false);
  useFrame(({ clock }) => {
    // nothing in the air: nothing to do
    const none = sky.current.lanterns.length === 0 && forest.here <= 0;
    if (none && idle.current) return;
    fly(rig, sky.current, performance.now(), clock.elapsedTime);
    idle.current = none;
  });
  return <primitive object={rig.group} />;
}
