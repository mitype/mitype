// The planting on the terrace: hedges, roses, grasses, evergreens, blossom,
// the big shade tree, and the trees beyond the fence. Built and lit once.

import * as THREE from 'three';
import { Baker, C, LED, Scatter, V, limb, place, type LightField } from './gardenBake';
import { blossomTexture, foliageTexture, gardenBarkTexture, sprigTexture } from './gardenTextures';
import {
  BED_TREES, BLOSSOMS, DECK_PLANTERS, EVERGREENS, FENCE_LIGHTS, GAME_AREAS, GATE, HEDGES, PATHS, PATH_LIGHTS, SHADE_TREE, TERRACE, WISH,
  clearance, hedgeEdge, underfoot,
} from './gardenLayout';
import { seededRandom } from './lobbyMath';

/** What the planting needs from the builder. */
export interface Kit {
  low: boolean;
  field: LightField;
  group: THREE.Group;
  hard: Baker;
  rand: () => number;
  jitter: (c: THREE.Color, k: number) => THREE.Color;
  keep: <T extends { dispose: () => void }>(x: T) => T;
  addMesh: (b: Baker, m: THREE.Material, noBake?: boolean) => THREE.Mesh;
  plain: THREE.Material;
  sway: { value: number };
}

/** Leaves and grass live on their own layer: your view shows it, the club's mirror floor does not (it would draw them all twice). */
export const PLANT_LAYER = 1;

const Z = V(0, 0, 1);
const IDENTITY = new THREE.Matrix4();

export function* addPlants(kit: Kit): Generator<void, void> {
  const { low, field, group, rand, jitter, keep, addMesh, sway } = kit;
  const k = low ? 0.5 : 1;
  const grow = low ? 1.32 : 1;

  const small = new Scatter(field);    // hedges and topiary
  const broad = new Scatter(field);    // shrubs and tree leaves
  const distant = new Scatter(field);  // trees beyond the fence
  const needle = new Scatter(field);   // evergreens
  const blades = new Scatter(field);   // grasses and lawn
  const roses = new Scatter(field);
  const blossom = new Scatter(field);
  const cores = new Baker(field);      // solid foliage inside hedges and shrubs
  const wood = new Baker(field);

  const q = new THREE.Quaternion();
  const face = new THREE.Vector3();
  const spin = new THREE.Quaternion();
  /** A card facing roughly along (nx, ny, nz). */
  const cardAt = (x: number, y: number, z: number, nx: number, ny: number, nz: number, loose: number, size: number) => {
    face.set(nx + (rand() - 0.5) * loose, ny + (rand() - 0.5) * loose, nz + (rand() - 0.5) * loose).normalize();
    q.setFromUnitVectors(Z, face).multiply(spin.setFromAxisAngle(Z, rand() * 6.28));
    return new THREE.Matrix4().compose(V(x, y, z), q, V(size, size, size));
  };

  yield;
  // --- clipped hedges: solid leafy inside, dressed in small leaves ---------------
  const boxwood = C('#8ab058', 1.95);
  const inner = C('#7a9c50', 1.7);
  yield;
  for (const h of HEDGES) {
    yield;
    cores.box(h.x, h.h / 2 - 0.01, h.z, h.w - 0.05, h.h - 0.02, h.d - 0.05, inner, { seg: 0.24, tile: 0.55, wrap: 0.25 });
    const faces: Array<[number, () => [number, number, number, number, number, number]]> = [
      [h.w * h.d, () => [h.x + (rand() - 0.5) * h.w, h.h, h.z + (rand() - 0.5) * h.d, 0, 1, 0]],
      [h.w * h.h, () => [h.x + (rand() - 0.5) * h.w, rand() * h.h, h.z + h.d / 2, 0, 0, 1]],
      [h.w * h.h, () => [h.x + (rand() - 0.5) * h.w, rand() * h.h, h.z - h.d / 2, 0, 0, -1]],
      [h.d * h.h, () => [h.x + h.w / 2, rand() * h.h, h.z + (rand() - 0.5) * h.d, 1, 0, 0]],
      [h.d * h.h, () => [h.x - h.w / 2, rand() * h.h, h.z + (rand() - 0.5) * h.d, -1, 0, 0]],
    ];
    for (const [area, at] of faces) {
      for (let i = 0; i < area * 170 * k; i++) {
        const [x, y, z, nx, ny, nz] = at();
        small.put(cardAt(x - nx * 0.03, y - ny * 0.03, z - nz * 0.03, nx, ny, nz, 1.1, (0.16 + rand() * 0.07) * grow), jitter(boxwood, 0.5), nx, ny * 0.8 + 0.2, nz, 0.75 + rand() * 0.4);
      }
    }
    for (const [x, z] of hedgeEdge(h, 0.45)) kit.hard.box(x, 0.012, z, h.w > h.d ? 0.45 : 0.02, 0.018, h.w > h.d ? 0.02 : 0.45, C('#000'), { glow: C(LED, 1.7) });
  }

  /** A round leafy crown; `keepOut` skips leaves that would poke through something. */
  const crown = (into: Scatter, x: number, y: number, z: number, rx: number, ry: number, n: number, size: number, c: THREE.Color, hollow = 0.72, keepOut?: (px: number, py: number, pz: number, s: number) => boolean, most = 0) => {
    for (let i = 0; i < n * k; i++) {
      const u = rand() * 2 - 1;
      const a = rand() * 6.283;
      const s = Math.sqrt(1 - u * u);
      const d = hollow + (1 - hollow) * rand();
      const nx = s * Math.cos(a);
      const nz = s * Math.sin(a);
      const px = x + nx * rx * d;
      const py = y + u * ry * d;
      const pz = z + nz * rx * d;
      const sz = size * grow * (0.75 + rand() * 0.5);
      if (py < 0.03 || keepOut?.(px, py, pz, sz)) continue;
      into.put(cardAt(px, py, pz, nx, u, nz, 1.6, sz), jitter(c, 0.45), nx, u, nz, 0.45 + 0.6 * ((d - hollow) / (1 - hollow)), 0.55, most);
    }
  };
  /** Trees beyond the fence turn their leaves toward the garden: seen edge on, a leaf card is just a dark streak. */
  const farCrown = (x: number, y: number, z: number, rx: number, ry: number, n: number, size: number, c: THREE.Color, hollow: number, keepOut: (px: number, py: number, pz: number, s: number) => boolean) => {
    const fx = 27 - x;
    const fz = -5 - z;
    const fl = Math.hypot(fx, fz);
    for (let i = 0; i < n * k; i++) {
      const u = rand() * 2 - 1;
      const a = rand() * 6.283;
      const s = Math.sqrt(1 - u * u);
      const d = hollow + (1 - hollow) * rand();
      const nx = s * Math.cos(a);
      const nz = s * Math.sin(a);
      const px = x + nx * rx * d;
      const py = y + u * ry * d;
      const pz = z + nz * rx * d;
      const sz = size * grow * (0.75 + rand() * 0.5);
      if (py < 0.03 || keepOut(px, py, pz, sz)) continue;
      distant.put(cardAt(px, py, pz, fx / fl, 0.05, fz / fl, 0.75, sz), jitter(c, 0.45), nx, u, nz, 0.45 + 0.6 * ((d - hollow) / (1 - hollow)));
    }
  };
  /** Keeps bed plants on the garden side of the fence. */
  const inside = (px: number, _y: number, pz: number, s: number) => px < 12.3 + s / 2 || px > TERRACE.x1 - 0.06 - s / 2 || pz < TERRACE.z0 + 0.06 + s / 2 || pz > TERRACE.z1 - 0.06 - s / 2;

  const barkCol = C('#c9ab8c', 1.35);
  const green = C('#86a452', 0.95);
  yield;
  for (const t of BED_TREES) {
    yield;
    wood.add(limb([V(t.x, 0, t.z), V(t.x + 0.03, 0.9, t.z - 0.02), V(t.x - 0.02, 1.75, t.z + 0.03), V(t.x, 2.4, t.z)], 0.06, 0.04, 9, 14, 0.12), IDENTITY, barkCol, { wrap: 0.2 });
    crown(broad, t.x, 2.85, t.z, 0.82, 0.74, 640, 0.34, green, 0.55);
  }

  const ball = (x: number, z: number, r: number) => {
    cores.add(new THREE.IcosahedronGeometry(r * 0.94, 3), place(x, r * 0.93, z), inner, { tile: 0.55, wrap: 0.25 });
    crown(small, x, r * 0.95, z, r, r, 1700 * r * r, 0.15, boxwood, 0.95);
  };

  yield;
  // --- roses: real petals, not pictures -------------------------------------------
  const ROSE = ['#e8a08c', '#efb9a0', '#d97f7c', '#f0dcc2'];
  const rose = (x: number, y: number, z: number, nx: number, nz: number, s: number, c: string) => {
    face.set(nx + (rand() - 0.5) * 0.7, 0.45 + rand() * 0.5, nz + (rand() - 0.5) * 0.7).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), face).multiply(spin.setFromAxisAngle(V(0, 1, 0), rand() * 6.28));
    const open = 0.8 + rand() * 0.35;
    roses.put(new THREE.Matrix4().compose(V(x, y, z), turn, V(s * open, s, s * open)), jitter(C(c), 0.16), nx, 0.5, nz, 0.95, 0.7, 0.62);
  };
  /**
   * A shrub with a natural outline: a solid leafy heart, then rounded masses of
   * leaves of different sizes set round and on top of it.
   */
  const shrub = (x: number, z: number, w: number, h: number, c: THREE.Color, size = 0.2) => {
    cores.add(new THREE.IcosahedronGeometry(1, 2), place(x, h * 0.44, z).scale(V(w * 0.62, h * 0.42, w * 0.62)), c.clone().multiplyScalar(0.95), { tile: 0.5, wrap: 0.25 });
    const lobes = 7;
    const start = rand() * 6.28;
    for (let i = 0; i < lobes; i++) {
      // low ones spread out, high ones lean in
      const up = i / (lobes - 1);
      const a = start + i * 2.4;
      const out = w * (0.52 - 0.38 * up) * (0.8 + rand() * 0.4);
      const lr = w * (0.5 - 0.12 * up) * (0.85 + rand() * 0.3);
      crown(broad, x + Math.cos(a) * out, h * (0.24 + 0.56 * up), z + Math.sin(a) * out, lr, Math.min(lr * 0.9, h * 0.3), 250 * lr + 18, size * (0.85 + rand() * 0.3), jitter(c, 0.24).multiplyScalar(1.45), 0.5, inside);
    }
  };
  /** A point on a shrub's outside, facing (nx, nz) or anywhere on top. */
  const onShrub = (x: number, z: number, w: number, h: number): [number, number, number, number, number] => {
    const u = -0.15 + rand() * 1.0;
    const s = Math.sqrt(1 - u * u);
    const a = rand() * 6.28;
    return [x + Math.cos(a) * s * w * 0.9, h * (0.46 + 0.46 * u), z + Math.sin(a) * s * w * 0.9, Math.cos(a) * s, Math.sin(a) * s];
  };
  const bush = (x: number, z: number, r: number, h: number, c: string, n: number) => {
    shrub(x, z, r, h, C('#6f964a', 1.7), 0.18);
    for (let i = 0; i < n; i++) {
      const [px, py, pz, nx, nz] = onShrub(x, z, r, h);
      if (!inside(px, py, pz, 0.2)) rose(px, py, pz, nx, nz, 0.055 + rand() * 0.025, c);
    }
  };
  /** Hydrangeas: round heads of many small flowers. */
  const hydrangea = (x: number, z: number, r: number, h: number, c: string) => {
    shrub(x, z, r, h, C('#64904a', 1.6), 0.21);
    for (let i = 0; i < 9; i++) {
      const [px, py, pz] = onShrub(x, z, r, h);
      if (!inside(px, py, pz, 0.3)) crown(blossom, px, py + 0.02, pz, 0.085, 0.07, low ? 16 : 13, 0.085, C(c, 1.1), 0.6, undefined, 0.62);
    }
  };

  yield;
  // --- grasses ------------------------------------------------------------------------
  const tuft = keep(grassTuft(low ? 18 : 28));
  const grass = (x: number, z: number, y: number, s: number, c: string) => blades.put(place(x, y, z, 0, rand() * 6.28, 0, s), jitter(C(c), 0.3), 0, 0.8, 0, 1, 0.8);
  const clump = (x: number, z: number, s: number) => { for (let i = 0; i < 3; i++) grass(x + (rand() - 0.5) * 0.2 * s, z + (rand() - 0.5) * 0.2 * s, 0, s * (0.8 + rand() * 0.3), '#b9b47a'); };

  yield;
  for (const [x, z, r] of [[19.0, 2.4, 0.34], [20.1, 4.3, 0.38], [18.95, 6.6, 0.36], [20.1, 6.7, 0.32]] as const) ball(x, z, r);
  yield;
  for (const [i, [x, z]] of ([[19.1, 4.3], [20.0, 5.6], [19.0, 7.4], [20.1, 8.2]] as const).entries()) bush(x, z, 0.36, 0.7, ROSE[i % 4], 9);
  yield;
  for (const [x, z] of [[18.85, 5.2], [20.25, 3.3], [20.2, 7.5], [18.85, 8.3], [19.6, 2.4]] as const) clump(x, z, 0.85);

  yield;
  // --- the beds along the fence: tall at the back, low in front ------------------------
  const border = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.round(len / (low ? 0.84 : 0.7));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5 + (rand() - 0.5) * 0.3) / n;
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      const fx = x + nx * 0.36;
      const fz = z + nz * 0.36;
      // low plants run all along the front, so no bare soil shows
      for (const o of [-0.25, 0.2]) crown(broad, fx + nx * 0.1 - nz * o, 0.05, fz + nz * 0.1 + nx * o, 0.2, 0.13, 38, 0.13, C(i % 2 ? '#9dbb62' : '#7aa862', 2.0), 0.3);
      if (EVERGREENS.some((e) => Math.hypot(e.x - x, e.z - z) < 0.72)) { lavender(fx, fz); continue; }
      const light = FENCE_LIGHTS.some((f) => Math.abs(f.x - x) + Math.abs(f.z - z) < 1.0);
      const what = (i * 7 + Math.floor(rand() * 2)) % 6;
      const bx = x - nx * 0.06;
      const bz = z - nz * 0.06;
      if (light) { shrub(x, z, 0.4, 0.55, C('#86a152', 1.4), 0.17); clump(fx + nz * 0.36, fz + nx * 0.36, 0.5); }
      else if (what === 0) { shrub(bx, bz, 0.47, 1.25 + rand() * 0.25, C('#6b8f4a', 1.6), 0.22); clump(fx, fz, 0.6); }
      else if (what === 1) bush(bx, bz, 0.44, 0.95, ROSE[i % 4], 11);
      else if (what === 2) { clump(bx, bz, 1.2); ball(fx - nx * 0.05, fz - nz * 0.05, 0.24); }
      else if (what === 3) { shrub(bx, bz, 0.45, 1.5 + rand() * 0.25, C('#5f8648', 1.6), 0.21); lavender(fx, fz); }
      else if (what === 4) hydrangea(bx, bz, 0.46, 0.92, i % 3 ? '#c3ccff' : '#f4efff');
      else { shrub(bx, bz, 0.48, 0.95, C('#86a152', 1.4), 0.2); lavender(fx - nz * 0.3, fz - nx * 0.3); }
    }
    // ivy climbs the fence in drifts, and leaves the lights clear
    const phase = rand() * 6;
    for (let i = 0; i < len * 150 * k; i++) {
      const t = rand();
      const along = t * len;
      const reach = 0.35 + 1.75 * Math.pow(Math.max(0, 0.5 + 0.5 * Math.sin(along * 0.95 + phase) * Math.sin(along * 0.37 + phase * 2)), 2.2) + 0.12 * Math.sin(along * 5.3);
      const x = x0 + (x1 - x0) * t - nx * 0.58;
      const z = z0 + (z1 - z0) * t - nz * 0.58;
      const y = 0.15 + rand() * reach;
      if (reach < 0.55 || y > 2.15 || FENCE_LIGHTS.some((f) => Math.hypot(f.x - x, f.z - z) < 0.32 && y > 1.2)) continue;
      broad.put(cardAt(x, y, z, nx, 0.25, nz, 0.9, (0.13 + rand() * 0.07) * grow), jitter(C('#6a9a50', 1.7), 0.5), nx, 0.3, nz, 0.7 + rand() * 0.4);
    }
  };
  const lavender = (x: number, z: number) => {
    for (let i = 0; i < 3; i++) grass(x + (rand() - 0.5) * 0.22, z + (rand() - 0.5) * 0.22, 0, 0.42 + rand() * 0.1, i ? '#a796cf' : '#9db084');
  };
  border(TERRACE.x1 - 0.65, TERRACE.z0 + 1.3, TERRACE.x1 - 0.65, TERRACE.z1 - 0.9, -1, 0);
  border(12.9, TERRACE.z0 + 0.65, TERRACE.x1 - 0.2, TERRACE.z0 + 0.65, 0, 1);
  border(12.85, TERRACE.z0 + 1.4, 12.85, -9.4, 1, 0);
  border(20.95, TERRACE.z1 - 0.6, 28.4, TERRACE.z1 - 0.6, 0, -1);
  border(31.7, TERRACE.z1 - 0.6, TERRACE.x1 - 0.8, TERRACE.z1 - 0.6, 0, -1);
  yield;
  // the deep bed behind the rose wall
  for (let i = 0; i < 26 * (low ? 0.7 : 1); i++) {
    yield;
    const x = 12.7 + rand() * 7.8;
    const z = 9.3 + rand() * 2.3;
    crown(broad, x, 0.7 + rand() * 0.5, z, 0.55, 0.75, 130, 0.27, C('#648a48', 1.6), 0.3, inside);
  }

  yield;
  // deck planters: low shrubs with small pink flowers
  for (const p of DECK_PLANTERS) {
    yield;
    cores.box(p.x, p.h - 0.06, p.z, p.w - 0.3, 0.04, p.d - 0.3, C('#6b4e3a'), { tile: 0.55 });
    const n = Math.round(p.w * p.d * 1.9);
    for (let i = 0; i < n; i++) {
      const x = p.x + (rand() - 0.5) * (p.w - 0.42);
      const z = p.z + (rand() - 0.5) * (p.d - 0.42);
      crown(broad, x, p.h + 0.15, z, 0.24, 0.24, 60, 0.17, C('#7da350', 1.4), 0.3);
      for (let j = 0; j < 4; j++) rose(x + (rand() - 0.5) * 0.4, p.h + 0.3 + rand() * 0.12, z + (rand() - 0.5) * 0.4, rand() - 0.5, rand() - 0.5, 0.034, '#e58ba6');
    }
  }

  yield;
  // climbing roses over the wall behind the lounge, and over the gate's arch
  const wallZ = 8.79;
  yield;
  for (let i = 0; i < 900 * k; i++) {
    yield;
    const x = 12.7 + rand() * 5.7;
    const reach = 1.0 + 1.2 * Math.abs(Math.sin(x * 1.35 + 0.6)) + Math.sin(x * 4.1) * 0.15;
    const y = Math.pow(rand(), 0.8) * reach;
    broad.put(cardAt(x, y + 0.1, wallZ - 0.06 - rand() * 0.16, 0, 0.25, -1, 0.9, (0.18 + rand() * 0.08) * grow), jitter(C('#6f964a', 1.7), 0.5), 0, 0.3, -1, 0.7 + rand() * 0.4);
    if (i % 9 === 0) rose(x, y + 0.12, wallZ - 0.19, 0, -1, 0.06 + rand() * 0.025, ROSE[Math.floor(rand() * 4)]);
  }
  yield;
  for (let i = 0; i < 640 * k; i++) {
    yield;
    const a = Math.PI * rand();
    const R = GATE.w / 2 + 0.1;
    const side = rand() < 0.42;
    const x = side ? GATE.x + (rand() < 0.5 ? -1 : 1) * (R + (rand() - 0.5) * 0.24) : GATE.x - Math.cos(a) * (R + (rand() - 0.5) * 0.3);
    const y = side ? 0.3 + rand() * 2.2 : 2.4 + Math.sin(a) * (0.95 + (rand() - 0.4) * 0.28);
    const front = rand() < 0.75 ? -1 : 1;
    broad.put(cardAt(x, y, GATE.z + front * (0.1 + rand() * 0.14), (x - GATE.x) * 0.3, 0.4, front, 1.5, (0.16 + rand() * 0.08) * grow), jitter(C('#6f964a', 1.7), 0.5), 0, 0.3, front, 0.75 + rand() * 0.4);
    if (i % 8 === 0) rose(x, y, GATE.z - 0.23, 0, -1, 0.055 + rand() * 0.025, ROSE[Math.floor(rand() * 4)]);
  }

  yield;
  // --- evergreens lit from below ----------------------------------------------------------
  for (const t of EVERGREENS) {
    yield;
    cores.add(new THREE.ConeGeometry(0.3, t.h * 0.94, 12, 10), place(t.x, t.h * 0.49, t.z), C('#4b6a3c'), { tile: 0.45, wrap: 0.3 });
    for (let i = 0; i < 620 * k; i++) {
      const u = Math.pow(rand(), 1.25);
      const r = 0.38 * Math.pow(1 - u, 0.75) * (0.85 + 0.25 * Math.sin(u * 22 + rand()));
      const a = rand() * 6.283;
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      needle.put(cardAt(t.x + nx * r, 0.12 + u * t.h, t.z + nz * r, nx, 0.7, nz, 0.7, (0.24 + rand() * 0.12) * grow * (1 - u * 0.45)), jitter(C('#7aa05c'), 0.4), nx, 0.25, nz, 0.7 + rand() * 0.45, 0.55, 0.7);
    }
  }

  yield;
  // --- short lawn tufts, so the grass has depth close to where people walk ---------------------
  const onGrass = (x: number, z: number) => {
    if (underfoot(x, z) !== 'grass' || clearance(x, z) < 0.04 || Math.hypot(x - WISH.x, z - WISH.z) < WISH.r + 0.2) return false;
    const s = GAME_AREAS.horseshoes;
    if (Math.abs(x - 36.5) < 1.1 && (z < s.z0 + 2.4 || z > s.z1 - 2.4) && z > s.z0 && z < s.z1) return false;
    return x > 12.4 && x < 41.8 && z > -21.8 && z < 11.8;
  };
  const nTufts = low ? 1500 : 9000;
  yield;
  for (let i = 0; i < nTufts; i++) {
    yield;
    const x = 12.3 + rand() * 29.4;
    const z = TERRACE.z0 + rand() * 34;
    if (onGrass(x, z)) blades.put(place(x, -0.015, z, 0, rand() * 6.28, 0, 0.05 + rand() * 0.03), jitter(C('#7a9c50', 0.85), 0.3), 0, 1, 0, 0.85, 0.6);
  }
  yield;
  // longer grass against the edges of the paths, where a mower misses it
  const edges: Array<[number, number, number, number]> = [
    [PATHS.games[0] - 0.14, -20.5, PATHS.games[0] - 0.14, -1.7], [PATHS.games[1] + 0.14, -20.5, PATHS.games[1] + 0.14, -1.7],
    [21, 1.62, 28.6, 1.62], [31.55, 1.8, 31.55, 7.1], [31.55, 9.2, 31.55, 10.7], [31.6, 7.15, 33.6, 7.15],
  ];
  yield;
  for (const [x0, z0, x1, z1] of edges) {
    yield;
    const n = Math.hypot(x1 - x0, z1 - z0) * (low ? 3 : 8);
    for (let i = 0; i < n; i++) {
      const t = rand();
      const x = x0 + (x1 - x0) * t + (rand() - 0.5) * 0.05;
      const z = z0 + (z1 - z0) * t + (rand() - 0.5) * 0.05;
      if (clearance(x, z) > 0.02) blades.put(place(x, -0.01, z, 0, rand() * 6.28, 0, 0.075 + rand() * 0.05), jitter(C('#7a9c50'), 0.35), 0, 1, 0, 0.9, 0.6);
    }
  }
  yield;
  for (const p of PATH_LIGHTS) if (clearance(p.x, p.z) > 0.15) grass(p.x + 0.12, p.z + 0.1, 0, 0.2, '#8fa35c');

  yield;
  // --- the big shade tree over the deck -----------------------------------------------------------
  const tx = SHADE_TREE.x;
  const tz = SHADE_TREE.z;
  const trunkTop = V(tx + 0.5, 3.1, tz + 0.35);
  wood.add(limb([V(tx - 0.12, 0, tz - 0.05), V(tx, 0.9, tz), V(tx + 0.18, 2, tz + 0.12), trunkTop], SHADE_TREE.r, 0.24, low ? 16 : 28, low ? 20 : 40, 0.13), IDENTITY, barkCol, { wrap: 0.25 });
  yield;
  // roots that spread into the ground
  for (let i = 0; i < 6; i++) {
    yield;
    const a = i * 1.05 + 0.3;
    wood.add(limb([V(tx - 0.1, 0.42, tz - 0.04), V(tx - 0.1 + Math.cos(a) * 0.36, 0.13, tz - 0.04 + Math.sin(a) * 0.36), V(tx - 0.1 + Math.cos(a) * 0.72, -0.05, tz - 0.04 + Math.sin(a) * 0.72)], 0.15, 0.05, 8, 8, 0.1), IDENTITY, barkCol, { wrap: 0.25 });
  }
  const arms: Array<{ pts: THREE.Vector3[]; r: number }> = [
    { pts: [trunkTop.clone().add(V(-0.05, -0.3, 0)), V(22.0, 4.15, -6.7), V(23.1, 4.75, -5.6), V(24.8, 5.35, -4.4)], r: 0.17 },
    { pts: [trunkTop.clone().add(V(-0.05, -0.2, 0)), V(21.6, 4.6, -7.9), V(23.2, 5.7, -8.6), V(25, 6.3, -8.4)], r: 0.14 },
    { pts: [trunkTop.clone().add(V(-0.1, -0.3, 0)), V(20.6, 4.3, -6.6), V(19.6, 5.3, -5.2), V(18.6, 5.8, -4.2)], r: 0.15 },
    { pts: [trunkTop.clone().add(V(-0.1, -0.2, 0)), V(20.7, 4.7, -8.2), V(19.6, 5.8, -8.9), V(18.2, 6.2, -9.4)], r: 0.13 },
    { pts: [trunkTop.clone().add(V(0, -0.2, 0)), V(21.5, 5, -7), V(21.8, 6.4, -6.6), V(22, 7.3, -6.4)], r: 0.16 },
  ];
  /** Twigs along a branch, each ending in a cloud of leaves or blossom. */
  const dress = (pts: THREE.Vector3[], r: number, twigs: number, from: number, spread: number, leafy: (x: number, y: number, z: number) => void) => {
    wood.add(limb(pts, r, r * 0.24, low ? 8 : 12, low ? 14 : 26, 0.12), IDENTITY, barkCol, { wrap: 0.25 });
    const curve = new THREE.CatmullRomCurve3(pts);
    for (let i = 0; i < twigs; i++) {
      const p = curve.getPoint(from + (i / Math.max(1, twigs - 1)) * (1 - from));
      const e = p.clone().add(V((rand() - 0.5) * 2 * spread, (0.3 + rand() * 0.75) * spread, (rand() - 0.5) * 2 * spread));
      wood.add(limb([p, p.clone().lerp(e, 0.5).add(V(0, 0.12 * spread, 0)), e], r * 0.22, 0.01, 5, 6), IDENTITY, barkCol, { wrap: 0.25 });
      leafy(e.x, e.y + 0.1, e.z);
    }
  };
  const canopy = C('#8aa95a', 1.7);
  yield;
  for (const a of arms) dress(a.pts, a.r, 6, 0.45, 1, (x, y, z) => crown(broad, x, y, z, 0.95, 0.6, 175, 0.44, canopy, 0.2));

  yield;
  // --- blossom trees -----------------------------------------------------------------------------------
  const pink = C('#ffe2e8', 2.3);
  yield;
  for (const t of BLOSSOMS) {
    yield;
    const s = t.s;
    const at = (x: number, y: number, z: number) => V(t.x + x * s, y * s, t.z + z * s);
    const fork = at(0.12, 1.35, 0.05);
    wood.add(limb([at(-0.1, -0.02, 0), at(-0.02, 0.45, 0.04), at(0.1, 0.95, -0.03), fork], 0.17 * s, 0.12 * s, 14, 20, 0.14), IDENTITY, C('#a18d84', 1.2), { wrap: 0.25 });
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047 + 0.4 + (rand() - 0.5) * 0.3;
      const reach = 1.35 + rand() * 0.45;
      const rise = i % 2 ? 1.5 : 1.0;
      const c = Math.cos(a);
      const z = Math.sin(a);
      dress([
        fork.clone().add(V(0, -0.12 * s, 0)), at(0.12 + c * reach * 0.4, 1.75 + rise * 0.25, z * reach * 0.4),
        at(0.12 + c * reach * 0.8, 2.05 + rise * 0.55, z * reach * 0.8), at(0.12 + c * reach * 1.2, 2.2 + rise * 0.75, z * reach * 1.2),
      ], 0.085 * s, 5, 0.4, 0.5 * s, (x, y, zz) => crown(blossom, x, y, zz, 0.52 * s, 0.4 * s, 88, 0.27 * s, pink, 0.2, inside, 0.86));
    }
    crown(blossom, t.x + 0.12, 2.95 * s, t.z, 0.8 * s, 0.6 * s, 170, 0.27 * s, pink, 0.2, undefined, 0.86);
    // fallen petals on the grass
    for (let i = 0; i < 90 * k; i++) {
      const a = rand() * 6.28;
      const d = Math.pow(rand(), 0.6) * 2.3 * s;
      const x = t.x + Math.cos(a) * d;
      const z = t.z + Math.sin(a) * d;
      if (z > TERRACE.z1 - 0.2 || x > TERRACE.x1 - 0.2) continue;
      kit.hard.add(new THREE.CircleGeometry(0.016 + rand() * 0.01, 5), place(x, 0.022, z, -Math.PI / 2 + (rand() - 0.5) * 0.5, rand() * 6), jitter(C('#f0b7c2'), 0.2));
    }
  }

  yield;
  // --- trees beyond the fence, dark against the sky ---------------------------------------------------------
  const far = C('#6f8a68', 2.3);
  const clearOfFence = (px: number, _y: number, pz: number, s: number) => {
    const m = s * 0.72;
    return px < TERRACE.x1 + m && pz > TERRACE.z0 - m && pz < TERRACE.z1 + m && px > 12.2 - m;
  };
  const treeRand = seededRandom(515);
  const outside: Array<[number, number, number, number]> = [];
  const ring = (x: number, z: number) => { const h = 4.2 + treeRand() * 2.0; outside.push([x, z, h, h * (0.4 + treeRand() * 0.07)]); };
  yield;
  for (let x = 10; x < 47; x += 3.7) ring(x + (treeRand() - 0.5) * 1.4, TERRACE.z0 - 3.0 - treeRand() * 1.6);
  yield;
  for (let z = -19.5; z < 12; z += 3.7) if (Math.abs(z - 1) > 2.6) ring(TERRACE.x1 + 3.0 + treeRand() * 1.8, z + (treeRand() - 0.5) * 1.4);
  yield;
  for (const x of [13.8, 17.6, 21.4, 25.2, 35.2, 39.2, 43.2]) ring(x, TERRACE.z1 + 3.0 + treeRand() * 1.4);
  ring(24.6, 18.4);
  ring(37.2, 18.6);
  yield;
  for (const [x, z, h, r] of outside) {
    yield;
    wood.add(limb([V(x, 0, z), V(x + 0.1, h * 0.4, z), V(x, h * 0.85, z + 0.1)], 0.2, 0.1, 6, 5, 0.1), IDENTITY, C('#4a3d34'));
    farCrown(x, h, z, r, r * 0.86, 250, 0.8, far, 0.4, clearOfFence);
    farCrown(x + (rand() - 0.5) * 2, 2.1 + rand() * 0.8, z + (rand() - 0.5) * 1.2, r * 1.1, 1.3, 140, 0.8, far, 0.4, clearOfFence);
    farCrown(x + (rand() - 0.5) * r * 1.4, h - r * 0.55, z + (rand() - 0.5) * r * 1.4, r * 0.75, r * 0.6, 100, 0.75, far, 0.45, clearOfFence);
  }

  yield;
  // --- into the scene -----------------------------------------------------------------------------------------
  addMesh(cores, keep(new THREE.MeshBasicMaterial({ vertexColors: true, map: keep(foliageTexture()) })));
  yield;
  addMesh(wood, keep(new THREE.MeshBasicMaterial({ vertexColors: true, map: keep(gardenBarkTexture()) })));
  const swaying = (map: THREE.Texture, amount: number) => {
    const m = keep(new THREE.MeshBasicMaterial({ map: keep(map), alphaTest: 0.42, side: THREE.DoubleSide }));
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uSway = sway;
      sh.uniforms.uFar = { value: amount };
      sh.vertexShader = `uniform float uSway; uniform float uFar;\n${sh.vertexShader}`.replace(
        '#include <project_vertex>',
        `#ifdef USE_INSTANCING
           float ph = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 1.3;
           transformed.xy += vec2(sin(uSway * 1.1 + ph), cos(uSway * 0.9 + ph * 1.4)) * uFar * (0.4 + position.y);
         #endif
         #include <project_vertex>`,
      );
    };
    m.customProgramCacheKey = () => 'garden-leaf';
    return m;
  };
  const card = keep(new THREE.PlaneGeometry(1, 1));
  const inst = (s: Scatter, g: THREE.BufferGeometry, m: THREE.Material) => {
    for (const x of s.build(g, m)) { x.userData.noBake = true; keep(x); group.add(x); }
  };
  inst(small, card, swaying(sprigTexture(3, 190, 25, 0.66), 0.012));
  inst(broad, card, swaying(sprigTexture(9, 120, 36, 0.5), 0.045));
  inst(distant, card, swaying(sprigTexture(14, 230, 21, 0.52), 0.05));
  inst(needle, card, swaying(sprigTexture(21, 260, 40, 0.13), 0.02));
  inst(blossom, card, swaying(blossomTexture(), 0.035));
  inst(roses, keep(roseGeometry(low)), keep(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  const bladeMat = keep(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  bladeMat.onBeforeCompile = (sh) => {
    sh.uniforms.uSway = sway;
    sh.vertexShader = `uniform float uSway;\n${sh.vertexShader}`.replace('#include <project_vertex>', `#ifdef USE_INSTANCING
      float ph = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 1.3;
      transformed.x += sin(uSway * 1.3 + ph) * 0.07 * position.y * position.y;
    #endif
    #include <project_vertex>`);
  };
  inst(blades, tuft, bladeMat);
}

/** One rose, 1 unit in radius: a tight spiral heart, then wider rings of curled petals. */
function roseGeometry(low: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const rand = seededRandom(5);
  /** One curved petal: leaning out by `lean`, wrapped round by `wide` radians. */
  const petal = (a: number, r: number, h: number, lean: number, wide: number, y0: number, tone: number) => {
    const nu = low ? 2 : 4;
    const nv = low ? 2 : 4;
    const base = pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      for (let i = 0; i <= nu; i++) {
        const u = (i / nu) * 2 - 1;
        // broad and rounded, with a lip that rolls outward
        const ang = a + u * wide * (0.55 + 0.45 * Math.sin(Math.min(1, v * 1.25) * 1.57));
        const out = r * (0.32 + 0.68 * Math.sin(v * 1.57)) + lean * v * v + 0.06 * u * u * v;
        const y = y0 + h * v * (1 - 0.16 * u * u) - lean * 0.55 * v * v * v;
        pos.push(Math.cos(ang) * out, y, Math.sin(ang) * out);
        // deep in the folds is darker and richer, the lip pale
        const l = tone * (0.42 + 0.62 * v * v + 0.06 * Math.abs(u));
        col.push(l, l * (0.62 + 0.38 * v), l * (0.62 + 0.38 * v));
        if (i < nu && j < nv) { const p = base + j * (nu + 1) + i; idx.push(p, p + 1, p + nu + 1, p + 1, p + nu + 2, p + nu + 1); }
      }
    }
  };
  for (let i = 0; i < 3; i++) petal(i * 2.09, 0.2, 0.62, 0.02, 1.25, 0.18, 0.72);
  for (let i = 0; i < (low ? 4 : 5); i++) petal(i * (6.283 / (low ? 4 : 5)) + 0.5, 0.42, 0.62, 0.14, 0.82, 0.08, 0.86 + rand() * 0.08);
  for (let i = 0; i < 5; i++) petal(i * 1.257 + 0.9, 0.64, 0.5, 0.38, 0.72, 0, 0.98 + rand() * 0.08);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** One clump of arching grass, about 1 m tall. */
function grassTuft(n: number): THREE.BufferGeometry {
  const rand = seededRandom(77);
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let b = 0; b < n; b++) {
    const a = rand() * 6.283;
    const lean = 0.12 + rand() * 0.42;
    const h = 0.55 + rand() * 0.5;
    const w = 0.012 + rand() * 0.008;
    const base = pos.length / 3;
    const N = 3;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const r = 0.04 + lean * t * t;
      const y = h * t * (1 - 0.22 * t * t);
      const ww = w * (1 - t * 0.92);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      pos.push(x - Math.sin(a) * ww, y, z + Math.cos(a) * ww, x + Math.sin(a) * ww, y, z - Math.cos(a) * ww);
      const l = 0.35 + 0.75 * t;
      col.push(l, l, l * 0.9, l, l, l * 0.9);
      if (i < N) { const o = base + i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
