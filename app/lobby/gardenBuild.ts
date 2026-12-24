// Builds the terrace: every wall, slab, cushion, tree and leaf, lit by the
// lamps around it (see gardenBake.ts). Called once when the garden loads.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Baker, LightField, Scatter, lamp, limb, place, type Lamp } from './gardenBake';
import { flagstoneTexture, lawnTexture, pebbleTexture, roseTexture, screenTexture, sprigTexture } from './gardenTextures';
import {
  BED_TREES, DECK, DECK_BENCHES, DECK_PLANTERS, DECK_STEPS, FIRE, GARDEN_DOOR, GATE, HEDGES, LANTERNS,
  LOUNGE_TABLE, POSTS, SECTIONAL, SHADE_TREE, STRINGS, TERRACE,
} from './gardenLayout';
import type { Box } from './clubLayout';
import { barkTexture } from './atriumTextures';
import { ROOM, seededRandom } from './lobbyMath';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const C = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);

const AMBER = '#ffbd74';
const CANDLE = '#ffab58';
const LED = '#ffcf86';

/** The hanging orbs: offset from the ring's centre, height and size. */
export const ORB_RING = { x: 23.45, y: 3.95, z: -5.25, r: 0.95 } as const;
export const ORBS = [
  { a: 0.3, y: 3.15, r: 0.24 }, { a: 1.55, y: 2.72, r: 0.3 }, { a: 2.75, y: 3.3, r: 0.19 },
  { a: 3.95, y: 2.86, r: 0.27 }, { a: 5.2, y: 3.42, r: 0.17 },
].map((o) => ({ x: ORB_RING.x + Math.cos(o.a) * ORB_RING.r, z: ORB_RING.z + Math.sin(o.a) * ORB_RING.r, y: o.y, r: o.r }));

/** A point along a hanging string. */
function onString(s: (typeof STRINGS)[number], t: number): THREE.Vector3 {
  return V(
    s.a[0] + (s.b[0] - s.a[0]) * t,
    s.a[1] + (s.b[1] - s.a[1]) * t - s.sag * 4 * t * (1 - t),
    s.a[2] + (s.b[2] - s.a[2]) * t,
  );
}

function stringLength(s: (typeof STRINGS)[number]): number {
  return Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1], s.a[2] - s.b[2]);
}

const CYPRESSES = [{ x: 26.35, z: 0.6, h: 2.9 }, { x: 26.4, z: 2.1, h: 3.3 }, { x: 26.35, z: 3.6, h: 2.8 }];
/** Screens on the fence behind the fire benches: centre, width, and which way they face. */
const SCREENS = [
  { x: 22.55, z: -8.64, r: 0 }, { x: 24.0, z: -8.64, r: 0 }, { x: 25.45, z: -8.64, r: 0 },
  { x: 26.86, z: -6.6, r: -Math.PI / 2 }, { x: 26.86, z: -5.15, r: -Math.PI / 2 }, { x: 26.86, z: -3.7, r: -Math.PI / 2 },
];
const SCREEN_SIZE = { w: 1.15, h: 0.86, y: 1.74 };
const EAVE_ZS = Array.from({ length: 8 }, (_, i) => -7.6 + i * 2.17).filter((z) => Math.abs(z) > 1.2);

function buildLamps(): Lamp[] {
  const out: Lamp[] = [];
  // strings: one lamp stands in for every few bulbs
  for (const s of STRINGS) {
    const n = Math.max(3, Math.round(stringLength(s) / 1.25));
    for (let i = 0; i < n; i++) {
      const p = onString(s, (i + 0.5) / n);
      out.push(lamp(p.x, p.y, p.z, AMBER, 0.68, 6.5));
    }
  }
  // the fire
  out.push(lamp(FIRE.x, DECK.height + FIRE.h + 0.28, FIRE.z, '#ff8f45', 2.3, 7.5));
  for (const o of ORBS) out.push(lamp(o.x, o.y, o.z, '#ffb84d', 0.5, 4.5));
  // a small shaded lamp above each screen
  for (const s of SCREENS) {
    const nx = Math.sin(s.r);
    const nz = Math.cos(s.r);
    out.push(lamp(s.x + nx * 0.2, SCREEN_SIZE.y + 0.52, s.z + nz * 0.2, '#ffb050', 1.05, 2.4, { to: [s.x + nx * 0.12, 0, s.z + nz * 0.12], cone: 1.6 }));
  }
  // LED under the floating steps and the deck's edge
  const run = DECK_STEPS.depth;
  for (let k = 0; k <= DECK_STEPS.count; k++) {
    for (let x = DECK_STEPS.x0 + 0.2; x < DECK_STEPS.x1; x += 0.4) out.push(lamp(x, 0.06 + 0.1 * (DECK_STEPS.count - k), DECK.z1 + run * k + 0.05, LED, 0.13, 1.2));
  }
  // recessed lights in the planter walls
  for (const p of DECK_PLANTERS) {
    const long = p.d > p.w;
    const len = long ? p.d : p.w;
    const n = Math.max(1, Math.round(len / 1.5));
    for (let i = 0; i < n; i++) {
      const o = (i + 0.5) / n - 0.5;
      if (long) out.push(lamp(p.x - p.w / 2 - 0.1, 0.3, p.z + o * p.d, LED, 0.42, 1.9, { to: [p.x - p.w / 2 - 0.5, 0, p.z + o * p.d], cone: 1 }));
      else out.push(lamp(p.x + o * p.w, 0.3, p.z + p.d / 2 + 0.1, LED, 0.42, 1.9, { to: [p.x + o * p.w, 0, p.z + p.d / 2 + 0.5], cone: 1 }));
    }
  }
  // a glowing line at the foot of the hedges
  for (const h of HEDGES) for (const [x, z] of hedgeEdge(h, 0.45)) out.push(lamp(x, 0.07, z, LED, 0.12, 1.15));
  // uplights: evergreens, small trees, the big tree
  for (const t of CYPRESSES) out.push(lamp(t.x - 0.5, 0.12, t.z - 0.1, '#ffd27a', 5.5, 4.4, { to: [t.x, 1.9, t.z], cone: 5 }));
  for (const t of BED_TREES) out.push(lamp(t.x - 0.35, 0.15, t.z - 0.25, '#ffcf90', 1.9, 4.4, { to: [t.x, 2.4, t.z], cone: 4 }));
  out.push(lamp(21.35, 0.45, -7.15, '#ffcf9c', 1.8, 6.5, { to: [20.8, 3.4, -7.65], cone: 3 }));
  // lanterns
  for (const l of LANTERNS) out.push(lamp(l.x, 0.2 * l.s + 0.05, l.z, CANDLE, 0.36 * l.s, 2.4));
  out.push(lamp(LOUNGE_TABLE.x, LOUNGE_TABLE.h + 0.16, LOUNGE_TABLE.z, CANDLE, 0.3, 2.2));
  // downlights under the club's eave, and the glow from inside through the door
  for (const z of EAVE_ZS) out.push(lamp(12.75, 4.05, z, '#ffcb92', 4.2, 6, { to: [12.75, 0, z], cone: 7 }));
  out.push(lamp(12.3, 2.2, 0, '#ff7fae', 1.1, 4.5));
  out.push(lamp(12.9, 2.6, 0, '#ffc890', 2.4, 4.5, { to: [13.4, 0, 0], cone: 2 }));
  // something is glowing beyond the gate
  out.push(lamp(GATE.x, 0.9, GATE.z + 0.9, '#2fe0d0', 2.2, 4.6));
  out.push(lamp(GATE.x - 1.4, 0.5, GATE.z + 1.6, '#8a5cff', 1.6, 4.2));
  return out;
}

/** Points along the path side(s) of a hedge, for its strip of light. */
function hedgeEdge(h: Box, step: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (h.w > h.d) {
    const side = h.z < 0 ? 1 : -1;
    for (let x = h.x - h.w / 2 + step / 2; x < h.x + h.w / 2; x += step) out.push([x, h.z + side * (h.d / 2 + 0.05)]);
  } else {
    const side = h.x < 23 ? 1 : -1;
    for (let z = h.z - h.d / 2 + step / 2; z < h.z + h.d / 2; z += step) out.push([h.x + side * (h.w / 2 + 0.05), z]);
  }
  return out;
}

const FOOTPRINTS: Array<{ x: number; z: number; w: number; d: number; k: number }> = [
  { x: LOUNGE_TABLE.x, z: LOUNGE_TABLE.z, w: LOUNGE_TABLE.w, d: LOUNGE_TABLE.d, k: 0.55 },
  { x: SECTIONAL.long.x, z: SECTIONAL.long.z, w: SECTIONAL.long.length, d: SECTIONAL.depth, k: 0.75 },
  { x: SECTIONAL.short.x, z: SECTIONAL.short.z, w: SECTIONAL.depth, d: SECTIONAL.short.length, k: 0.75 },
  { x: FIRE.x, z: FIRE.z, w: FIRE.r * 1.3, d: FIRE.r * 1.3, k: 0.7 },
  { x: DECK_BENCHES.back.x, z: DECK_BENCHES.back.z, w: DECK_BENCHES.back.length, d: 0.5, k: 0.6 },
  { x: DECK_BENCHES.side.x, z: DECK_BENCHES.side.z, w: 0.5, d: DECK_BENCHES.side.length, k: 0.6 },
  ...POSTS.map((p) => ({ x: p.x, z: p.z, w: 0.12, d: 0.12, k: 0.4 })),
];
/** Soft contact shadows on the ground under furniture. */
function groundShade(x: number, _y: number, z: number): number {
  let s = 1;
  for (const f of FOOTPRINTS) {
    const dx = Math.max(0, Math.abs(x - f.x) - f.w / 2);
    const dz = Math.max(0, Math.abs(z - f.z) - f.d / 2);
    const d2 = dx * dx + dz * dz;
    if (d2 < 0.6) s *= 1 - f.k * Math.exp(-d2 / 0.05);
  }
  return s;
}

export interface Terrace { group: THREE.Group; sway: { value: number }; bulbs: THREE.ShaderMaterial; dispose: () => void }

export function buildTerrace(low: boolean): Terrace {
  const field = new LightField(buildLamps());
  const group = new THREE.Group();
  const trash: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(x: T): T => { trash.push(x); return x; };
  const rand = seededRandom(2027);
  const jitter = (c: THREE.Color, k: number) => c.clone().multiplyScalar(1 - k / 2 + rand() * k);

  const plain = keep(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const both = keep(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const addMesh = (b: Baker, m: THREE.Material, noBake = true) => {
    const mesh = new THREE.Mesh(keep(b.build()), m);
    mesh.matrixAutoUpdate = false;
    mesh.userData.noBake = noBake;
    group.add(mesh);
    return mesh;
  };

  // --- ground ---------------------------------------------------------------
  const cell = low ? 0.3 : 0.2;
  const stone = new Baker(field);
  const stoneCol = C('#d8c4a8');
  const S = { tile: 3, shade: groundShade, cell };
  stone.ground(12, 21, -1.45, 1.45, 0, stoneCol, S);
  stone.ground(12, 18.45, 1.45, TERRACE.z1, 0, stoneCol, S);
  stone.ground(12, 15.2, -3.2, -1.45, 0, stoneCol, S);
  stone.ground(21, 25, -2.6, TERRACE.z1 + 5, 0, stoneCol, S);
  const stoneTex = keep(flagstoneTexture());
  addMesh(stone, keep(new THREE.MeshBasicMaterial({ vertexColors: true, map: stoneTex })));

  const lawn = new Baker(field);
  const lawnCol = C('#8fba5c', 0.95);
  lawn.ground(15.2, 19.35, -3.2, -1.45, 0, lawnCol, { tile: 2, cell });
  lawn.ground(12, 19.35, TERRACE.z0, -3.2, 0, lawnCol, { tile: 2, cell });
  addMesh(lawn, keep(new THREE.MeshBasicMaterial({ vertexColors: true, map: keep(lawnTexture()) })));

  const pebbles = new Baker(field);
  pebbles.ground(18.45, 21, 1.45, TERRACE.z1, 0.005, C('#a8957e'), { tile: 1.2, cell });
  pebbles.ground(25, 27, -2.6, TERRACE.z1, 0.005, C('#a8957e'), { tile: 1.2, cell });
  addMesh(pebbles, keep(new THREE.MeshBasicMaterial({ vertexColors: true, map: keep(pebbleTexture()) })));

  // --- hard surfaces ----------------------------------------------------------
  const hard = new Baker(field);
  const beyond = C('#1c2a1c');
  hard.ground(12.2, 60, TERRACE.z1, 60, -0.03, beyond, { cell: 2 });
  hard.ground(12.2, 60, -60, TERRACE.z0, -0.03, beyond, { cell: 2 });
  hard.ground(27, 60, TERRACE.z0, TERRACE.z1, -0.03, beyond, { cell: 2 });

  const concrete = C('#cfc3b4', 0.78);
  const block = C('#8a8078');
  // deck: big pale slabs with fine joints, floating on a dark recess with light under the lip
  const dw = (DECK.x1 - DECK.x0) / 4;
  const dd = (DECK.z1 - DECK.z0) / 4;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    hard.box(DECK.x0 + dw * (i + 0.5), DECK.height - 0.045, DECK.z0 + dd * (j + 0.5), dw - 0.015, 0.09, dd - 0.015, jitter(concrete, 0.08), { seg: low ? 0.35 : 0.22, shade: groundShade });
  }
  hard.box((DECK.x0 + DECK.x1) / 2, 0.1, (DECK.z0 + DECK.z1) / 2 - 0.12, DECK.x1 - DECK.x0 - 0.2, 0.2, DECK.z1 - DECK.z0 - 0.2, C('#2a2623'));
  const led = C(LED, 2.1);
  const stepW = DECK_STEPS.x1 - DECK_STEPS.x0;
  const stepX = (DECK_STEPS.x0 + DECK_STEPS.x1) / 2;
  const strip = (x: number, y: number, z: number, w: number, d: number) => hard.box(x, y, z, w, 0.018, d, C('#000000'), { glow: led });
  strip(stepX, DECK.height - 0.105, DECK.z1 - 0.05, stepW, 0.02);
  for (let k = 0; k < DECK_STEPS.count; k++) {
    const top = DECK.height - 0.1 * (k + 1);
    const z = DECK.z1 + DECK_STEPS.depth * (k + 0.5);
    hard.box(stepX, top - 0.035, z, stepW + (k === 1 ? 0.35 : 0), 0.07, DECK_STEPS.depth + 0.04, jitter(concrete, 0.05), { seg: 0.15 });
    strip(stepX, top - 0.08, z + DECK_STEPS.depth / 2 - 0.05, stepW + (k === 1 ? 0.25 : -0.1), 0.02);
  }
  // planters: block walls, a white cap, recessed lights
  for (const p of DECK_PLANTERS) {
    hard.box(p.x, p.h / 2 - 0.04, p.z, p.w, p.h - 0.08, p.d, block, { seg: 0.2 });
    const cap = 0.17;
    for (const s of [-1, 1]) {
      hard.box(p.x + s * (p.w / 2 - cap / 2 + 0.03), p.h - 0.035, p.z, cap, 0.07, p.d + 0.06, concrete, { seg: 0.25 });
      hard.box(p.x, p.h - 0.035, p.z + s * (p.d / 2 - cap / 2 + 0.03), p.w + 0.06 - cap * 2, 0.07, cap, concrete, { seg: 0.25 });
    }
    const long = p.d > p.w;
    const n = Math.max(1, Math.round((long ? p.d : p.w) / 1.5));
    for (let i = 0; i < n; i++) {
      const o = ((i + 0.5) / n - 0.5) * (long ? p.d : p.w);
      if (long) hard.box(p.x - p.w / 2 - 0.006, 0.31, p.z + o, 0.02, 0.035, 0.16, C('#000'), { glow: C(LED, 2.6) });
      else hard.box(p.x + o, 0.31, p.z + p.d / 2 + 0.006, 0.16, 0.035, 0.02, C('#000'), { glow: C(LED, 2.6) });
    }
  }

  // fence: dark stained boards with a cap rail
  const board = C('#8f6246');
  const fenceRun = (x0: number, z0: number, x1: number, z1: number, face: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.round(len / 0.17);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const g = new THREE.PlaneGeometry(len / n - 0.012, TERRACE.fence, 1, low ? 4 : 7);
      hard.add(g, place(x0 + (x1 - x0) * t, TERRACE.fence / 2, z0 + (z1 - z0) * t, 0, face), jitter(board, 0.35));
    }
    const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    hard.add(new THREE.PlaneGeometry(len, TERRACE.fence), place((x0 + x1) / 2 - Math.sin(face) * 0.02, TERRACE.fence / 2, (z0 + z1) / 2 - Math.cos(face) * 0.02, 0, face), C('#1a120e'));
    hard.box((x0 + x1) / 2, TERRACE.fence + 0.03, (z0 + z1) / 2, along ? len : 0.14, 0.06, along ? 0.14 : len, jitter(board, 0.1), { seg: 0.4 });
  };
  fenceRun(12.1, TERRACE.z0, 27, TERRACE.z0, 0);
  fenceRun(27, TERRACE.z0, 27, TERRACE.z1, -Math.PI / 2);
  fenceRun(12.1, TERRACE.z1, GATE.x - GATE.w / 2 - 0.2, TERRACE.z1, Math.PI);
  fenceRun(GATE.x + GATE.w / 2 + 0.2, TERRACE.z1, 27, TERRACE.z1, Math.PI);

  // the fire bench: warm slats, charcoal end blocks
  const slat = C('#b5733f');
  const char = C('#4b4a50');
  const benchRun = (b: { x: number; z: number; length: number; r: number }, ends: [boolean, boolean]) => {
    const base = place(b.x, DECK.height, b.z, 0, b.r);
    const part = (x: number, y: number, z: number, w: number, h: number, d: number, c: THREE.Color, rx = 0) =>
      hard.add(new THREE.BoxGeometry(w, h, d, Math.ceil(w / 0.3), 1, 1), base.clone().multiply(place(x, y, z, rx)), c, { wrap: 0.1 });
    const L = b.length;
    for (let i = 0; i < 5; i++) part(0, DECK_BENCHES.seat - 0.02, -0.22 + i * 0.122, L, 0.04, 0.108, jitter(slat, 0.22));
    for (let i = 0; i < 4; i++) part(0, DECK_BENCHES.seat + 0.13 + i * 0.128, -0.33 - i * 0.022, L, 0.115, 0.035, jitter(slat, 0.22), -0.17);
    ends.forEach((on, k) => {
      if (!on) return;
      const s = k ? 1 : -1;
      for (let i = 0; i < 5; i++) part(s * (L / 2 + 0.09), DECK_BENCHES.seat / 2, -0.23 + i * 0.125, 0.18, DECK_BENCHES.seat, 0.112, jitter(char, 0.15));
    });
    for (let x = -L / 2 + 0.4; x < L / 2; x += 1.4) part(x, 0.2, -0.05, 0.07, 0.4, 0.4, char);
  };
  benchRun(DECK_BENCHES.back, [true, false]);
  benchRun(DECK_BENCHES.side, [false, true]);

  // fire bowl: spun concrete
  const bowl = new THREE.LatheGeometry([
    new THREE.Vector2(0.001, 0), new THREE.Vector2(0.3, 0), new THREE.Vector2(0.46, 0.08), new THREE.Vector2(0.57, 0.2),
    new THREE.Vector2(FIRE.r, 0.38), new THREE.Vector2(FIRE.r + 0.005, FIRE.h), new THREE.Vector2(FIRE.r - 0.05, FIRE.h), new THREE.Vector2(FIRE.r - 0.09, FIRE.h - 0.07), new THREE.Vector2(0.001, FIRE.h - 0.07),
  ], 48);
  bowl.computeVertexNormals();
  hard.add(bowl, place(FIRE.x, DECK.height, FIRE.z), C('#6d5548'), { wrap: 0.35 });
  for (let i = 0; i < 46; i++) {
    const a = rand() * 6.28;
    const r = Math.sqrt(rand()) * (FIRE.r - 0.14);
    const hot = Math.max(0, 1 - r / 0.42);
    hard.add(new THREE.IcosahedronGeometry(0.05 + rand() * 0.04, 0), place(FIRE.x + Math.cos(a) * r, DECK.height + FIRE.h - 0.05 + rand() * 0.04, FIRE.z + Math.sin(a) * r, rand() * 3, rand() * 3), C('#2b2320'), { glow: C('#ff5a14', 0.15 + hot * 1.5 * rand()) });
  }

  // the sectional: teak base, deep cream cushions, rust and sand pillows
  const teak = C('#a8733f');
  const cream = C('#dcc6a4', 0.92);
  const soft = (m: THREE.Matrix4, w: number, h: number, d: number, r: number, c: THREE.Color) =>
    hard.add(new RoundedBoxGeometry(w, h, d, low ? 2 : 4, r), m, c, { wrap: 0.3 });
  const sofa = (b: { x: number; z: number; length: number; r: number }, seats: number, arm: number) => {
    const base = place(b.x, 0, b.z, 0, b.r);
    const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => base.clone().multiply(place(x, y, z, rx, ry, rz));
    const L = b.length;
    const D = SECTIONAL.depth;
    for (let i = 0; i < 3; i++) hard.add(new THREE.BoxGeometry(L, 0.055, D, 10, 1, 3), at(0, 0.07 + i * 0.07, 0), jitter(teak, 0.2));
    for (let i = 0; i < 4; i++) hard.add(new THREE.BoxGeometry(L, 0.075, 0.035, 10, 1, 1), at(0, 0.33 + i * 0.1, -D / 2 + 0.02), jitter(teak, 0.2));
    const w = L / seats;
    for (let i = 0; i < seats; i++) {
      const x = -L / 2 + w * (i + 0.5);
      soft(at(x, 0.36, 0.06), w - 0.015, 0.2, D - 0.13, 0.065, jitter(cream, 0.05));
      soft(at(x, 0.63, -D / 2 + 0.2, -0.16), w - 0.03, 0.44, 0.2, 0.085, jitter(cream, 0.05));
    }
    if (arm) for (let i = 0; i < 3; i++) hard.add(new THREE.BoxGeometry(0.04, 0.075, D, 1, 1, 4), at(arm * (L / 2 + 0.02), 0.3 + i * 0.1, 0), jitter(teak, 0.2));
    return at;
  };
  const longAt = sofa(SECTIONAL.long, 4, -1);
  const shortAt = sofa(SECTIONAL.short, 3, 1);
  const pillow = (m: THREE.Matrix4, c: string, s = 0.42) => soft(m, s, s, 0.15, 0.07, C(c));
  pillow(longAt(-1.72, 0.66, 0.0, -0.3, 0.45, 0.1), '#c46f42');
  pillow(longAt(-1.38, 0.64, 0.02, -0.32, 0.1, -0.06), '#e2b98a', 0.38);
  pillow(longAt(1.5, 0.66, -0.02, -0.3, -0.3, 0.08), '#cf8250');
  pillow(longAt(0.32, 0.64, 0.0, -0.3, 0.12, 0.15), '#a9563a', 0.38);
  pillow(shortAt(-0.75, 0.66, 0.0, -0.3, 0.3, 0.1), '#e2b98a');
  pillow(shortAt(1.02, 0.66, 0.0, -0.3, -0.35, -0.05), '#c46f42');
  // a knitted throw over the end of the sofa
  const throwG = new THREE.PlaneGeometry(0.62, 1.7, 18, 34);
  const tp = throwG.getAttribute('position');
  for (let i = 0; i < tp.count; i++) {
    const u = tp.getX(i);
    const t = tp.getY(i) / 1.7 + 0.5;
    const fold = Math.sin(u * 26) * 0.016 + Math.sin(u * 11 + t * 4) * 0.012;
    let y: number;
    let z: number;
    if (t < 0.36) { y = 0.12 + (t / 0.36) * 0.37; z = 0.51 + fold; }
    else if (t < 0.72) { const k = (t - 0.36) / 0.36; y = 0.485 + fold; z = 0.5 - k * 0.62; }
    else { const k = (t - 0.72) / 0.28; y = 0.49 + k * 0.42; z = -0.14 - k * 0.12 + fold; }
    tp.setXYZ(i, u + Math.sin(t * 7) * 0.02, y, z);
  }
  throwG.computeVertexNormals();
  const soften = new Baker(field);
  soften.add(throwG, shortAt(0.55, 0, 0), C('#c98a68'), { wrap: 0.4, shade: (x, y, z) => 0.86 + 0.14 * Math.sin((y * 2 + x + z) * 46) });

  // low slatted table with a candle, a bowl and two glasses
  const T = LOUNGE_TABLE;
  for (let i = 0; i < 6; i++) hard.box(T.x, T.h - 0.02, T.z - T.d / 2 + (i + 0.5) * (T.d / 6), T.w, 0.04, T.d / 6 - 0.012, jitter(teak, 0.22), { seg: 0.2 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) hard.box(T.x + sx * (T.w / 2 - 0.06), T.h / 2 - 0.02, T.z + sz * (T.d / 2 - 0.06), 0.08, T.h - 0.04, 0.08, teak);
  const cyl = (x: number, y: number, z: number, r0: number, r1: number, h: number, c: THREE.Color, glow?: THREE.Color) =>
    hard.add(new THREE.CylinderGeometry(r0, r1, h, 20, 1), place(x, y, z), c, { wrap: 0.3, glow });
  cyl(T.x - 0.1, T.h + 0.08, T.z, 0.055, 0.055, 0.16, C('#f6e2c0'), C('#ff9440', 0.55));
  hard.add(new THREE.SphereGeometry(0.02, 8, 8), place(T.x - 0.1, T.h + 0.195, T.z, 0, 0, 0).scale(V(0.7, 1.7, 0.7)), C('#000'), { glow: C('#ffd08a', 4) });
  hard.add(new THREE.LatheGeometry([new THREE.Vector2(0.001, 0.01), new THREE.Vector2(0.07, 0), new THREE.Vector2(0.14, 0.06), new THREE.Vector2(0.15, 0.075), new THREE.Vector2(0.12, 0.05), new THREE.Vector2(0.001, 0.03)], 24), place(T.x + 0.32, T.h, T.z + 0.08), C('#c9b49a'), { wrap: 0.3 });
  for (let i = 0; i < 9; i++) hard.add(new THREE.SphereGeometry(0.032, 10, 8), place(T.x + 0.32 + (rand() - 0.5) * 0.13, T.h + 0.07 + rand() * 0.03, T.z + 0.08 + (rand() - 0.5) * 0.13), C(rand() > 0.5 ? '#c8542a' : '#e0a040'), { wrap: 0.3 });

  // lanterns: black frames, a candle inside
  const iron = C('#3a3634');
  for (const l of LANTERNS) {
    const s = l.s;
    const w = 0.19 * s;
    const h = 0.38 * s;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) hard.box(l.x + sx * w / 2, h / 2, l.z + sz * w / 2, 0.018, h, 0.018, iron);
    hard.box(l.x, 0.012, l.z, w + 0.03, 0.024, w + 0.03, iron);
    hard.box(l.x, h, l.z, w + 0.04, 0.02, w + 0.04, iron);
    hard.add(new THREE.ConeGeometry(w * 0.72, 0.1 * s, 4), place(l.x, h + 0.055 * s, l.z, 0, Math.PI / 4), iron);
    hard.add(new THREE.TorusGeometry(0.035 * s, 0.006, 6, 14), place(l.x, h + 0.13 * s, l.z), iron);
    cyl(l.x, 0.085 * s + 0.02, l.z, 0.045 * s, 0.045 * s, 0.17 * s, C('#f6e2c0'), C('#ff8a30', 0.8));
    hard.add(new THREE.SphereGeometry(0.02 * s, 8, 8), place(l.x, 0.215 * s + 0.02, l.z).scale(V(0.8, 1.9, 0.8)), C('#000'), { glow: C('#ffd08a', 5) });
  }

  // posts and cables for the string lights
  for (const p of POSTS) {
    hard.add(new THREE.CylinderGeometry(0.035, 0.045, 3.6, 10, 8), place(p.x, 1.8, p.z), C('#57483c'), { wrap: 0.2 });
    hard.add(new THREE.SphereGeometry(0.055, 10, 8), place(p.x, 3.62, p.z), C('#57483c'), { wrap: 0.2 });
  }
  for (const s of STRINGS) hard.add(limb([0, 0.25, 0.5, 0.75, 1].map((t) => onString(s, t)), 0.007, 0.007, 3, 14), new THREE.Matrix4(), C('#2a2422'));

  // the ring that carries the orbs, hung from the tree
  hard.add(new THREE.TorusGeometry(ORB_RING.r, 0.028, 8, 48), place(ORB_RING.x, ORB_RING.y, ORB_RING.z, Math.PI / 2), C('#3a3432'), { wrap: 0.4 });
  for (const o of ORBS) hard.add(limb([V(o.x, ORB_RING.y, o.z), V(o.x, (ORB_RING.y + o.y + o.r) / 2, o.z), V(o.x, o.y + o.r, o.z)], 0.006, 0.006, 3, 2), new THREE.Matrix4(), C('#2a2422'));
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.4;
    hard.add(limb([V(ORB_RING.x + Math.cos(a) * ORB_RING.r, ORB_RING.y, ORB_RING.z + Math.sin(a) * ORB_RING.r), V(ORB_RING.x + Math.cos(a) * 0.45, ORB_RING.y + 0.3, ORB_RING.z + Math.sin(a) * 0.45), V(ORB_RING.x, ORB_RING.y + 0.62, ORB_RING.z)], 0.007, 0.007, 3, 4), new THREE.Matrix4(), C('#2a2422'));
  }

  // --- the club from outside ----------------------------------------------------
  const wx = ROOM.halfWidth;
  const facade = C('#8a5a38');
  const top = 6.3;
  const eave = 4.2;
  hard.box(wx + 0.06, (eave + top) / 2, (ROOM.back + ROOM.front) / 2, 0.1, top - eave, ROOM.front - ROOM.back + 0.3, C('#241a16'), { seg: 0.8 });
  for (let z = ROOM.back - 0.1; z < 12; z += 0.15) hard.box(wx + 0.14, (eave + top) / 2, z, 0.05, top - eave, 0.075, jitter(facade, 0.3), { seg: 0.7 });
  hard.box(wx + 0.55, eave + 0.09, (ROOM.back + ROOM.front) / 2, 1.1, 0.16, ROOM.front - ROOM.back + 0.3, C('#5b4a40'), { seg: 0.45 });
  hard.box(wx + 0.12, top + 0.04, (ROOM.back + ROOM.front) / 2, 0.3, 0.09, ROOM.front - ROOM.back + 0.4, C('#4a3d36'), { seg: 0.8 });
  for (const z of EAVE_ZS) hard.add(new THREE.CircleGeometry(0.06, 16), place(12.75, eave + 0.005, z, Math.PI / 2), C('#000'), { glow: C('#ffdcae', 4) });
  // solid wall behind the dart boards
  for (let z = 11.65; z < 17.8; z += 0.15) hard.box(wx + 0.12, eave / 2, z, 0.05, eave, 0.13, jitter(facade, 0.3), { seg: 0.7 });
  // two slim outdoor speakers beside the door, and slim posts at the eave
  for (const s of [-1, 1]) {
    hard.box(wx + 0.17, 2.35, s * 1.42, 0.16, 0.5, 0.18, C('#2e2b2b'));
    hard.box(12.95, eave / 2, s * 2.6, 0.09, eave, 0.09, C('#4a3d36'), { seg: 0.4 });
  }
  hard.box(12.95, eave / 2, 8.55, 0.09, eave, 0.09, C('#4a3d36'), { seg: 0.4 });
  hard.box(12.95, eave / 2, -8.55, 0.09, eave, 0.09, C('#4a3d36'), { seg: 0.4 });

  // --- the gate -----------------------------------------------------------------
  const G = GATE;
  const bronze = C('#8a5f3c');
  for (const s of [-1, 1]) {
    hard.box(G.x + s * (G.w / 2 + 0.1), 1.2, G.z, 0.2, 2.4, 0.2, bronze, { seg: 0.3 });
    hard.box(G.x + s * (G.w / 2 + 0.1), 2.44, G.z, 0.28, 0.08, 0.28, bronze);
    // a leaf of the gate: rails and slim bars, taller toward the middle
    for (let i = 0; i < 9; i++) {
      const u = (i + 0.5) / 9;
      const x = G.x + s * (G.w / 2) * (1 - u);
      const h = 1.25 + 0.42 * Math.sin(u * Math.PI / 2);
      hard.box(x, h / 2 + 0.06, G.z, 0.03, h, 0.03, bronze, { seg: 0.3 });
    }
    for (const y of [0.2, 1.05]) hard.box(G.x + s * G.w / 4, y, G.z, G.w / 2 - 0.03, 0.05, 0.045, bronze, { seg: 0.3 });
  }
  const arch = (r: number, z: number) => Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (i / 8); return V(G.x - Math.cos(a) * r, 2.4 + Math.sin(a) * 0.95, z); });
  hard.add(limb(arch(G.w / 2 + 0.1, G.z - 0.08), 0.03, 0.03, 6, 30), new THREE.Matrix4(), bronze);
  hard.add(limb(arch(G.w / 2 + 0.1, G.z + 0.08), 0.03, 0.03, 6, 30), new THREE.Matrix4(), bronze);

  // a first few glowing buds past the gate
  for (let i = 0; i < 26; i++) {
    const s = rand() < 0.5 ? -1 : 1;
    const h = 0.16 + rand() * 0.34;
    const x = G.x + s * (1.15 + rand() * 1.5);
    const z = G.z + 0.6 + rand() * 4.2;
    const c = rand() < 0.68 ? C('#27d8d0', 0.75) : C('#8f6bff', 0.95);
    const bud = new THREE.LatheGeometry([[0.001, 0], [0.16, 0.05], [0.24, 0.3], [0.2, 0.62], [0.1, 0.88], [0.001, 1]].map(([a, b]) => new THREE.Vector2(a, b)), 12);
    hard.add(bud, place(x, 0, z, (rand() - 0.5) * 0.4, rand() * 6, (rand() - 0.5) * 0.4, h), C('#000'), { glow: c });
  }

  addMesh(hard, plain, false);
  addMesh(soften, both);

  // --- screens ------------------------------------------------------------------
  const screens = new Baker(field);
  for (const s of SCREENS) {
    screens.add(new THREE.PlaneGeometry(SCREEN_SIZE.w, SCREEN_SIZE.h, 8, 8), place(s.x + Math.sin(s.r) * 0.05, SCREEN_SIZE.y, s.z + Math.cos(s.r) * 0.05, 0, s.r), C('#e2935a', 1.1));
  }
  addMesh(screens, keep(new THREE.MeshBasicMaterial({ vertexColors: true, map: keep(screenTexture()), alphaTest: 0.5, side: THREE.DoubleSide })));
  const fittings = new Baker(field);
  for (const s of SCREENS) {
    const x = s.x + Math.sin(s.r) * 0.1;
    const z = s.z + Math.cos(s.r) * 0.1;
    fittings.add(new THREE.CylinderGeometry(0.03, 0.055, 0.07, 14), place(x, SCREEN_SIZE.y + 0.5, z), C('#3a3432'), { glow: C('#3a2410') });
    fittings.add(new THREE.CircleGeometry(0.045, 14), place(x, SCREEN_SIZE.y + 0.462, z, Math.PI / 2), C('#000'), { glow: C('#ffd9a0', 5) });
  }
  addMesh(fittings, plain);

  // --- trees and planting ----------------------------------------------------------
  const sway = { value: 0 };
  const leafMat = (map: THREE.Texture, amount: number) => {
    const m = keep(new THREE.MeshBasicMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide }));
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uSway = sway;
      sh.vertexShader = `uniform float uSway;\n${sh.vertexShader}`.replace(
        '#include <project_vertex>',
        `#ifdef USE_INSTANCING
           float ph = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 1.3;
           transformed.xy += vec2(sin(uSway * 1.1 + ph), cos(uSway * 0.9 + ph * 1.4)) * ${amount.toFixed(3)} * (0.4 + position.y);
         #endif
         #include <project_vertex>`,
      );
    };
    m.customProgramCacheKey = () => `garden-leaf-${amount}`;
    return m;
  };
  const card = keep(new THREE.PlaneGeometry(1, 1));
  const small = new Scatter(field);   // box hedge, topiary, shrubs
  const broad = new Scatter(field);   // tree leaves
  const needle = new Scatter(field);  // evergreens
  const blades = new Scatter(field);  // grasses
  const flowers = new Scatter(field);
  const k = low ? 0.5 : 1;
  const grow = low ? 1.32 : 1;
  const q = new THREE.Quaternion();
  const face = new THREE.Vector3();
  const Z = V(0, 0, 1);
  /** A card facing roughly along (nx, ny, nz). */
  const cardAt = (x: number, y: number, z: number, nx: number, ny: number, nz: number, loose: number, size: number) => {
    face.set(nx + (rand() - 0.5) * loose, ny + (rand() - 0.5) * loose, nz + (rand() - 0.5) * loose).normalize();
    q.setFromUnitVectors(Z, face);
    const spin = new THREE.Quaternion().setFromAxisAngle(Z, rand() * 6.28);
    return new THREE.Matrix4().compose(V(x, y, z), q.clone().multiply(spin), V(size, size, size));
  };

  // clipped hedges: a dark core dressed in small leaves
  const cores = new Baker(field);
  const boxwood = C('#86b552');
  for (const h of HEDGES) {
    cores.box(h.x, h.h / 2, h.z, h.w - 0.08, h.h - 0.05, h.d - 0.08, C('#55763a'), { seg: 0.3 });
    const faces: Array<[number, () => [number, number, number, number, number, number]]> = [
      [h.w * h.d, () => [h.x + (rand() - 0.5) * h.w, h.h, h.z + (rand() - 0.5) * h.d, 0, 1, 0]],
      [h.w * h.h, () => [h.x + (rand() - 0.5) * h.w, rand() * h.h, h.z + h.d / 2, 0, 0, 1]],
      [h.w * h.h, () => [h.x + (rand() - 0.5) * h.w, rand() * h.h, h.z - h.d / 2, 0, 0, -1]],
      [h.d * h.h, () => [h.x + h.w / 2, rand() * h.h, h.z + (rand() - 0.5) * h.d, 1, 0, 0]],
      [h.d * h.h, () => [h.x - h.w / 2, rand() * h.h, h.z + (rand() - 0.5) * h.d, -1, 0, 0]],
    ];
    for (const [area, at] of faces) {
      for (let i = 0; i < area * 185 * k; i++) {
        const [x, y, z, nx, ny, nz] = at();
        small.put(cardAt(x - nx * 0.03, y - ny * 0.03, z - nz * 0.03, nx, ny, nz, 1.1, (0.18 + rand() * 0.08) * grow), jitter(boxwood, 0.5), nx, ny * 0.8 + 0.2, nz, 0.75 + rand() * 0.4);
      }
    }
    for (const [x, z] of hedgeEdge(h, 0.45)) cores.box(x, 0.012, z, h.w > h.d ? 0.45 : 0.02, 0.018, h.w > h.d ? 0.02 : 0.45, C('#000'), { glow: C(LED, 1.9) });
  }
  // round leafy crowns
  const crown = (into: Scatter, x: number, y: number, z: number, rx: number, ry: number, n: number, size: number, c: THREE.Color, hollow = 0.72) => {
    for (let i = 0; i < n * k; i++) {
      const u = rand() * 2 - 1;
      const a = rand() * 6.283;
      const s = Math.sqrt(1 - u * u);
      const d = hollow + (1 - hollow) * rand();
      const nx = s * Math.cos(a);
      const nz = s * Math.sin(a);
      into.put(cardAt(x + nx * rx * d, y + u * ry * d, z + nz * rx * d, nx, u, nz, 1.6, size * grow * (0.75 + rand() * 0.5)), jitter(c, 0.45), nx, u, nz, 0.45 + 0.6 * ((d - hollow) / (1 - hollow)));
    }
  };
  const bark = C('#ffe0bd', 1.5);
  const wood = new Baker(field);
  const green = C('#96c25a');
  for (const t of BED_TREES) {
    wood.add(limb([V(t.x, 0, t.z), V(t.x + 0.03, 0.9, t.z - 0.02), V(t.x - 0.02, 1.75, t.z + 0.03), V(t.x, 2.4, t.z)], 0.06, 0.04, 9, 14, 0.12), new THREE.Matrix4(), bark, { wrap: 0.2 });
    crown(broad, t.x, 2.85, t.z, 0.82, 0.74, 520, 0.4, green);
  }
  // topiary balls and shrubs in the beds, roses between them
  const ball = (x: number, z: number, r: number) => {
    cores.add(new THREE.IcosahedronGeometry(r * 0.9, 2), place(x, r * 0.92, z), C('#55763a'));
    crown(small, x, r * 0.95, z, r, r, 420 * r * r * 5, 0.17, boxwood, 0.94);
  };
  for (const [x, z, r] of [[19.0, 2.35, 0.36], [20.1, 4.3, 0.4], [18.95, 6.6, 0.38], [20.1, 6.7, 0.34], [26.0, 4.9, 0.42], [26.35, 5.9, 0.34], [25.95, 7.9, 0.4], [13.35, 8.3, 0.36]] as const) ball(x, z, r);
  const rose = (x: number, y: number, z: number, nx: number, nz: number, s: number, c: string) =>
    flowers.put(cardAt(x, y, z, nx, 0.35, nz, 0.7, s), C(c), nx, 0.4, nz, 1.1, 0.7);
  const bush = (x: number, z: number, r: number, h: number, c: string, n: number) => {
    crown(broad, x, h * 0.55, z, r, h * 0.55, 90 * r * 4, 0.24, C('#7fae52'), 0.35);
    for (let i = 0; i < n; i++) {
      const a = rand() * 6.28;
      rose(x + Math.cos(a) * r * 1.02, h * (0.35 + rand() * 0.75), z + Math.sin(a) * r * 1.02, Math.cos(a), Math.sin(a), 0.11 + rand() * 0.05, c);
    }
  };
  for (const [x, z] of [[19.1, 4.3], [20.0, 5.6], [19.0, 7.4]] as const) bush(x, z, 0.36, 0.7, '#ffb9a8', 9);
  for (const [x, z] of [[26.3, 6.9], [26.1, 5.0]] as const) bush(x, z, 0.36, 0.75, '#ffd9c0', 8);
  // deck planters: low shrubs with small pink flowers
  for (const p of DECK_PLANTERS) {
    cores.box(p.x, p.h - 0.06, p.z, p.w - 0.3, 0.04, p.d - 0.3, C('#6b4e3a'));
    const n = Math.round(p.w * p.d * 1.9);
    for (let i = 0; i < n; i++) {
      const x = p.x + (rand() - 0.5) * (p.w - 0.42);
      const z = p.z + (rand() - 0.5) * (p.d - 0.42);
      crown(broad, x, p.h + 0.15, z, 0.24, 0.24, 46, 0.2, C('#8abb5a'), 0.3);
      for (let j = 0; j < 4; j++) rose(x + (rand() - 0.5) * 0.4, p.h + 0.3 + rand() * 0.12, z + (rand() - 0.5) * 0.4, rand() - 0.5, rand() - 0.5, 0.07, '#ff9fc0');
    }
  }
  // climbing roses over the fence behind the lounge, and over the gate's arch
  for (let i = 0; i < 620 * k; i++) {
    const x = 13 + rand() * 7.6;
    const reach = 1.05 + 1.25 * Math.abs(Math.sin(x * 1.35 + 0.6)) + Math.sin(x * 4.1) * 0.15;
    const y = Math.pow(rand(), 0.8) * reach;
    broad.put(cardAt(x, y + 0.1, TERRACE.z1 - 0.1 - rand() * 0.18, 0, 0.25, -1, 1.2, (0.24 + rand() * 0.12) * grow), jitter(C('#7dab50'), 0.5), 0, 0.3, -1, 0.7 + rand() * 0.4);
    if (i % 7 === 0) rose(x, y + 0.15, TERRACE.z1 - 0.3, 0, -1, 0.13 + rand() * 0.06, rand() > 0.35 ? '#ffc2ae' : '#fff0dc');
  }
  for (let i = 0; i < 460 * k; i++) {
    const a = Math.PI * rand();
    const R = GATE.w / 2 + 0.1;
    const side = rand() < 0.42;
    const x = side ? GATE.x + (rand() < 0.5 ? -1 : 1) * (R + (rand() - 0.5) * 0.24) : GATE.x - Math.cos(a) * (R + (rand() - 0.5) * 0.3);
    const y = side ? 0.3 + rand() * 2.2 : 2.4 + Math.sin(a) * (0.95 + (rand() - 0.4) * 0.28);
    const front = rand() < 0.75 ? -1 : 1;
    broad.put(cardAt(x, y, GATE.z + front * (0.1 + rand() * 0.14), (x - GATE.x) * 0.3, 0.4, front, 1.5, (0.2 + rand() * 0.1) * grow), jitter(C('#7dab50'), 0.5), 0, 0.3, front, 0.75 + rand() * 0.4);
    if (i % 6 === 0) rose(x, y, GATE.z - 0.28, 0, -1, 0.12 + rand() * 0.06, rand() > 0.3 ? '#ffb5a4' : '#fff0dc');
  }

  // evergreens lit from below
  for (const t of CYPRESSES) {
    cores.add(new THREE.ConeGeometry(0.26, t.h * 0.9, 10, 6), place(t.x, t.h * 0.5, t.z), C('#16241a'));
    for (let i = 0; i < 560 * k; i++) {
      const u = Math.pow(rand(), 1.25);
      const r = 0.4 * Math.pow(1 - u, 0.75) * (0.85 + 0.25 * Math.sin(u * 22 + rand()));
      const a = rand() * 6.283;
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      needle.put(cardAt(t.x + nx * r, 0.12 + u * t.h, t.z + nz * r, nx, 0.7, nz, 0.7, (0.28 + rand() * 0.14) * grow * (1 - u * 0.45)), jitter(C('#8db86a'), 0.4), nx, 0.25, nz, 0.7 + rand() * 0.45);
    }
  }

  // ornamental grass
  const tuft = keep(grassTuft());
  const grass = (x: number, z: number, y: number, s: number, c: string) => blades.put(place(x, y, z, 0, rand() * 6.28, 0, s), jitter(C(c), 0.3), 0, 0.8, 0, 1, 0.8);
  for (const [x, z] of [[18.85, 5.1], [20.25, 3.4], [20.25, 7.8], [18.8, 8.25], [26.45, 6.5], [25.85, -0.6], [26.4, 7.4], [25.8, 6.6], [12.6, -8.3], [13.3, -8.45], [12.5, 8.4], [14.9, -8.45], [18.2, -8.45], [16.6, -8.45]] as const) grass(x, z, 0, 0.8 + rand() * 0.35, '#c9c47c');
  // short lawn tufts, so the grass has depth up close
  const nTufts = low ? 900 : 3800;
  for (let i = 0; i < nTufts; i++) {
    const x = 12.3 + rand() * 6.95;
    const z = TERRACE.z0 + 0.1 + rand() * 7.1;
    if (z > -3.25 && x < 15.3) continue;
    blades.put(place(x, 0, z, 0, rand() * 6.28, 0, 0.06 + rand() * 0.035), jitter(C('#7fae4e'), 0.3), 0, 1, 0, 0.85, 0.6);
  }

  // the big shade tree over the deck
  const tx = SHADE_TREE.x;
  const tz = SHADE_TREE.z;
  const trunkTop = V(tx + 0.5, 3.1, tz + 0.35);
  wood.add(limb([V(tx - 0.12, 0, tz - 0.05), V(tx, 0.9, tz), V(tx + 0.18, 2, tz + 0.12), trunkTop], SHADE_TREE.r, 0.24, 28, 40, 0.13), new THREE.Matrix4(), bark, { wrap: 0.25 });
  const arms: Array<{ pts: THREE.Vector3[]; r: number; leaves: number }> = [
    { pts: [trunkTop.clone().add(V(-0.05, -0.3, 0)), V(22.0, 4.15, -6.7), V(23.1, 4.75, -5.6), V(24.8, 5.35, -4.4)], r: 0.17, leaves: 1 },
    { pts: [trunkTop.clone().add(V(-0.05, -0.2, 0)), V(21.6, 4.6, -7.9), V(23.2, 5.7, -8.6), V(25, 6.3, -8.4)], r: 0.14, leaves: 1 },
    { pts: [trunkTop.clone().add(V(-0.1, -0.3, 0)), V(20.6, 4.3, -6.6), V(19.6, 5.3, -5.2), V(18.6, 5.8, -4.2)], r: 0.15, leaves: 1 },
    { pts: [trunkTop.clone().add(V(-0.1, -0.2, 0)), V(20.7, 4.7, -8.2), V(19.6, 5.8, -8.9), V(18.2, 6.2, -9.4)], r: 0.13, leaves: 1 },
    { pts: [trunkTop.clone().add(V(0, -0.2, 0)), V(21.5, 5, -7), V(21.8, 6.4, -6.6), V(22, 7.3, -6.4)], r: 0.16, leaves: 1 },
  ];
  for (const a of arms) {
    wood.add(limb(a.pts, a.r, 0.035, 12, 26, 0.12), new THREE.Matrix4(), bark, { wrap: 0.25 });
    const curve = new THREE.CatmullRomCurve3(a.pts);
    for (let i = 0; i < 6; i++) {
      const p = curve.getPoint(0.45 + (i / 5) * 0.55);
      const off = V((rand() - 0.5) * 2, 0.35 + rand() * 0.75, (rand() - 0.5) * 2);
      const e = p.clone().add(off);
      wood.add(limb([p, p.clone().lerp(e, 0.5).add(V(0, 0.12, 0)), e], 0.035, 0.012, 5, 6), new THREE.Matrix4(), bark, { wrap: 0.25 });
      crown(broad, e.x, e.y + 0.1, e.z, 0.95, 0.6, 130, 0.52, C('#8ab656'), 0.25);
    }
  }

  // trees beyond the fence, dark against the sky
  const far = C('#6f9070', 0.8);
  const outside: Array<[number, number, number, number]> = [
    [29.4, -8.5, 4.4, 1.9], [30.8, -5.2, 5.4, 2.4], [29.6, -1.8, 3.9, 1.7], [31.5, 1.2, 5.0, 2.2], [29.8, 4.4, 4.2, 1.9], [31.2, 7.8, 5.6, 2.5],
    [26.5, -11.4, 5.2, 2.2], [22.6, -11.8, 5.8, 2.4], [18.8, -11.4, 4.6, 2.1], [15.2, -11.9, 5.4, 2.4], [11.6, -11.6, 4.8, 2.2],
    [27.6, 11.6, 4.9, 2.2], [18.4, 11.6, 4.8, 2.1], [15.0, 12.6, 5.6, 2.3], [16.6, 16.4, 5.0, 2.4], [19.6, 14.5, 5.4, 2.2], [26.4, 15, 5.8, 2.6],
  ];
  for (const [x, z, h, r] of outside) {
    wood.add(limb([V(x, 0, z), V(x + 0.1, h * 0.4, z), V(x, h * 0.85, z + 0.1)], 0.2, 0.1, 7, 6, 0.1), new THREE.Matrix4(), C('#4a3d34'));
    crown(broad, x, h, z, r, r * 0.86, 250, 0.92, far, 0.45);
    crown(broad, x + (rand() - 0.5) * 3, 2.1 + rand() * 0.8, z + (rand() - 0.5) * 1.6, r * 1.1, 1.3, 150, 0.9, far, 0.4);
    crown(broad, x + (rand() - 0.5) * r * 1.4, h - r * 0.55, z + (rand() - 0.5) * r * 1.4, r * 0.75, r * 0.6, 110, 0.85, far, 0.5);
  }
  addMesh(cores, plain, false);
  addMesh(wood, keep(new THREE.MeshBasicMaterial({ vertexColors: true, map: keep(barkTexture()) })), true);
  const inst = (s: Scatter, g: THREE.BufferGeometry, m: THREE.Material) => { const x = s.build(g, m); x.userData.noBake = true; trash.push(x); group.add(x); };
  inst(small, card, leafMat(keep(sprigTexture(3, 58, 17, 0.75)), 0.012));
  inst(broad, card, leafMat(keep(sprigTexture(9, 40, 25, 0.62)), 0.05));
  inst(needle, card, leafMat(keep(sprigTexture(21, 90, 24, 0.17)), 0.02));
  inst(flowers, card, leafMat(keep(roseTexture()), 0.03));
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

  // --- bulbs --------------------------------------------------------------------
const bulbs = keep(bulbMaterial());
  const glass = keep(new THREE.LatheGeometry([[0.001, -0.062], [0.018, -0.056], [0.029, -0.036], [0.031, -0.018], [0.024, 0.008], [0.014, 0.026], [0.011, 0.034]].map(([x, y]) => new THREE.Vector2(x, y)), low ? 8 : 12));
  const cap = keep(new THREE.CylinderGeometry(0.012, 0.015, 0.045, 7));
  const spots: THREE.Matrix4[] = [];
  for (const s of STRINGS) {
    const n = Math.round(stringLength(s) / 0.36);
    for (let i = 0; i < n; i++) {
      const p = onString(s, (i + 0.5) / n);
      spots.push(place(p.x, p.y - 0.06, p.z, 0, 0, 0, 1.0));
    }
  }
  const bulbMesh = new THREE.InstancedMesh(glass, bulbs, spots.length);
  const capMesh = new THREE.InstancedMesh(cap, keep(new THREE.MeshBasicMaterial({ color: '#17120f' })), spots.length);
  const lift = place(0, 0.05, 0);
  spots.forEach((m, i) => { bulbMesh.setMatrixAt(i, m); capMesh.setMatrixAt(i, m.clone().multiply(lift)); });
  for (const m of [bulbMesh, capMesh]) { m.computeBoundingSphere(); m.userData.noBake = true; trash.push(m); group.add(m); }

  return { group, sway, bulbs, dispose: () => trash.forEach((t) => t.dispose()) };
}

/** Amber glass with a white hot filament inside. */
function bulbMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: { glow: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-mv.xyz); vY = position.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float glow; varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        float f = pow(max(dot(normalize(vN), normalize(vV)), 0.0), 5.0) * smoothstep(-0.062, -0.03, vY) * smoothstep(0.03, -0.01, vY);
        gl_FragColor = vec4(mix(vec3(1.25, 0.40, 0.09), vec3(3.3, 1.75, 0.55), f) * glow, 1.0);
      }`,
  });
}

/** One clump of arching grass, about 1 m tall. */
function grassTuft(): THREE.BufferGeometry {
  const rand = seededRandom(77);
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let b = 0; b < 26; b++) {
    const a = rand() * 6.283;
    const lean = 0.12 + rand() * 0.42;
    const h = 0.55 + rand() * 0.5;
    const w = 0.012 + rand() * 0.008;
    const base = pos.length / 3;
    const N = 4;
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

export { GARDEN_DOOR };
