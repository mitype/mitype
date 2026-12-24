'use client';
// The terrace outside the garden door, at dusk. Loaded after the club is
// ready, so it never slows down walking in.
//
// Everything still is built and lit once (gardenBuild.ts). This file adds what
// moves: the sky, the fire, the glowing orbs, fireflies, a breeze through the
// leaves, and bulbs that breathe with whatever DJ Neo is playing.

import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { Quality, SelfState } from './Club';
import { buildTerrace, ORBS, type Terrace } from './gardenBuild';
import { DECK, FIRE, GATE, terraceHeightAt } from './gardenLayout';
import { GardenSound, gardenSound, musicOutside } from './gardenAudio';
import { WishLanterns, type Sky } from './WishLanterns';
import { music } from './lobbyAudio';
import { drawNeonSeal } from './sevenOaksLogo';
import { canvas, toTexture } from './atriumTextures';
import { isOutside, seededRandom, wrapAngle } from './lobbyMath';

const NOISE = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
`;

// --- sky ---------------------------------------------------------------------

function skyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: { t: { value: 0 }, shoot: { value: -1 } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float t; uniform float shoot; varying vec3 d;
      ${NOISE}
      void main() {
        vec3 r = normalize(d);
        float y = r.y;
        // the sun went down ahead and to the right, past the fence
        float sun = dot(normalize(vec2(r.x, r.z)), normalize(vec2(1.0, 0.28)));
        float warm = pow(max(sun * 0.5 + 0.5, 0.0), 3.0);
        vec3 zenith = vec3(0.012, 0.022, 0.095);
        vec3 mid = vec3(0.055, 0.06, 0.24);
        vec3 band = mix(vec3(0.13, 0.10, 0.30), vec3(0.62, 0.20, 0.30), warm);
        vec3 low = mix(vec3(0.16, 0.13, 0.28), vec3(1.25, 0.52, 0.20), warm);
        vec3 c = mix(low, band, smoothstep(0.0, 0.13, y));
        c = mix(c, mid, smoothstep(0.08, 0.34, y));
        c = mix(c, zenith, smoothstep(0.28, 0.85, y));
        // long thin clouds that catch the last light
        vec2 cp = r.xz / (max(y, 0.0) + 0.14);
        float cl = smoothstep(0.52, 0.86, fbm(cp * vec2(0.75, 2.1) + vec2(t * 0.006, 0.0)));
        cl *= smoothstep(0.03, 0.16, y) * (1.0 - smoothstep(0.4, 0.8, y));
        c = mix(c, mix(vec3(0.10, 0.08, 0.21), vec3(0.95, 0.34, 0.33), warm), cl * 0.55);
        // stars come out overhead
        vec2 sp = vec2(atan(r.z, r.x) * 26.0, y * 48.0);
        vec2 id = floor(sp);
        float s = h21(id);
        vec2 off = fract(sp) - 0.5 - (vec2(h21(id + 3.1), h21(id + 7.7)) - 0.5) * 0.6;
        float star = step(0.86, s) * smoothstep(0.1, 0.0, length(off * vec2(sqrt(max(1.0 - y * y, 0.05)), 1.0)));
        c += star * (0.5 + 0.5 * sin(t * (1.0 + s * 3.0) + s * 60.0)) * smoothstep(0.22, 0.6, y) * vec3(0.85, 0.9, 1.0);
        // a slim moon on the club's side
        vec3 m = normalize(vec3(-0.45, 0.62, 0.64));
        float md = distance(r, m);
        float disc = smoothstep(0.041, 0.038, md) * smoothstep(0.036, 0.044, distance(r, normalize(m + vec3(0.016, 0.012, 0.0))));
        c += disc * vec3(1.9, 1.8, 1.55) + exp(-md * 14.0) * vec3(0.05, 0.055, 0.09);
        // now and then, a shooting star
        if (shoot >= 0.0 && shoot < 1.0) {
          vec3 a = normalize(vec3(0.55, 0.62, -0.5)), b = normalize(vec3(0.9, 0.34, 0.1));
          vec3 head = normalize(mix(a, b, shoot));
          vec3 dir = normalize(b - a);
          vec3 q = r - head;
          float back = dot(q, -dir);
          float side = length(q + dir * back);
          c += smoothstep(0.004, 0.0, side) * smoothstep(0.2, 0.0, back) * step(0.0, back) * sin(shoot * 3.14) * vec3(2.2);
        }
        // desert mountains on the horizon
        float a2 = atan(r.z, r.x);
        float ridge = 0.035 + 0.05 * fbm(vec2(a2 * 3.0 + 4.0, 0.5)) + 0.02 * fbm(vec2(a2 * 14.0, 3.0));
        c = mix(vec3(0.03, 0.026, 0.07), c, smoothstep(ridge - 0.003, ridge + 0.003, y));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

// --- fire --------------------------------------------------------------------

function flameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    uniforms: { t: { value: 0 }, beat: { value: 0 } },
    // each tongue turns to face you, staying upright
    vertexShader: /* glsl */ `
      attribute vec3 seat; attribute vec2 size; attribute float seed;
      varying vec2 vUv; varying float vS;
      uniform float beat;
      void main() {
        vUv = uv; vS = seed;
        vec4 c = modelMatrix * vec4(seat, 1.0);
        vec3 to = cameraPosition - c.xyz; to.y = 0.0;
        vec3 right = normalize(vec3(to.z, 0.0, -to.x));
        vec3 w = c.xyz + right * position.x * size.x + vec3(0.0, (position.y + 0.5) * size.y * (1.0 + beat * 0.22), 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float t; varying vec2 vUv; varying float vS;
      ${NOISE}
      void main() {
        vec2 p = vec2(vUv.x - 0.5, vUv.y);
        float n = fbm(vec2(p.x * 3.2 + vS * 9.0, p.y * 2.2 - t * 1.75 + vS * 5.0));
        p.x += (n - 0.47) * 0.75 * p.y;
        float width = 0.34 * pow(clamp(1.0 - p.y, 0.0, 1.0), 0.75) * smoothstep(-0.05, 0.16, p.y);
        float body = smoothstep(width, width * 0.25, abs(p.x));
        float burn = body * smoothstep(0.98, 0.25, p.y + (n - 0.5) * 1.1);
        vec3 c = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.55, 0.10), smoothstep(0.1, 0.6, burn));
        c = mix(c, vec3(1.0, 0.86, 0.5), smoothstep(0.62, 1.0, burn * (1.15 - p.y)));
        gl_FragColor = vec4(c * burn * 0.95, burn);
      }`,
  });
}

function flameGeometry(low: boolean): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(1, 1);
  g.setIndex(plane.getIndex());
  g.setAttribute('position', plane.getAttribute('position'));
  g.setAttribute('uv', plane.getAttribute('uv'));
  const rand = seededRandom(8);
  const n = low ? 9 : 15;
  const seat: number[] = [];
  const size: number[] = [];
  const seed: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + rand();
    const r = i < 3 ? 0.06 : 0.14 + rand() * 0.24;
    seat.push(FIRE.x + Math.cos(a) * r, DECK.height + FIRE.h - 0.07, FIRE.z + Math.sin(a) * r);
    const h = i < 3 ? 1.02 : 0.44 + rand() * 0.36;
    size.push(h * 0.62, h);
    seed.push(rand());
  }
  g.setAttribute('seat', new THREE.InstancedBufferAttribute(new Float32Array(seat), 3));
  g.setAttribute('size', new THREE.InstancedBufferAttribute(new Float32Array(size), 2));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 1));
  g.instanceCount = n;
  return g;
}

// --- orbs ----------------------------------------------------------------------

/** Clear glass balls packed with tiny fairy lights. */
function orbMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { t: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vO; varying vec3 vN; varying vec3 vV;
      void main() {
        vO = normal; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float t; varying vec3 vO; varying vec3 vN; varying vec3 vV;
      float h(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      float sparks(vec3 p, float k) {
        vec3 i = floor(p * k), f = fract(p * k);
        float s = h(i);
        vec3 c = vec3(h(i + 11.0), h(i + 23.0), h(i + 37.0)) * 0.6 + 0.2;
        return step(0.45, s) * smoothstep(0.24, 0.02, distance(f, c)) * (0.6 + 0.4 * sin(t * (1.0 + s * 2.0) + s * 50.0));
      }
      void main() {
        float facing = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        float rim = pow(1.0 - facing, 3.0);
        float s = sparks(vO, 8.0) + sparks(vO * 0.78 + 4.0, 10.0) * 0.9 + sparks(vO * 0.52 + 9.0, 11.0) * 0.8 + sparks(vO * 0.3 + 2.0, 11.0) * 0.7;
        vec3 c = vec3(1.0, 0.62, 0.20) * (0.05 + 0.11 * facing) + vec3(1.0, 0.70, 0.32) * s * 3.4 + vec3(1.0, 0.66, 0.30) * rim * 0.5;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

// --- fireflies, embers and the glow beyond the gate --------------------------------

function moteMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { t: { value: 0 }, px: { value: 600 }, me: { value: new THREE.Vector3() }, calm: { value: 0 }, ahead: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec4 info; attribute vec3 tint; varying vec3 vC; uniform float t; uniform float px; uniform vec3 me; uniform float calm; uniform float ahead;
      void main() {
        float s = info.x; vec3 p = position; float on;
        if (info.y > 0.5 && info.y < 1.5) { // ember: rises from the fire and goes out
          float k = fract(t * (0.16 + s * 0.12) + s * 7.0);
          p.y += k * 1.9; p.x += sin(k * 7.0 + s * 40.0) * 0.16 * (0.3 + k); p.z += cos(k * 6.0 + s * 60.0) * 0.16 * (0.3 + k);
          on = (1.0 - k) * smoothstep(0.0, 0.08, k);
        } else {
          // A real firefly drifts in the dark, glows for about a second while it
          // swoops up, fades, and stays dark for a few seconds more.
          float every = 4.2 + s * 3.4;
          float k = fract(t / every + s * 17.0);
          float w = t * (0.16 + s * 0.1) + s * 50.0;
          if (info.y > 1.5) { // comes over to someone standing still
            float near = smoothstep(s * 0.45, s * 0.45 + 0.55, calm);
            // mostly in front of you, each keeping to its own patch of air
            float a = ahead + (fract(s * 13.0) * 2.0 - 1.0) * 1.15 + sin(t * (0.11 + 0.08 * s) + s * 40.0) * 0.4;
            float r = mix(6.0, 1.7 + 1.3 * fract(s * 5.0), near);
            p = me + vec3(cos(a) * r, 0.8 + 0.85 * fract(s * 11.0), sin(a) * r);
            on = smoothstep(0.3, 0.8, near);
          } else on = 1.0;
          p += vec3(sin(w * 1.3) + sin(w * 0.61 + 2.0), sin(w * 1.9) * 0.4, cos(w * 1.1) + cos(w * 0.53 + 1.0)) * info.z;
          p.y += 0.16 * smoothstep(0.0, 0.22, k) * smoothstep(1.0, 0.4, k);
          on *= smoothstep(0.0, 0.035, k) * smoothstep(0.34, 0.09, k);
        }
        vC = tint * on;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(info.w * px / -mv.z, 1.5, 60.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC;
      void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-d * d * 14.0) * 1.8 + exp(-d * d * 3.2) * 0.22 * (1.0 - d); if (d > 1.0) discard; gl_FragColor = vec4(vC * a, a); }`,
  });
}

function moteGeometry(low: boolean): THREE.BufferGeometry {
  const rand = seededRandom(303);
  const pos: number[] = [];
  const info: number[] = [];
  const tint: number[] = [];
  const add = (x: number, y: number, z: number, ember: boolean, roam: number, size: number, c: THREE.Color) => {
    pos.push(x, y, z); info.push(rand(), ember ? 1 : 0, roam, size); tint.push(c.r, c.g, c.b);
  };
  // firefly light: yellow with a little green in it
  const gold = new THREE.Color('#f2e85c').multiplyScalar(2.6);
  const ember = new THREE.Color('#ff7a22').multiplyScalar(2.2);
  const teal = new THREE.Color('#3ff0dc').multiplyScalar(1.6);
  for (let i = 0; i < (low ? 12 : 24); i++) add(FIRE.x + (rand() - 0.5) * 0.5, DECK.height + FIRE.h + 0.15, FIRE.z + (rand() - 0.5) * 0.5, true, 0, 0.035, ember);
  for (let i = 0; i < (low ? 9 : 14); i++) add(18.6 + rand() * 2.2, 0.5 + rand() * 1.3, 2 + rand() * 6.4, false, 0.42, 0.14, gold);
  for (let i = 0; i < (low ? 5 : 8); i++) add(25.4 + rand() * 1.2, 0.5 + rand() * 1.5, rand() * 8, false, 0.35, 0.14, gold);
  for (let i = 0; i < (low ? 5 : 8); i++) add(12.5 + rand() * 6, 0.4 + rand() * 1.1, -8.4 + rand() * 3, false, 0.55, 0.13, gold);
  // these come over when you stand still
  for (let i = 0; i < (low ? 6 : 9); i++) { add(0, 0, 0, false, 0.16, 0.095, gold); info[info.length - 3] = 2; }
  for (let i = 0; i < (low ? 10 : 18); i++) add(GATE.x + (rand() - 0.5) * 4.5, 0.3 + rand() * 2.2, GATE.z + 0.8 + rand() * 4, false, 0.5, 0.085, teal);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3));
  return g;
}

/** Soft coloured haze past the gate: a hint of the glowing forest to come. */
function hazeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float t; varying vec2 vUv; ${NOISE}
      void main() {
        vec2 p = vUv - vec2(0.5, 0.18);
        float f = exp(-dot(p * vec2(2.6, 3.0), p * vec2(2.6, 3.0)) * 2.2);
        float n = fbm(vUv * vec2(5.0, 3.0) + vec2(t * 0.05, -t * 0.03));
        vec3 c = mix(vec3(0.04, 0.55, 0.55), vec3(0.30, 0.14, 0.75), smoothstep(0.25, 0.8, vUv.x + (n - 0.5) * 0.6));
        float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x) * smoothstep(1.0, 0.7, vUv.y);
        gl_FragColor = vec4(c * f * (0.35 + n) * edge * 0.95, 1.0);
      }`,
  });
}

// --- moving it all ------------------------------------------------------------------

/** The Seven Oaks neon seal, on the outside wall over the door. */
function sealMaterial(): THREE.MeshBasicMaterial {
  const [c, ctx] = canvas(512, 512);
  if (ctx) drawNeonSeal(ctx, 31, 31, 450);
  return new THREE.MeshBasicMaterial({ map: toTexture(c, 1, 1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(1.3, 1.3, 1.3) });
}

function setTime(m: THREE.ShaderMaterial, t: number) { m.uniforms.t.value = t; }
function setUniform(m: THREE.ShaderMaterial, name: string, v: number) { m.uniforms[name].value = v; }
function animate(t: Terrace, time: number, glow: number) {
  t.sway.value = time;
  t.bulbs.uniforms.glow.value = glow;
}
/** Still for a while outside: fireflies come over. Moving on: they leave. */
interface Calm { x: number; z: number; still: number; calm: number }
const facing = new THREE.Vector3();
function settle(c: Calm, m: THREE.ShaderMaterial, x: number, z: number, camera: THREE.Camera, dt: number) {
  const moved = Math.hypot(x - c.x, z - c.z);
  c.x = x;
  c.z = z;
  c.still = moved > 0.004 || !isOutside(x) ? 0 : c.still + dt;
  c.calm = Math.min(1, Math.max(0, c.calm + (c.still > 3 ? dt / 9 : c.still > 0.3 ? 0 : -dt / 3)));
  m.uniforms.calm.value = c.calm;
  // they circle where you settled, and are left behind when you walk off
  camera.getWorldDirection(facing);
  const look = Math.atan2(facing.z, facing.x);
  if (c.still > 0.3 && c.calm < 0.02) {
    (m.uniforms.me.value as THREE.Vector3).set(x, terraceHeightAt(x, z), z);
    m.uniforms.ahead.value = look;
  } else {
    m.uniforms.ahead.value += wrapAngle(look - m.uniforms.ahead.value) * Math.min(1, dt * 0.25);
  }
}
function setLight(l: THREE.PointLight | null, v: number) { if (l) l.intensity = v; }

/** Seconds between shooting stars, and how long one takes. */
const STAR_EVERY = 47;
const STAR_TIME = 0.9;

export default function Garden({ quality, selfRef, sky }: { quality: Quality; selfRef: MutableRefObject<SelfState>; sky: MutableRefObject<Sky> }) {
  const low = quality === 'low';
  const terrace = useMemo(() => buildTerrace(low), [low]);
  useEffect(() => () => terrace.dispose(), [terrace]);
  const fx = useMemo(() => {
    const orbs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, low ? 20 : 32, low ? 14 : 22), orbMaterial(), ORBS.length);
    ORBS.forEach((o, i) => orbs.setMatrixAt(i, new THREE.Matrix4().makeScale(o.r, o.r, o.r).setPosition(o.x, o.y, o.z)));
    orbs.computeBoundingSphere();
    return {
      sky: skyMaterial(), dome: new THREE.SphereGeometry(95, 32, 20),
      flame: flameMaterial(), flames: flameGeometry(low),
      orbs,
      mote: moteMaterial(), motes: moteGeometry(low),
      haze: hazeMaterial(),
      seal: sealMaterial(),
    };
  }, [low]);
  useEffect(() => () => {
    fx.seal.map?.dispose();
    fx.seal.dispose();
    for (const x of [fx.sky, fx.dome, fx.flame, fx.flames, fx.mote, fx.motes, fx.haze, fx.orbs.geometry, fx.orbs.material as THREE.Material, fx.orbs]) x.dispose();
  }, [fx]);
  const fire = useRef<THREE.PointLight>(null);
  const beat = useRef(0);
  const calm = useRef<Calm>({ x: 0, z: 0, still: 0, calm: 0 });
  const heard = useRef(0);
  // The night outside, and the club's music heard through the doorway.
  useEffect(() => {
    const s = new GardenSound();
    gardenSound.current = s;
    return () => {
      gardenSound.current = null;
      s.dispose();
      music.player?.setPlace(1, 20000);
    };
  }, []);
  useEffect(() => { if (process.env.NODE_ENV !== 'production') Object.assign(window, { __gardenReady: true }); }, []);

  useFrame(({ clock, size, gl, camera }, dt) => {
    const t = clock.elapsedTime;
    const me = selfRef.current;
    settle(calm.current, fx.mote, me.x, me.z, camera, dt);
    heard.current += dt;
    if (heard.current > 0.1) {
      const p = musicOutside(me.x, me.z);
      music.player?.setPlace(p.level, p.cutoff);
      gardenSound.current?.update(me.x, me.z, music.player?.loudness ?? 0.6, heard.current);
      heard.current = 0;
    }
    const pulse = Math.max(0, music.player?.pulse() ?? 0);
    beat.current += (pulse - beat.current) * Math.min(1, dt * 7);
    // the bulbs breathe a little with the music
    animate(terrace, t, 0.94 + 0.05 * Math.sin(t * 0.7) + 0.2 * beat.current);
    setTime(fx.sky, t);
    const s = t % STAR_EVERY;
    setUniform(fx.sky, 'shoot', s < STAR_TIME ? s / STAR_TIME : -1);
    setTime(fx.flame, t);
    setUniform(fx.flame, 'beat', beat.current);
    setTime(fx.orbs.material as THREE.ShaderMaterial, t);
    setTime(fx.mote, t);
    setUniform(fx.mote, 'px', size.height * gl.getPixelRatio() * 0.8);
    setTime(fx.haze, t);
    setLight(fire.current, 16 + 2.2 * Math.sin(t * 9.1) + 0.8 * Math.sin(t * 14.7 + 1) + 1.5 * beat.current);
  });

  return (
    <group>
      <mesh material={fx.sky} geometry={fx.dome} position={[12, 0, 0]} renderOrder={-10} userData={{ noBake: true }} frustumCulled={false} />
      <primitive object={terrace.group} />
      <mesh geometry={fx.flames} material={fx.flame} frustumCulled={false} renderOrder={6} userData={{ noBake: true }} />
      <primitive object={fx.orbs} userData={{ noBake: true }} />
      <points geometry={fx.motes} material={fx.mote} frustumCulled={false} renderOrder={7} userData={{ noBake: true }} />
      <WishLanterns sky={sky} />
      <mesh material={fx.haze} position={[GATE.x, 1.6, GATE.z + 2.2]} userData={{ noBake: true }}>
        <planeGeometry args={[8, 4]} />
      </mesh>
      <mesh material={fx.seal} position={[12.19, 5.25, 0]} rotation={[0, Math.PI / 2, 0]} renderOrder={4} userData={{ noBake: true }}>
        <planeGeometry args={[1.95, 1.95]} />
      </mesh>
      {/* real lights, so people outside are lit like the garden around them */}
      <pointLight ref={fire} position={[FIRE.x, DECK.height + 1, FIRE.z]} intensity={16} distance={9} decay={2} color="#ff9a55" />
      <pointLight position={[17.2, 3.2, 2.6]} intensity={26} distance={13} decay={2} color="#ffc489" />
    </group>
  );
}
