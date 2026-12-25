// The gentle giant: once on every ride something very large and very calm
// comes up from behind, passes under the canoe with its lights glowing, and
// goes on ahead into the dark. Everyone aboard sees it at the same moment,
// because when it comes is worked out from the ride itself.
//
// An original creature: a long soft body between two slow wings, a trailing
// ribbon of a tail, and rows of small lights that ripple from nose to tail.

import * as THREE from 'three';
import { AIR, AIR_GLSL } from './forestKit';
import { NOISE } from './gardenSky';
import { WATER_Y, canoeTrack, rideDistance } from './forestPath';

/** Seconds from the first glimpse to the last. */
export const GIANT_TIME = 21;
const LONG = 10.5;
/** How many points of its back are worked out each frame. */
const SPINE = 24;
/** Metres along the ride where it can happen: wide, open water. */
const PLACES = [58, 146] as const;

/** Which of its places this ride gets. */
export function giantPlace(ride: string): number {
  let h = 7;
  for (let i = 0; i < ride.length; i++) h = (h * 31 + ride.charCodeAt(i)) >>> 0;
  return PLACES[h % PLACES.length];
}
/** Seconds since it first showed on this ride (below 0: not yet). */
export function giantAge(slot: number, ride: string, sec: number): number {
  const at = giantPlace(ride);
  // the canoe is at full speed there, so seconds follow metres
  return (rideDistance(slot, sec) - at) / 1.55;
}
/** How far its nose is in front of the middle of the canoe, `t` seconds in. */
export function giantAhead(t: number): number {
  const k = t / GIANT_TIME;
  // catches up, lingers right underneath, then draws away
  return -10 + 31 * (1.7 * k - 2.1 * k * k + 1.4 * k * k * k);
}
/** 0 to 1: how near the surface it is. */
export function giantRise(t: number): number {
  const s = (a: number, b: number, v: number) => { const q = Math.min(1, Math.max(0, (v - a) / (b - a))); return q * q * (3 - 2 * q); };
  return s(0, 4.5, t) * (1 - s(GIANT_TIME - 6, GIANT_TIME, t));
}

export interface Giant { mesh: THREE.Mesh; /** Puts it where it is `t` seconds in, for a canoe `sec` into its ride. */ swim: (slot: number, sec: number, t: number) => void; dispose: () => void }

export function buildGiant(low: boolean): Giant {
  const nu = low ? 14 : 24; const nv = low ? 48 : 80;
  const pos: number[] = []; const idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    pos.push((i / nu) * 2 - 1, 0, j / nv);
    if (i < nu && j < nv) { const q = j * (nu + 1) + i; idx.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(idx);
  const spine = Array.from({ length: SPINE }, () => new THREE.Vector4());
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { ...AIR, spine: { value: spine }, rise: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform vec4 spine[${SPINE}]; uniform float t;
      varying vec2 q; varying vec3 vP; varying float vLift;
      /** Half its width, nose (0) to tail (1), before the wings beat. */
      float wide(float s) {
        float head = 0.62 * sqrt(clamp(s / 0.10, 0.0, 1.0));
        float body = mix(head, 0.34, smoothstep(0.10, 0.62, s)) * (1.0 - smoothstep(0.55, 1.0, s) * 0.86);
        float wing = 1.95 * smoothstep(0.09, 0.27, s) * pow(1.0 - smoothstep(0.25, 0.60, s), 1.4);
        float fluke = 0.42 * exp(-pow((s - 0.90) / 0.045, 2.0));
        return body + wing + fluke;
      }
      void main() {
        float s = position.z; float u = position.x;
        float f = s * ${(SPINE - 1).toFixed(1)}; int i = int(min(floor(f), ${(SPINE - 2).toFixed(1)})); vec4 a = mix(spine[i], spine[i + 1], f - float(i));
        vec2 along = normalize(a.zw); vec2 side = vec2(-along.y, along.x);
        // two slow strokes of the wings, running out to the tips
        float beat = sin(t * 1.05 - s * 5.0 - abs(u) * 1.3); vLift = beat * abs(u) * smoothstep(0.08, 0.25, s) * (1.0 - smoothstep(0.5, 0.65, s));
        float w = wide(s) * (1.0 - 0.17 * max(0.0, beat) * smoothstep(0.1, 0.25, s) * (1.0 - smoothstep(0.45, 0.62, s)));
        vec2 p = a.xy + side * (u * w + 0.26 * s * s * sin(t * 1.3 - s * 6.0));
        // the wing tips trail behind
        p -= along * abs(u) * abs(u) * smoothstep(0.10, 0.30, s) * (1.0 - smoothstep(0.40, 0.62, s)) * 0.95;
        q = vec2(u, s); vP = vec3(p.x, ${(WATER_Y + 0.0045).toFixed(4)}, p.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${AIR_GLSL}
      uniform float rise; varying vec2 q; varying vec3 vP; varying float vLift;
      float dot2(vec2 p, float r) { return smoothstep(r, r * 0.25, length(p)); }
      void main() {
        arrive();
        // seen through moving water: everything wavers, more the deeper it is
        vec2 wob = (vec2(vn(vP.xz * 2.2 + t * 0.35), vn(vP.zx * 2.2 - t * 0.31)) - 0.5) * (0.10 + 0.16 * (1.0 - rise)) + (vec2(vn(vP.xz * 7.0 + t * 0.6), vn(vP.zx * 7.0 - t * 0.5)) - 0.5) * 0.05;
        float u = q.x + wob.x; float s = q.y + wob.y * 0.25; float au = abs(u);
        float wingy = smoothstep(0.10, 0.26, s) * (1.0 - smoothstep(0.46, 0.62, s));
        // the body: a soft deep glow, fuller along the back, thinning into the wings
        float rim = 1.0 - smoothstep(0.80, 1.0, au);
        float ends = smoothstep(0.0, 0.03, s) * (1.0 - smoothstep(0.96, 1.0, s));
        float back = exp(-au * au * mix(2.6, 26.0, wingy));
        vec3 deepC = mix(vec3(0.015, 0.16, 0.27), vec3(0.08, 0.08, 0.34), smoothstep(0.2, 0.85, s));
        vec3 c = deepC * (0.30 + 0.75 * back + 0.25 * max(vLift, 0.0));
        // fine ribs fan out through the wings
        float fan = pow(abs(sin((s * 34.0 - au * 5.5) + sin(au * 4.0))), 9.0) * wingy * smoothstep(0.10, 0.35, au) * (1.0 - smoothstep(0.7, 0.98, au));
        c += vec3(0.05, 0.42, 0.55) * fan * 0.34;
        // the edge of the wings catches light
        c += vec3(0.10, 0.62, 0.72) * smoothstep(0.74, 0.90, au) * (1.0 - smoothstep(0.90, 1.0, au)) * (0.28 + 0.4 * wingy);
        // lights: a line down the back, and two arcs on each wing, rippling nose to tail
        float wave = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * 1.9 - s * 13.0), 3.0);
        float cell = fract(s * 26.0) - 0.5; float line = dot2(vec2(cell, u / mix(0.40, 0.075, wingy) ), 0.42) * smoothstep(0.05, 0.10, s);
        float a1 = 0.40 + 0.10 * sin(s * 20.0); float c2 = fract(s * 40.0) - 0.5; float arc = (dot2(vec2(c2, (au - a1) * 13.0), 0.40) + 0.8 * dot2(vec2(c2, (au - a1 - 0.24) * 16.0), 0.34)) * wingy;
        c += vec3(0.55, 1.0, 0.95) * line * wave * 1.15 + vec3(0.62, 0.72, 1.0) * arc * wave * 0.95;
        // two kind eyes, half closed
        float eye = dot2(vec2((s - 0.055) * 40.0, (au - 0.62) * 5.5), 0.62);
        c += vec3(1.0, 0.82, 0.48) * eye * 0.95;
        float a = rim * ends * rise;
        // broken by the ripples on the surface above it
        a *= 0.74 + 0.5 * vn(vP.xz * 5.0 + vec2(t * 0.8, -t * 0.6)) ;
        // it glows; the night air only takes light away from it
        float d = distance(vP, cameraPosition);
        gl_FragColor = vec4(c * a * exp(-max(d - 6.0, 0.0) * 0.045), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.visible = false;
  const swim: Giant['swim'] = (slot, sec, t) => {
    const rise = giantRise(t);
    mesh.visible = rise > 0.002;
    if (!mesh.visible) return;
    material.uniforms.rise.value = rise;
    const { pts, length } = canoeTrack(slot);
    const step = length / (pts.length - 1);
    const nose = rideDistance(slot, sec) + giantAhead(t);
    // a little to one side of the canoe, so both riders can look down on it
    const off = 0.55 * Math.sin(t * 0.33 + 0.6);
    for (let i = 0; i < SPINE; i++) {
      const f = Math.min(pts.length - 2, Math.max(1, (nose - (i / (SPINE - 1)) * LONG) / step));
      const k = Math.floor(f); const a = pts[k]; const b = pts[Math.min(pts.length - 1, k + 1)]; const q = f - k;
      const w = 9; const p0 = pts[Math.max(0, k - w)]; const p1 = pts[Math.min(pts.length - 1, k + w)];
      const dx = p1.x - p0.x; const dz = p1.z - p0.z; const l = Math.hypot(dx, dz) || 1;
      spine[i].set(a.x + (b.x - a.x) * q - (dz / l) * off, a.z + (b.z - a.z) * q + (dx / l) * off, dx / l, dz / l);
    }
  };
  return { mesh, swim, dispose: () => { geometry.dispose(); material.dispose(); } };
}
