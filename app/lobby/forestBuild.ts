// Puts the glowing forest together: land, boardwalk, giant trees, planting,
// waterfalls, dock and canoes. Everything is grown from fixed random numbers,
// so every member walks through exactly the same forest.

import * as THREE from 'three';
import type { Lamp } from './gardenBake';
import { NOISE } from './gardenSky';
import { AIR, AIR_GLSL, GlowField, Herd, Shape, Still, forestMaterial, v3, type Finish, type Kind } from './forestKit';
import {
  DOCK, FALLS, FOREST, ISLAND, LAGOON, RIVER_LINE, UNDERPASSES, WALK_LENGTH, WALK_WIDTH, WATER_Y, deckHeight, hills, land, shore, taken, walkAt, walkDistance, wonder,
} from './forestLayout';
import * as grow from './forestSpecies';
import { bark, beard, bough, leafSkin, rock, soil, timber } from './forestTextures';
import { buildWater } from './forestWater';
import { seededRandom } from './lobbyMath';
import { METEOR_GLSL, moonSun } from './nightSky';

/** Only in your own view, never in the water's mirror. */
export const HERE_LAYER = 4;

export interface Forest {
  group: THREE.Group;
  /** The light everywhere, for people and canoes passing through it. */
  field: GlowField;
  /** Call before each frame: the time, the camera, how far to draw (1 is everything), and whether water is in sight. */
  tick: (t: number, camera: THREE.PerspectiveCamera, reach: number, water: boolean, px: number) => void;
  /** Draws what the water mirrors. */
  reflect: (gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void;
  /** 0 to 1: how much of the forest's own sky covers the ordinary one. */
  sky: (k: number) => void;
  /** A meteor crossing the forest's sky (see nightSky.ts). */
  meteor: (k: number, from: [number, number, number], to: [number, number, number]) => void;
  /** Everything there is to draw, one of each: for getting the graphics card ready before anyone sees it. */
  sample: () => THREE.Object3D[];
  /** Materials for things that move through the forest. */
  timber: THREE.Texture;
  dispose: () => void;
}

const col = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const TEAL = '#12e0c8'; const CYAN = '#1fa8ff'; const BLUE = '#36b0ff'; const VIOLET = '#a56bff'; const MAGENTA = '#ff58b0'; const AMBER = '#ff9a2e';
const WHITE = new THREE.Color(1, 1, 1);
const DARK = new THREE.Color(0, 0, 0);

/** Grows the forest a little at a time: run it a few milliseconds each frame until it is done. */
export function* growForest(low: boolean): Generator<void, Forest> {
  const group = new THREE.Group();
  const rand = seededRandom(9001);
  const between = (a: number, b: number) => a + rand() * (b - a);
  const lamps: Lamp[] = [];
  const junk: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(x: T): T => { junk.push(x); return x; };

  // --- the land, measured once -------------------------------------------------
  // measured the same on every device, so the same plants grow in the same places
  const STEP = 0.55;
  const NX = Math.ceil((FOREST.x1 - FOREST.x0) / STEP);
  const NZ = Math.ceil((FOREST.z1 - FOREST.z0) / STEP);
  const high = new Float32Array((NX + 1) * (NZ + 1));
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i <= NX; i++) high[j * (NX + 1) + i] = land(FOREST.x0 + i * STEP, FOREST.z0 + j * STEP);
    if (j % 4 === 3) yield;
  }
  const ground = (x: number, z: number): number => {
    const u = Math.min(NX - 0.001, Math.max(0, (x - FOREST.x0) / STEP)); const v = Math.min(NZ - 0.001, Math.max(0, (z - FOREST.z0) / STEP));
    const i = Math.floor(u); const j = Math.floor(v); const a = u - i; const b = v - j; const q = j * (NX + 1) + i;
    return (high[q] * (1 - a) + high[q + 1] * a) * (1 - b) + (high[q + NX + 1] * (1 - a) + high[q + NX + 2] * a) * b;
  };
  const dry = (x: number, z: number) => ground(x, z) > WATER_Y + 0.06;

  // --- surfaces ------------------------------------------------------------------
  const T = low ? 256 : 512;
  const maps: Record<string, THREE.Texture> = {};
  for (const [name, make] of Object.entries({ bark, rock, soil, timber, leaf: leafSkin, bough, beard })) { maps[name] = keep(make(T)); yield; }
  const mat = (f: Finish) => keep(forestMaterial(f));
  const M = {
    ground: mat({ map: maps.soil, bump: 0.05, wet: 0.35, tight: 26, moss: 1, sky: 0.55 }),
    bark: mat({ map: maps.bark, bump: 0.075, wet: 0.42, tight: 30, moss: 0.95, sky: 0.8 }),
    barkNear: mat({ map: maps.bark, bump: 0.075, wet: 0.42, tight: 30, moss: 0.95, sky: 0.8, melt: true }),
    barkAway: mat({ map: maps.bark, bump: 0.075, wet: 0.42, tight: 30, moss: 0.95, sky: 0.8, melt: true }),
    rock: mat({ map: maps.rock, bump: 0.07, wet: 1.1, tight: 60, moss: 0.9, sky: 0.8 }),
    cave: mat({ map: maps.rock, bump: 0.07, wet: 1.5, tight: 70, moss: 0.35, sky: 0, side: THREE.DoubleSide }),
    clear: mat({ wet: 2.6, tight: 160, thin: 0.5, crowd: true, side: THREE.DoubleSide }),
    wood: mat({ map: maps.timber, bump: 0.006, wet: 0.5, tight: 38, sky: 0.7 }),
    metal: mat({ wet: 1.4, tight: 40, side: THREE.DoubleSide, sky: 0.7 }),
    strip: mat({ self: true, side: THREE.DoubleSide }),
    leaf: mat({ map: maps.leaf, bump: 0.003, wet: 0.7, tight: 46, thin: 0.9, sway: 0.03, crowd: true, side: THREE.DoubleSide, inner: 1 }),
    blade: mat({ leafy: true, wet: 0.45, tight: 40, thin: 1, sway: 0.03, crowd: true, side: THREE.DoubleSide, inner: 1 }),
    plain: mat({ leafy: true, wet: 0.35, tight: 30, thin: 1, sway: 0.035, crowd: true, side: THREE.DoubleSide }),
    glass: mat({ wet: 2.2, tight: 120, thin: 0.6, sway: 0.012, crowd: true, side: THREE.DoubleSide }),
    ribs: mat({ wet: 0.9, tight: 60, thin: 0.6, sway: 0.01, crowd: true, side: THREE.DoubleSide, inner: 2 }),
    flesh: mat({ wet: 0.6, tight: 50, thin: 0.8, sway: 0.03, crowd: true, side: THREE.DoubleSide }),
    coral: mat({ wet: 0.5, tight: 34, thin: 0.7, sway: 0.03, crowd: true, inner: 6 }),
    silk: mat({ wet: 1.1, tight: 70, thin: 0.9, sway: 0.03, crowd: true, side: THREE.DoubleSide, inner: 5 }),
    web: mat({ wet: 0.4, tight: 30, crowd: true, inner: 3 }),
    spots: mat({ wet: 0.8, tight: 50, sway: 0.02, crowd: true, inner: 4 }),
    bell: mat({ front: 0.5, wet: 0.5, tight: 50, thin: 0.8, sway: 0.09, crowd: true, side: THREE.DoubleSide, inner: 2 }),
    vine: mat({ wet: 1.2, tight: 80, sway: 0.07, crowd: true }),
    bough: mat({ map: maps.bough, cut: 0.45, thin: 1.1, wet: 0.35, tight: 24, sway: 0.05, crowd: true, side: THREE.DoubleSide, sky: 1 }),
    beard: mat({ map: maps.beard, cut: 0.35, thin: 0.9, sway: 0.09, crowd: true, side: THREE.DoubleSide, sky: 1 }),
  };

  // --- planting tools ---------------------------------------------------------------
  const herd = new Herd();
  const later: Array<() => void> = [];
  /** near, mid, seen: where it turns to its simple form, its distant form, and is left out. mirror: how far off the water still shows it. */
  const kind = (make: (l: grow.Level) => Shape, material: THREE.Material, probe: number, [near, mid, seen, mirror]: [number, number, number, number]): Kind => {
    const forms = [] as unknown as [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry];
    for (const l of [0, 1, 2] as const) later.push(() => { forms[l] = keep(make(l).geometry()); });
    return { forms, material, probe, near, mid, seen, mirror };
  };
  const once = (make: () => Shape, material: THREE.Material, probe: number, seen: number, mirror = 0): Kind => { const g = keep(make().geometry()); return { forms: [g, g, g], material, probe, near: 0, mid: 0, seen, mirror }; };
  const card = (n: number) => () => new Shape().sheet(n, n, (u, v, o) => o.set(u - 0.5, -0.9 * ((u - 0.5) ** 2 + (v - 0.5) ** 2) * 1.6, v - 0.5), () => WHITE, () => 0, (u, v) => Math.hypot(u - 0.5, v - 0.5));
  const K = {
    bulb: kind(grow.glassBulb, M.glass, 0.25, [3, 9, 45, 26]), cap: kind((l) => grow.mushrooms(61, l === 2 ? 3 : l ? 5 : 7, l), M.ribs, 0.12, [2.2, 7, 38, 0]), cap2: kind((l) => grow.mushrooms(67, l === 2 ? 2 : l ? 4 : 5, l), M.ribs, 0.12, [2.2, 6, 26, 0]),
    star: kind(grow.starFlower, M.flesh, 0.5, [3.5, 11, 55, 30]), sword: kind(grow.swordFan, M.blade, 0.5, [4, 12, 55, 30]), ear: kind(grow.elephantEar, M.leaf, 0.7, [4.5, 13, 60, 26]),
    fern: kind((l) => grow.fern(l), M.plain, 0.4, [2.6, 8.5, 32, 0]), fern2: kind((l) => grow.fern(l, 107), M.plain, 0.4, [2.6, 8.5, 32, 0]), coil: kind(grow.coil, M.spots, 0.6, [3, 10, 45, 24]), reed: kind(grow.tubeReeds, M.ribs, 0.6, [4, 13, 60, 34]),
    clover: kind(grow.clover, M.plain, 0.08, [1.8, 6, 16, 0]), phlox: kind(grow.phlox, M.plain, 0.45, [3.2, 11, 36, 0]),
    pod: kind(grow.lanternPod, M.web, 0.3, [4, 12, 60, 36]), bell: kind(grow.moonBell, M.bell, -0.5, [6, 17, 85, 48]), shelf: kind(grow.shelf, M.ribs, 0, [5, 9, 32, 0]), pad: kind(grow.lilyPad, M.plain, 0.05, [5, 10, 42, 0]), lily: kind(grow.waterLily, M.flesh, 0.1, [6, 12, 45, 0]),
    spark: kind(grow.sparkle, M.flesh, 0.08, [2.2, 5, 18, 0]), tuft: kind(grow.tuft, M.plain, 0.15, [2.2, 6, 18, 0]), dew: kind(grow.dewVine, M.vine, -0.5, [4, 11, 40, 20]),
    parasol: kind(grow.parasol, M.ribs, 0.5, [7, 20, 90, 55]), reef: kind(grow.reefTree, M.coral, 1.2, [5, 14, 70, 40]), ribbon: kind(grow.ribbon, M.silk, 1, [4, 13, 60, 34]), pitcher: kind(grow.pitcher, M.spots, 0.4, [3, 9, 40, 22]), plume: kind(grow.plume, M.flesh, 0.7, [3.5, 11, 50, 26]),
    quartz: kind(grow.quartz, M.clear, 0.25, [5, 14, 50, 30]), frog: kind(grow.frog, M.plain, 0.08, [2.5, 6, 20, 0]),
    bough: { ...once(card(2), M.bough, 0, 200, 40), forms: [keep(card(4)().geometry()), keep(card(2)().geometry()), keep(card(1)().geometry())] as [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry], near: 9, mid: 26 },
    beard: once(() => new Shape().sheet(4, 6, (u, v, o) => o.set((u - 0.5) * (1 - 0.25 * v), -v - 0.16 * Math.pow((u - 0.5) * 2, 2) * (1 - v), 0.16 * Math.sin(u * 6 + v * 2)), () => WHITE, () => 0, (_u, v) => v, (u, v) => [u, 1 - v]), M.beard, -0.5, 60, 26),
    freckle: once(() => new Shape().lathe([[0.001, 0.5], [0.5, 0.35], [0.9, 0.1], [1, -0.2]], 6, () => WHITE, () => 1.1), M.flesh, 0, 24),
  } satisfies Record<string, Kind>;
  for (const make of later) { make(); yield; }
  type Name = keyof typeof K;
  const E = new THREE.Euler(); const Q = new THREE.Quaternion(); const P = v3(0, 0, 0); const S = v3(1, 1, 1);
  const matrix = (x: number, y: number, z: number, s: number, ry = 0, rx = 0, rz = 0, sy = s) => new THREE.Matrix4().compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(s, sy, s));
  const walkCache = (x: number, z: number) => walkDistance(x, z);
  const put = (k: Name, m: THREE.Matrix4, tint = WHITE, shine = DARK) => herd.put(K[k], m, tint, shine);
  const vary = (hex: string, k: number, spread = 0.05) => { const c = col(hex); const h = { h: 0, s: 0, l: 0 }; c.getHSL(h); c.setHSL((h.h + (rand() - 0.5) * spread + 1) % 1, h.s, h.l); return c.multiplyScalar(k); };
  const shineLamp = (x: number, y: number, z: number, c: THREE.Color, power: number, reach: number) => {
    const m = Math.max(c.r, c.g, c.b, 1e-4);
    if (power > 0.004) lamps.push({ x, y, z, r: (c.r / m) * power * 1.9, g: (c.g / m) * power * 1.9, b: (c.b / m) * power * 1.9, reach: reach * 1.3 });
  };
  /** How far into the other world a place is. Everything along the river is deep in it. */
  const magic = (x: number, z: number) => (z > 62 || x > 48 ? 1 : wonder(walkCache(x, z).s));

  const DAY: Partial<Record<Name, readonly [number, number, number]>> = { sword: [2.6, 1.5, 0.6], star: [1.7, 2.6, 1.6], reed: [0.7, 2.6, 0.55], coil: [0.8, 3.2, 0.5], ear: [1.7, 1.45, 0.9], clover: [1.4, 1.2, 0.8], fern: [1.25, 1.1, 0.75], fern2: [1.35, 1.1, 0.7], tuft: [1.7, 1.35, 0.8], spark: [1.3, 1.1, 1.05] };
  /** Leaf colour: ordinary garden greens by the gate, stranger shades further in. */
  const coat = (k: Name, w: number) => { const d = DAY[k]; return d ? new THREE.Color(d[0] + (1 - d[0]) * w, d[1] + (1 - d[1]) * w, d[2] + (1 - d[2]) * w) : new THREE.Color(1, 1, 1); };
  /** Plants one of a kind on the ground, with its own light. */
  const plant = (k: Name, x: number, z: number, s: number, hex: string, glow: number, o: { up?: number; power?: number; reach?: number; tilt?: number; y?: number } = {}) => {
    const g = magic(x, z) * glow;
    const c = vary(hex, g);
    const y = o.y ?? ground(x, z);
    put(k, matrix(x, y - 0.02, z, s, rand() * 6.28, (rand() - 0.5) * (o.tilt ?? 0.16), (rand() - 0.5) * (o.tilt ?? 0.16)), coat(k, magic(x, z)).multiplyScalar(between(0.8, 1.15)), c);
    if (o.power) shineLamp(x, y + (o.up ?? 0.3) * s, z, vary(hex, 1, 0), o.power * magic(x, z), o.reach ?? 3.2);
  };

  // --- boardwalk ------------------------------------------------------------------------
  const wood = new Still(16);
  const strips = new Still(24);
  const metal = new Still(24);
  const edge = (s: number, side: number, out: number) => { const p = walkAt(s); return { x: p.x - p.dz * side * out, z: p.z + p.dx * side * out }; };
  /** One plank between two cuts across the walk, rounded where feet and rain have worn it. */
  const plank = (a0: P3, a1: P3, b0: P3, b1: P3, top: number, tone: number) => {
    const u0 = rand(); const v0 = rand();
    const prof: Array<[number, number]> = [[0, -0.045], [0, -0.010], [0.035, -0.002], [0.12, 0], [0.88, 0], [0.965, -0.002], [1, -0.010], [1, -0.045]];
    const warp = (rand() - 0.5) * 0.006;
    wood.add(new Shape().sheet(low ? 3 : 6, prof.length - 1, (u, v, o) => {
      const f = v * (prof.length - 1); const i = Math.min(prof.length - 2, Math.floor(f)); const k = f - i;
      const w = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * k; const y = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * k;
      const ax = a0.x + (a1.x - a0.x) * w; const az = a0.z + (a1.z - a0.z) * w; const bx = b0.x + (b1.x - b0.x) * w; const bz = b0.z + (b1.z - b0.z) * w;
      o.set(ax + (bx - ax) * u, top + y + warp * Math.sin(u * 5 + v0 * 9), az + (bz - az) * u);
    }, () => col('#ffffff', tone), () => 0, undefined, (u, v) => [u0 + u * 1.1, v0 + v * 0.09]), a0.x, a0.z);
  };
  interface P3 { x: number; z: number }
  const PW = 0.145;
  for (let s = 0; s < WALK_LENGTH - PW; s += PW) {
    const e = WALK_WIDTH / 2 + (rand() - 0.5) * 0.02;
    // walkAt is every 25 cm, so blend for finer cuts
    const at = (q: number, side: number): P3 => { const f = q / 0.25; const i = Math.floor(f); const a = edge(i * 0.25, side, e); const b = edge((i + 1) * 0.25, side, e); return { x: a.x + (b.x - a.x) * (f - i), z: a.z + (b.z - a.z) * (f - i) }; };
    plank(at(s + 0.004, 1), at(s + PW - 0.004, 1), at(s + 0.004, -1), at(s + PW - 0.004, -1), deckHeight(s) + (rand() - 0.5) * 0.003, between(0.72, 1.12));
    if (Math.round(s / PW) % 24 === 0) yield;
  }
  // rounded rails along both edges, with a line of light tucked under each
  for (const side of [1, -1]) {
    const END = WALK_LENGTH - 0.85;
    for (let s = 0; s < END; s += 4) {
      const pts: THREE.Vector3[] = []; const under: THREE.Vector3[] = []; const lip: THREE.Vector3[] = [];
      for (let q = s; q <= Math.min(END, s + 4) + 0.01; q += 0.5) {
        const e = edge(q, side, WALK_WIDTH / 2 + 0.035); const u = edge(q, side, WALK_WIDTH / 2 + 0.02);
        pts.push(v3(e.x, deckHeight(q) + 0.035, e.z)); under.push(v3(u.x, deckHeight(q) - 0.055, u.z));
        const n = edge(q, side, WALK_WIDTH / 2 - 0.012); lip.push(v3(n.x, deckHeight(q) + 0.012, n.z));
      }
      if (pts.length < 2) continue;
      wood.add(new Shape().tube(pts, () => 0.05, low ? 6 : 10, low ? 8 : 16, () => col('#ffffff', 0.72)), pts[0].x, pts[0].z);
      const w = wonder(s + 2);
      const warm = col('#ffb566', 1.1).lerp(col('#5fdccb', 0.62), w);
      const line = warm.clone().multiplyScalar(0.5);
      strips.add(new Shape().tube(under, () => 0.009, 5, 16, () => warm, () => 1), under[0].x, under[0].z);
      strips.add(new Shape().tube(lip, () => 0.005, 5, 16, () => line, () => 1), under[0].x, under[0].z);
      for (let q = s + 0.5; q < Math.min(END, s + 4); q += 1) {
        const e = edge(Math.min(q, WALK_LENGTH), side, WALK_WIDTH / 2 + 0.16); const k = edge(Math.min(q, WALK_LENGTH), side, WALK_WIDTH / 2 - 0.05);
        shineLamp(e.x, deckHeight(q) - 0.05, e.z, warm, 0.10 + 0.05 * (1 - w), 2.4);
        shineLamp(k.x, deckHeight(q) + 0.10, k.z, warm, 0.05 + 0.02 * (1 - w), 1.5);
      }
    }
    // posts down into the water
    for (let s = 3; s < WALK_LENGTH; s += 2.4) {
      const e = edge(s, side, WALK_WIDTH / 2 - 0.16);
      if (dry(e.x, e.z)) continue;
      wood.add(new Shape().tube([v3(e.x, -1.4, e.z), v3(e.x, -0.6, e.z), v3(e.x, deckHeight(s) - 0.05, e.z)], () => 0.085, 8, 3, () => col('#ffffff', 0.5)), e.x, e.z);
    }
  }
  // the dock: a wide landing where the walk meets the river
  for (let x = DOCK.x0; x < DOCK.x1; x += PW) plank({ x: x + 0.004, z: DOCK.z1 }, { x: x + PW - 0.004, z: DOCK.z1 }, { x: x + 0.004, z: DOCK.z0 }, { x: x + PW - 0.004, z: DOCK.z0 }, DOCK.y + 0.004, between(0.72, 1.1));
  for (let x = DOCK.x0 + 0.3; x <= DOCK.x1; x += 2.2) {
    const tall = 0.72;
    wood.add(new Shape().tube([v3(x, -1.6, DOCK.z1 + 0.08), v3(x, 0, DOCK.z1 + 0.08), v3(x, tall, DOCK.z1 + 0.08)], (t) => 0.095 + 0.012 * Math.sin(t * 20) * (t > 0.7 ? 1 : 0), low ? 8 : 14, 8, () => col('#ffffff', 0.62)), x, DOCK.z1);
    wood.add(new Shape().lathe([[0.001, 0.05], [0.08, 0.04], [0.115, 0.0], [0.1, -0.02]], 14, () => col('#ffffff', 0.7), () => 0).move(new THREE.Matrix4().makeTranslation(x, tall, DOCK.z1 + 0.08)), x, DOCK.z1);
    plantLantern(x, tall + 0.05, DOCK.z1 + 0.08);
  }
  function plantLantern(x: number, y: number, z: number) {
    put('bulb', matrix(x, y - 0.02, z, 0.48, rand() * 6), WHITE, vary(AMBER, 0.95));
    shineLamp(x, y + 0.12, z, col(AMBER), 0.34, 4.2);
  }
  strips.add(new Shape().tube([v3(DOCK.x0, DOCK.y - 0.06, DOCK.z1 + 0.01), v3((DOCK.x0 + DOCK.x1) / 2, DOCK.y - 0.06, DOCK.z1 + 0.01), v3(DOCK.x1, DOCK.y - 0.06, DOCK.z1 + 0.01)], () => 0.01, 5, 6, () => col('#1fe0d0', 0.95), () => 1), 33, DOCK.z1);
  for (let x = DOCK.x0; x <= DOCK.x1; x += 1.1) shineLamp(x, -0.08, DOCK.z1 + 0.2, col(TEAL), 0.12, 2.6);

  /** How far from the middle of the river: the canoes need the middle clear. */
  const channel = (x: number, z: number) => { let b = Infinity; for (const p of RIVER_LINE) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < b) b = d; } return Math.sqrt(b); };

  // --- giant trees -------------------------------------------------------------------------
  const barkStill = new Still(20);
  /** The same trees, simply, for when they are far off; and the ones that are always far off. */
  const barkFar = new Still(20);
  const barkBack = new Still(34);
  const hangs: Array<{ x: number; y: number; z: number; over: number }> = [];
  const leafHue = () => WHITE.clone().multiplyScalar(between(0.55, 0.95)).multiply(new THREE.Color(between(0.62, 0.8), 0.95, between(0.68, 0.95)));
  const crown = (x: number, y: number, z: number, r: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = rand() * 6.28; const d = r * Math.sqrt(rand());
      const card3 = matrix(x + Math.cos(a) * d, y + (rand() - 0.4) * r * 0.55, z + Math.sin(a) * d, between(1.5, 2.5) * (low ? 1.25 : 1), rand() * 6.28, (rand() - 0.5) * 1.5, (rand() - 0.5) * 1.5); const hue = leafHue();
      // slower devices leave out two in five, and draw the rest a little larger
      if (!low || i % 5 < 3) put('bough', card3, hue);
    }
  };
  /** One rainforest giant: fluted trunk, roots that grip the ground, twisting vines, heavy limbs. */
  const tree = (x: number, z: number, R: number, H: number, fine: boolean, reach?: { x: number; z: number; y: number }) => {
    const s = new Shape(); const f = new Shape();
    const y0 = ground(x, z);
    const bx = (rand() - 0.5) * H * 0.12; const bz = (rand() - 0.5) * H * 0.12;
    const n = 4 + Math.floor(rand() * 3); const ph = rand() * 6.28; const tw = (rand() - 0.5) * 2.4;
    const spine = [v3(x, y0 - 0.5, z), v3(x + bx * 0.3, y0 + H * 0.22, z + bz * 0.5), v3(x + bx * 1.0, y0 + H * 0.55, z + bz * 0.4), v3(x + bx * 0.6, y0 + H, z + bz)];
    const r = (t: number) => R * (0.5 + 0.12 * (1 - t) + 0.95 * Math.exp(-t * 15) - 0.22 * t);
    const flute = (a: number, t: number) => 1 + (0.09 + 0.5 * Math.exp(-t * 13)) * (Math.pow(Math.abs(Math.cos((a + ph + tw * t) * n * 0.5)), 1.6) - 0.45) + 0.035 * Math.sin(a * 9 + t * 40);
    const shade = (t: number) => col('#ffffff', 0.62 + 0.25 * Math.min(1, t * 4));
    if (fine) s.tube(spine, r, low ? 18 : 30, low ? 24 : 40, shade, undefined, undefined, flute, 0.85);
    f.tube(spine, r, fine ? 10 : 8, fine ? 12 : 8, shade, undefined, undefined, flute, 0.85);
    const roots = fine ? n + 3 : 0;
    for (let i = 0; i < roots; i++) {
      const a = (i / roots) * 6.28 + ph + (rand() - 0.5) * 0.5; const L = R * between(2.2, 4.4); const w = (rand() - 0.5) * 1.1;
      const pts = [0, 0.18, 0.42, 0.7, 1].map((t, k) => { const q = a + w * t; const px = x + Math.cos(q) * (R * 0.55 + L * t); const pz = z + Math.sin(q) * (R * 0.55 + L * t); return v3(px, k === 0 ? y0 + R * 1.15 : ground(px, pz) + [0, 0.34 * R, 0.12 * R, 0.02, -0.12][k], pz); });
      if (walkCache(pts[4].x, pts[4].z).d < 1.5 || walkCache(pts[3].x, pts[3].z).d < 1.5 || channel(pts[4].x, pts[4].z) < 1.7 || channel(pts[3].x, pts[3].z) < 1.7) continue;
      s.tube(pts, (t) => R * (0.25 - 0.2 * t), low ? 6 : 10, low ? 7 : 14, () => col('#ffffff', 0.72), undefined, undefined, (q, t) => 1 + 0.14 * Math.sin(q * 3 + t * 8), 0.5);
      f.tube(pts, (t) => R * (0.25 - 0.2 * t), 4, 4, () => col('#ffffff', 0.72), undefined, undefined, undefined, 0.5);
    }
    const curve = new THREE.CatmullRomCurve3(spine);
    // vines that climbed it long ago
    for (let i = 0; i < (fine ? 3 : 0); i++) {
      const a0 = rand() * 6.28; const turn = between(1.5, 4) * (rand() < 0.5 ? -1 : 1);
      s.tube(Array.from({ length: 11 }, (_, k) => { const t = 0.01 + (k / 10) * 0.85; const c = curve.getPointAt(t); const a = a0 + turn * t * 2; const q = r(t) * flute(a, t) * 1.03; return v3(c.x + Math.cos(a) * q, c.y, c.z - Math.sin(a) * q); }), (t) => R * (0.075 - 0.04 * t), 6, low ? 18 : 34, () => col('#ffffff', 0.62), undefined, undefined, (q, t) => 1 + 0.12 * Math.sin(q * 2 + t * 50), 0.3);
    }
    const limbs = fine ? 6 : 4;
    for (let i = 0; i < limbs; i++) {
      const t = 0.5 + 0.45 * (i / limbs); const from = curve.getPointAt(t);
      let a = rand() * 6.28; let L = H * between(0.28, 0.45); let up = between(0.4, 1.6);
      if (reach && i < 2) { a = Math.atan2(reach.z - from.z, reach.x - from.x) + (i - 0.5) * 0.5; L = Math.hypot(reach.x - from.x, reach.z - from.z) * (1.15 + i * 0.25); up = reach.y - from.y + i * 1.2; }
      const c = Math.cos(a); const d = Math.sin(a); const k = (rand() - 0.5) * 0.7;
      const pts = [from, v3(from.x + c * L * 0.3, from.y + up * 0.5 + L * 0.10, from.z + d * L * 0.3), v3(from.x + Math.cos(a + k * 0.4) * L * 0.68, from.y + up * 0.95 + L * 0.05, from.z + Math.sin(a + k * 0.4) * L * 0.68), v3(from.x + Math.cos(a + k) * L, from.y + up - L * 0.04, from.z + Math.sin(a + k) * L)];
      if (fine) s.tube(pts, (q) => R * (0.26 - 0.2 * q), low ? 7 : 9, low ? 10 : 14, () => col('#ffffff', 0.6), undefined, undefined, (q, w) => 1 + 0.12 * Math.sin(q * 3 + w * 12), 0.5);
      f.tube(pts, (q) => R * (0.26 - 0.2 * q), 4, fine ? 5 : 4, () => col('#ffffff', 0.6), undefined, undefined, undefined, 0.5);
      const lc = new THREE.CatmullRomCurve3(pts);
      if (fine) for (let h = 0; h < 5; h++) { const p = lc.getPoint(0.35 + h * 0.15); hangs.push({ x: p.x, y: p.y - 0.08, z: p.z, over: reach && i < 2 ? 1 : 0 }); }
      crown(pts[3].x, pts[3].y + 0.5, pts[3].z, L * 0.5, fine ? 13 : 7);
      crown(pts[2].x, pts[2].y + 0.8, pts[2].z, L * 0.4, fine ? 9 : 4);
    }
    crown(spine[3].x, spine[3].y, spine[3].z, H * 0.26, fine ? 18 : 10);
    if (fine) { barkStill.add(s, x, z); barkFar.add(f, x, z); } else barkBack.add(f, x, z);
    // freckles of light in the bark, and shelves of fungus
    const g = magic(x, z);
    if (fine && g > 0.15) {
      const hue = [TEAL, CYAN, VIOLET][Math.floor(rand() * 3)];
      const count = Math.floor(between(20, 60) * g);
      for (let i = 0; i < count; i++) {
        const t = 0.045 + 0.42 * Math.pow(rand(), 1.5); const c = curve.getPointAt(t); const seam = (Math.floor(rand() * n) + 0.5) * (6.283 / n) * 1.0; const a = seam - ph - tw * t + (rand() - 0.5) * 0.7;
        const q = r(t) * flute(a, t); const nx = Math.cos(a); const nz = -Math.sin(a);
        const m = new THREE.Matrix4().compose(v3(c.x + nx * q, c.y, c.z + nz * q), new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), v3(nx, 0.1, nz).normalize()), v3(1, 1, 1).multiplyScalar(between(0.009, 0.028)));
        put('freckle', m, WHITE, vary(hue, between(0.35, 0.95) * g));
        if (i % 5 === 0) shineLamp(c.x + nx * (q + 0.25), c.y, c.z + nz * (q + 0.25), col(hue), 0.05 * g, 1.8);
      }
      if (rand() < 0.65) for (let i = 0; i < 5; i++) {
        const t = 0.07 + i * 0.03 + rand() * 0.02; const c = curve.getPointAt(t); const a = ph * 2 + i * 0.45; const q = r(t) * flute(a, t) * 0.96; const nx = Math.cos(a); const nz = -Math.sin(a);
        put('shelf', matrix(c.x + nx * q, c.y, c.z + nz * q, between(0.9, 1.7), Math.atan2(nx, nz)), WHITE, vary(hue === VIOLET ? CYAN : AMBER, 0.85 * g));
        shineLamp(c.x + nx * (q + 0.2), c.y - 0.12, c.z + nz * (q + 0.2), col(hue === VIOLET ? CYAN : AMBER), 0.07 * g, 1.8);
      }
    }
  };

  const trunks: Array<{ x: number; z: number; r: number }> = [];
  const room = (x: number, z: number, r: number) => trunks.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r);
  /** Clear of the vaults the river runs under. */
  const vaults = UNDERPASSES.map((u) => RIVER_LINE.slice(u.from - 1, u.to + 2));
  const open = (x: number, z: number, d: number) => vaults.every((v) => v.every((p) => Math.hypot(p.x - x, p.z - z) > p.w + d));
  const inside = (x: number, z: number) => !taken(x - 0.6, z - 1.6) && x > FOREST.x0 + 1 && x < FOREST.x1 - 1 && z > FOREST.z0 + 3.5 && z < FOREST.z1 - 1;
  const clearOfFalls = (x: number, z: number) => FALLS.every((f) => Math.hypot(f.x - x, f.z - z) > 7.5);
  /** The terrace fence, with room for a trunk. */
  const z0gate = (_x: number, z: number) => z < 16.5;
  // great trees that lean their limbs over the walk
  for (let s = 9, side = 1; s < WALK_LENGTH - 6; s += between(6.5, 9), side = -side) {
    for (const q of [side, -side]) {
      let done = false;
      for (let tries = 0; tries < 12 && !done; tries++) {
        const e = edge(s + (rand() - 0.5) * 3, q, between(3.4, 6.2)); const R = between(0.6, 1.15);
        if (!dry(e.x, e.z) || z0gate(e.x, e.z) || walkCache(e.x, e.z).d < 2.0 + R || !room(e.x, e.z, 1.9) || !clearOfFalls(e.x, e.z) || !inside(e.x, e.z)) continue;
        const o = edge(s + (rand() - 0.5) * 4, -q, 0.6);
        tree(e.x, e.z, R, between(12, 17), true, { x: o.x, z: o.z, y: between(4.4, 6) });
        trunks.push({ x: e.x, z: e.z, r: R * 1.6 });
        done = true;
        yield;
      }
    }
  }
  // along the river, some leaning right out over it
  for (let i = 0; i < RIVER_LINE.length; i += 5) {
    const p = RIVER_LINE[i]; const side = i % 2 ? 1 : -1;
    for (let tries = 0; tries < 8; tries++) {
      const out = p.w + between(1.6, 4.5); const x = p.x - p.dz * side * out; const z = p.z + p.dx * side * out; const R = between(0.6, 1.1);
      if (!inside(x, z) || !dry(x, z) || !open(x, z, 3.2) || Math.hypot(ISLAND.x - x, ISLAND.z - z) < 21 || walkCache(x, z).d < 3 || !room(x, z, 2) || !clearOfFalls(x, z)) continue;
      tree(x, z, R, between(12, 16), true, { x: p.x, z: p.z, y: between(4, 5.6) });
      trunks.push({ x, z, r: R * 1.6 });
      yield;
      break;
    }
  }
  // Firefly Island: one enormous old tree, seen across the water from every side
  tree(ISLAND.x, ISLAND.z, 2.1, 21, true);
  trunks.push({ x: ISLAND.x, z: ISLAND.z, r: 3.6 });
  yield;
  // and the forest going on behind, tier after tier
  for (let i = 0, n = 0; i < 2600 && n < 180; i++) {
    const x = between(FOREST.x0, FOREST.x1); const z = between(FOREST.z0 + 6, FOREST.z1);
    if (!inside(x, z) || shore(x, z) < 1.4 || !open(x, z, 4) || Math.hypot(ISLAND.x - x, ISLAND.z - z) < 20 || walkCache(x, z).d < 6.5 || !room(x, z, 2.4) || !clearOfFalls(x, z)) continue;
    const R = between(0.4, 0.95);
    tree(x, z, R, between(11, 18), false);
    trunks.push({ x, z, r: R * 1.6 });
    n++;
    if (n % 6 === 0) yield;
  }

  // --- what hangs from them --------------------------------------------------------------------
  for (const h of hangs) {
    const g = magic(h.x, h.z);
    const over = shore(h.x, h.z) < 0; const path = walkCache(h.x, h.z).d < 1.5;
    if (!open(h.x, h.z, 1.5)) continue;
    const floor = path ? 2.7 : over ? WATER_Y + (channel(h.x, h.z) < 1.6 ? 2.05 : 1.4) : ground(h.x, h.z) + 1.6;
    const drop = h.y - floor;
    if (drop < 0.6) continue;
    const roll = rand();
    if (roll < 0.36) {
      const L = Math.min(drop, between(1, 2.6));
      put('beard', matrix(h.x, h.y + 0.1, h.z, between(0.7, 1.3), rand() * 6.28, 0, 0, L), new THREE.Color(0.42, 0.62, 0.52).multiplyScalar(between(0.5, 0.9)), DARK);
    } else if (roll < 0.74) {
      for (let k = 0; k < 4; k++) {
        const L = Math.min(drop, between(1.2, 4.2));
        put('dew', matrix(h.x + (rand() - 0.5) * 0.9, h.y, h.z + (rand() - 0.5) * 0.9, 1.6, rand() * 6.28, 0, 0, L), WHITE, vary(rand() < 0.75 ? CYAN : TEAL, between(0.35, 0.8) * g));
      }
      shineLamp(h.x, h.y - Math.min(drop, 2.4) * 0.6, h.z, col(CYAN), 0.10 * g, 3);
    } else if (g > 0.55 && drop > 1.3 && (over || h.over)) {
      const s = between(0.4, 0.85); const L = Math.max(0.2, Math.min(drop - s * 2.1, between(0.3, 1.8)));
      if (drop - L - s * 2.1 < -0.3) continue;
      const hue = rand() < 0.6 ? MAGENTA : rand() < 0.6 ? VIOLET : '#ff5a78';
      const y = h.y - L - s * 0.6;
      put('bell', matrix(h.x, y, h.z, s, rand() * 6.28, (rand() - 0.5) * 0.12, (rand() - 0.5) * 0.12), WHITE, vary(hue, 0.78 * g));
      barkStill.add(new Shape().tube([v3(h.x, h.y + 0.1, h.z), v3(h.x + 0.05, h.y - L * 0.5, h.z), v3(h.x, y + s * 0.55, h.z)], () => 0.012, 5, 6, () => col('#ffffff', 0.4)), h.x, h.z);
      shineLamp(h.x, y - s * 0.7, h.z, col(hue), 0.75 * s * g, 5.5);
    }
  }

  yield;

  // --- the waterfalls ---------------------------------------------------------------------------------
  const rocks = new Still(22);
  const caveRock = new Still(1e6);
  const boulder = (x: number, y: number, z: number, r: number, squash = 0.7) => {
    const k = rand() * 50; const n = low ? 10 : 18;
    const f = (a: number, b: number) => 0.78 + 0.5 * hills(Math.cos(a) * Math.sin(b) * 1.6 + k, Math.sin(a) * Math.sin(b) * 1.6 + Math.cos(b) * 1.7 + k * 2);
    rocks.add(new Shape().sheet(n, Math.round(n * 0.6), (u, v, o) => { const a = u * 6.28318; const b = 0.001 + v * 3.1396; const q = r * f(a, b); o.set(x + Math.cos(a) * Math.sin(b) * q, y + Math.cos(b) * q * squash, z + Math.sin(a) * Math.sin(b) * q); }, () => col('#ffffff', 0.72), () => 0, undefined, (u, v) => [u * Math.max(1, Math.round(r * 2.5)), v * Math.max(0.6, r * 1.2)], true), x, z);
  };
  const fallM = keep(fallMaterial());
  const feet: Array<{ x: number; z: number; r: number }> = [];
  const spray: number[] = []; const throwAt: number[] = [];
  for (const f of FALLS) {
    yield;
    const c = Math.cos(f.r); const d = Math.sin(f.r);
    const to = (u: number, y: number, out: number) => v3(f.x + c * u + d * out, y, f.z - d * u + c * out);
    const W = f.w * 3.4; const top = f.h + 1.2; const k = f.x;
    // the lip juts out in the middle and the rock steps back in ledges
    const face = (u: number, y: number) => {
      // at both ends the wall turns back into the bank
      const end = Math.min(1, Math.max(0, (Math.abs(u) / (W * 0.5) - 0.62) / 0.38));
      const t = (y - WATER_Y) / f.h;
      // layered stone: beds of rock, each broken into blocks, stepping back as they climb
      const bed = y * 1.15 + hills(u * 0.4 + k, 2) * 1.4; const row = Math.floor(bed); const lift = bed - row;
      const block = hills(u * 0.75 + row * 7.3 + k, row * 3.1) * 1.5 + (hills(u * 2.3 + row * 3.7, y * 1.9 + k) - 0.5) * 0.6;
      // worn back where the water runs
      const worn = 0.45 + 0.55 * Math.min(1, Math.max(0, Math.abs(u) / f.w - 0.52) / 0.42);
      return -1.5 + block * worn * (0.75 + 0.25 * Math.min(1, (1 - lift) * 6)) - t * 1.1 + Math.pow(Math.abs(u) / (W * 0.5), 3) * 2.6 * (1 - end) - end * end * 2.4;
    };
    rocks.add(new Shape().sheet(low ? 44 : 100, low ? 34 : 76, (u, v, o) => { const a = (u - 0.5) * W; const e = Math.min(1, Math.max(0, (Math.abs(u - 0.5) * 2 - 0.62) / 0.38)); const y = WATER_Y - 0.8 + v * (top + 1.2 * hills(a * 0.5 + k, 3)) * (1 - 0.62 * e * e * (3 - 2 * e)); o.copy(to(a, y, face(a, y) - Math.max(0, v - 0.93) * 40)); }, () => col('#ffffff', 0.62), () => 0, undefined, (u, v) => [u * W * 0.42, v * top * 0.42], true), f.x, f.z);
    for (let i = 0; i < 16; i++) { const u = (i / 15 - 0.5) * f.w * 2.3 + (rand() - 0.5); const p = to(u, 0, between(-0.4, 1.3)); boulder(p.x, WATER_Y + between(-0.25, 0.1), p.z, between(0.3, 0.95)); }
    // tumbled stone where the wall meets the bank, so there is no straight join
    for (const s of [-1, 1]) for (let i = 0; i < 13; i++) { const u = s * W * between(0.30, 0.52); const p = to(u, 0, face(u, 0.3) + between(-0.1, 1.0)); const g = land(p.x, p.z); if (!taken(p.x, p.z)) boulder(p.x, Math.max(WATER_Y - 0.1, g) + between(-0.1, 0.12), p.z, between(0.35, 1.05) * (i < 4 ? 1.35 : 1), 0.8); }
    // the main fall in several sheets, one in front of the other, so it has body; thinner falls beside it
    const FALL: Array<[number, number, number, number, number]> = [[0, 1, 0, 0, 1], [0.1, 0.62, 0.26, 3.7, 1], [-0.12, 0.34, 0.44, 8.1, 1], [-0.86, 0.20, 0.1, 13.3, 0.72], [0.80, 0.26, 0.1, 17.9, 0.60], [1.12, 0.10, 0.1, 21.1, 0.84]];
    /** How far out water has been pushed by the time it is down to `y`: it runs over each ledge and never back into the rock. Worked out once for every hand's breadth of wall. */
    const columns = new Map<string, Float32Array>();
    const DOWN = 0.2;
    const column = (n: number, h: number): Float32Array => {
      const key = `${n}:${h}`; const had = columns.get(key); if (had) return had;
      const rows = Math.ceil(h / DOWN) + 7; const c0 = new Float32Array(rows); let m = -9;
      for (let i = 0; i < rows; i++) { const y = Math.max(WATER_Y, WATER_Y + h - i * DOWN); for (const du of [-0.36, -0.12, 0.12, 0.36]) m = Math.max(m, face(n * 0.2 + du, y)); c0[i] = m; }
      // it swings out over a ledge just before it, not in one step
      const soft = new Float32Array(rows);
      for (let i = 0; i < rows; i++) { let a = 0; for (let k = 1; k <= 6; k++) a += c0[Math.min(rows - 1, i + k)]; soft[i] = a / 6; }
      columns.set(key, soft);
      return soft;
    };
    const flows = (u: number, y: number, h: number) => {
      const f0 = Math.max(0, (WATER_Y + h - y) / DOWN); const n = Math.floor(u / 0.2); const q = u / 0.2 - n;
      const at = (c0: Float32Array) => { const i = Math.min(c0.length - 2, Math.floor(f0)); const k = Math.min(1, f0 - i); return c0[i] + (c0[i + 1] - c0[i]) * k; };
      return at(column(n, h)) * (1 - q) + at(column(n + 1, h)) * q;
    };
    for (const [cx, w, off, seed, tall] of FALL) {
      yield;
      const g = keep(new THREE.PlaneGeometry(1, 1, 20, 40)); const p = g.attributes.position as THREE.BufferAttribute; const info: number[] = [];
      const h = f.h * tall;
      for (let i = 0; i < p.count; i++) {
        const u0 = p.getX(i); const v = p.getY(i) + 0.5; const u = cx * f.w + u0 * f.w * w * (1 + 0.22 * (1 - v)); const y = WATER_Y - 0.6 + v * (h + 0.6);
        // it slides over the lip, then falls clear of the rock
        const over = Math.min(1, (1 - v) * 9);
        const q = to(u, y - (1 - over) * 0.05, Math.max(face(u, WATER_Y + h) + 0.28 + 0.75 * Math.sqrt(1 - v) * over, flows(u, Math.max(y, WATER_Y), h) + 0.10) + off + 0.07 * Math.sin(u0 * 9 + seed));
        p.setXYZ(i, q.x, q.y, q.z); info.push(seed, h, f.w * w);
      }
      g.setAttribute('info', new THREE.Float32BufferAttribute(info, 3));
      const m = new THREE.Mesh(g, fallM); m.renderOrder = 3; m.matrixAutoUpdate = false; m.layers.set(1);
      group.add(m);
    }
    const hue = f.hue > 0.7 ? VIOLET : CYAN;
    for (let y = 0.4; y < f.h; y += 1.6) for (const u of [-0.32, 0.32]) { const p = to(u * f.w, y, 0.9); shineLamp(p.x, y, p.z, col(hue), 0.62, 7); }
    const b = to(0, 0, 1.7); shineLamp(b.x, 0.25, b.z, col('#4fc8ff'), 1.5, 9);
    for (let i = 0; i < 26; i++) { const u = (rand() - 0.5) * W * 0.9; if (Math.abs(u) < f.w * 0.78) continue; const y = between(0.3, f.h); const p = to(u, y, face(u, y) + 0.05); put(rand() < 0.7 ? 'fern' : 'fern2', matrix(p.x, y, p.z, between(0.6, 1.2), Math.atan2(d, c) + (rand() - 0.5), 0.7), leafHue(), vary(TEAL, 0.5)); }
    for (let i = 0; i < (low ? 26 : 44); i++) { const u = (rand() - 0.5) * W * 0.95; const y = f.h + between(-0.5, 0.9); const p = to(u, y, face(u, Math.min(y, f.h)) + between(-0.1, 0.35)); put('beard', matrix(p.x, y + 0.15, p.z, between(0.28, 0.85), f.r + (rand() - 0.5) * 1.9, (rand() - 0.5) * 0.2, (rand() - 0.5) * 0.2, 0.5 + 2.4 * rand() * rand()), new THREE.Color(0.26, 0.48, 0.34).multiplyScalar(between(0.55, 1.15)), DARK); }
    // where it lands: nothing grows in the way, and drops leap up and fall back
    feet.push({ x: b.x, z: b.z, r: f.w * 0.62 + 0.7 });
    for (let i = 0; i < (low ? 70 : 150); i++) {
      const u = (rand() - 0.5) * f.w * 0.95; const p = to(u, WATER_Y, 0.55 + rand() * 0.9); const a = rand() * 6.28; const out = 0.25 + rand() * 0.9;
      spray.push(p.x, p.y, p.z); throwAt.push(Math.sin(f.r) * out + Math.cos(a) * 0.45, 1.5 + rand() * 2.4, Math.cos(f.r) * out + Math.sin(a) * 0.45, rand());
    }
    // mist where it lands
    for (let i = 0; i < 3; i++) { const p = to((i - 1) * f.w * 0.42, WATER_Y + 0.55, 1.6 + i * 0.2); mist(p.x, p.y, p.z, f.w * 0.55); }
  }
  function mist(x: number, y: number, z: number, r: number) {
    const m = new THREE.Mesh(sprayGeo, sprayM); m.position.set(x, y, z); m.scale.setScalar(r); m.renderOrder = 4; m.layers.set(HERE_LAYER); group.add(m);
  }

  // --- what the river runs under -----------------------------------------------------------------------------
  /** A point on a vault over the river: `v` along it, `a` from the left bank (0) over the top to the right (PI). */
  const over = (from: number, to: number) => (v: number, a: number, rx: number, H: number, out: THREE.Vector3, along = 0) => {
    const f = Math.min(to - from - 0.001, Math.max(0, v * (to - from))); const i = Math.floor(f); const k = f - i; const p = RIVER_LINE[from + i]; const q = RIVER_LINE[from + i + 1];
    const x = p.x + (q.x - p.x) * k; const z = p.z + (q.z - p.z) * k; const w = p.w + (q.w - p.w) * k; const c = Math.cos(a) * (w + rx);
    return out.set(x + p.dz * c + p.dx * along, WATER_Y - 0.7 + Math.pow(Math.max(0, Math.sin(a)), 0.72) * H, z - p.dx * c + p.dz * along);
  };
  const spot = v3(0, 0, 0); const probe = v3(0, 0, 0);
  for (const u of UNDERPASSES) {
    yield;
    const at = over(u.from, u.to); const K1 = u.from * 1.7; const long = (u.to - u.from) * 0.92;
    if (u.kind === 'roots') {
      // living roots of two old trees, grown together over the water into a green tunnel
      const n = Math.round(long / 0.42);
      for (let i = 0; i <= n; i++) {
        const v = i / n; const lean = (rand() - 0.5) * 0.30; const H = between(4.0, 4.9); const R = between(0.09, 0.26); const rx = between(0.5, 1.5);
        const pts = Array.from({ length: 9 }, (_, k) => { const t = k / 8; const o = v3(0, 0, 0); at(Math.min(1, Math.max(0, v + lean * Math.sin(t * 3.1 + i))), 0.02 + t * 3.10, rx + 0.35 * Math.sin(t * 9 + i * 1.7), H + 0.25 * Math.sin(t * 7 + i), o); if (k === 0 || k === 8) o.y -= 0.6; return o; });
        barkBack.add(new Shape().tube(pts, (t) => R * (1.35 - 0.7 * Math.sin(t * 3.14)), low ? 7 : 11, low ? 18 : 34, () => col('#ffffff', 0.72), undefined, undefined, (q, t) => 1 + 0.16 * Math.sin(q * 3 + t * 14), 0.45), pts[4].x, pts[4].z);
        if (i % 2) for (let k = 0; k < 3; k++) { const a = between(0.5, 2.6); at(v, a, 0.1, H - 0.35, spot); const drop = spot.y - WATER_Y - 1.75; if (drop > 0.3) put('beard', matrix(spot.x, spot.y + 0.1, spot.z, between(0.6, 1.1), rand() * 6.28, 0, 0, Math.min(drop, between(0.5, 1.6))), new THREE.Color(0.35, 0.68, 0.48), DARK); }
        if (i % 3 === 0) { const a = between(1.0, 2.1); at(v, a, 0, H - 0.2, spot); const q = between(0.24, 0.42); const hue = i % 2 ? VIOLET : MAGENTA; put('bell', matrix(spot.x, spot.y - 0.35, spot.z, q, rand() * 6.28), WHITE, vary(hue, 0.85)); shineLamp(spot.x, spot.y - 0.6, spot.z, col(hue), 0.42, 5); }
        for (let k = 0; k < 2; k++) { const a = rand() < 0.5 ? between(0.12, 0.5) : between(2.64, 3.0); at(v, a, 0.25, H, spot); put(k ? 'fern' : 'shelf', matrix(spot.x, spot.y, spot.z, between(0.7, 1.2), rand() * 6.28), k ? leafHue() : WHITE, vary(k ? TEAL : AMBER, 0.8)); if (!k) shineLamp(spot.x, spot.y + 0.1, spot.z, col(AMBER), 0.14, 2.6); }
      }
      continue;
    }
    const cave = u.kind === 'cave'; const H = cave ? 4.6 : 4.2; const thick = cave ? 4.2 : 2.0; const nv = Math.round(long * (low ? 1.4 : 2.6)); const nu = low ? 26 : 48;
    const lump = (a: number, v: number, q: number) => hills(a * 2.1 + K1 + q, v * long * 0.42 + q * 3) * 1.1 + (hills(a * 6.3 + q, v * long * 1.5 + K1) - 0.5) * 0.42;
    const innerAt = (a: number, v: number, o: THREE.Vector3) => { const j = lump(a, v, 0); return at(v, a, 0.75 - j * 0.55, H - j * 0.75, o, 0); };
    const outerAt = (a: number, v: number, o: THREE.Vector3) => { const j = lump(a, v, 9); return at(v, a, thick + j * 1.5, H + thick * 0.55 + j * 1.1, o, (v < 0.5 ? -1 : 1) * Math.pow(Math.abs(v - 0.5) * 2, 6) * 0.2); };
    const tile = (u0: number, v0: number): [number, number] => [u0 * 5.2, v0 * long * 0.42];
    caveRock.add(new Shape().sheet(nu, nv, (q, v, o) => { innerAt(q * 3.1416, v, o); }, () => col('#ffffff', 0.62), () => 0, undefined, tile), 0, 0);
    rocks.add(new Shape().sheet(nu, nv, (q, v, o) => { outerAt(q * 3.1416, v, o); }, () => col('#ffffff', 0.7), () => 0, undefined, tile, true), RIVER_LINE[u.from].x, RIVER_LINE[u.from].z);
    // the two mouths: rough rock from the inside round to the outside
    const inP = v3(0, 0, 0); const outP = v3(0, 0, 0);
    for (const end of [0, 1]) {
      const p = RIVER_LINE[end ? u.to : u.from]; const way = end ? 1 : -1;
      caveRock.add(new Shape().sheet(nu, 7, (q, v, o) => { const a = q * 3.1416; innerAt(a, end, inP); outerAt(a, end, outP); const b = way * (Math.sin(v * 3.1416) * (0.55 + 0.9 * hills(a * 2.4 + K1, v * 2 + end * 7))); o.copy(inP).lerp(outP, v); o.x += p.dx * b; o.z += p.dz * b; }, () => col('#ffffff', 0.68), () => 0, undefined, (q, v) => [q * 5.2, v * thick * 0.42], end === 0), p.x, p.z);
      for (let i = 0; i < (cave ? 90 : 54) * (low ? 0.6 : 1); i++) { const a = between(0.25, 2.9); innerAt(a, end, spot); const drop = spot.y - WATER_Y - (Math.abs(a - 1.57) < 0.8 ? 1.9 : 0.4); if (drop > 0.3) put('beard', matrix(spot.x + p.dx * way * between(0.1, 0.8), spot.y + 0.3, spot.z + p.dz * way * between(0.1, 0.8), between(0.16, 0.55), Math.atan2(p.dx, p.dz) + (rand() - 0.5) * 2.6, 0, (rand() - 0.5) * 0.12, Math.min(drop, 0.2 + 1.9 * rand() * rand() * rand())), new THREE.Color(0.10, 0.22, 0.17).multiplyScalar(between(0.6, 1.25)), DARK); }
      for (let i = 0; i < 12; i++) { const a = between(0.4, 2.7); outerAt(a, end ? 0.96 : 0.04, spot); put(i % 3 ? 'fern' : 'ear', matrix(spot.x, spot.y - 0.1, spot.z, between(0.6, 1.1), rand() * 6.28), leafHue(), vary(TEAL, 0.7)); }
    }
    // crystals along the waterline, and up the walls
    const stones = cave ? 46 : 12;
    for (let i = 0; i < stones; i++) {
      const left = rand() < 0.5; const a = left ? between(0.16, 0.62) : between(2.52, 2.98); const v = between(0.06, 0.94); innerAt(a, v, spot);
      const p = RIVER_LINE[Math.min(u.to, u.from + Math.round(v * (u.to - u.from)))]; const hue = cave ? (rand() < 0.62 ? CYAN : rand() < 0.6 ? VIOLET : TEAL) : (rand() < 0.6 ? AMBER : MAGENTA); const q = between(0.5, cave ? 1.5 : 1.05);
      const lean = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), v3((left ? -1 : 1) * p.dz * 0.75, 1, (left ? 1 : -1) * p.dx * 0.75).normalize());
      // set into the rock, the way crystals grow: a large one with smaller ones crowding its root
      const inX = (left ? 1 : -1) * p.dz * 0.30 * q; const inZ = (left ? -1 : 1) * p.dx * 0.30 * q;
      put('quartz', new THREE.Matrix4().compose(v3(spot.x + inX, spot.y - 0.20 * q, spot.z + inZ), lean, v3(q, q, q)), WHITE, vary(hue, 0.95));
      for (let n = 0; n < (low ? 2 : 4); n++) { innerAt(a + (rand() - 0.5) * 0.24, Math.min(0.99, Math.max(0.01, v + (rand() - 0.5) * 0.05)), probe); const w = q * between(0.22, 0.5); const turn = lean.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 1.1, rand() * 6, (rand() - 0.5) * 1.1))); put('quartz', new THREE.Matrix4().compose(v3(probe.x + inX * 0.5, probe.y - 0.06 * w, probe.z + inZ * 0.5), turn, v3(w, w, w)), WHITE, vary(hue, 0.8)); }
      shineLamp(spot.x + (left ? -1 : 1) * p.dz * 0.5, spot.y + 0.4 * q, spot.z + (left ? 1 : -1) * p.dx * 0.5, col(hue), (cave ? 0.34 : 0.4) * q, 4.6);
    }
    if (cave) {
      // a ceiling like a night sky of its own: threads of light, and thousands of pin pricks
      for (let i = 0; i < 230; i++) { const a = between(0.55, 2.6); innerAt(a, between(0.03, 0.97), spot); const L = Math.min(spot.y - WATER_Y - 1.75, between(0.25, 1.5)); if (L > 0.15) put('dew', matrix(spot.x, spot.y + 0.05, spot.z, 1.5, rand() * 6.28, 0, 0, L), WHITE, vary(rand() < 0.8 ? CYAN : TEAL, between(0.5, 1.0))); }
      for (let i = 0; i < 900; i++) { const a = between(0.3, 2.85); innerAt(a, rand(), spot); const q = between(0.008, 0.022); put('freckle', matrix(spot.x, spot.y - 0.03, spot.z, q, 0, 3.14), WHITE, vary(rand() < 0.7 ? CYAN : rand() < 0.5 ? TEAL : VIOLET, between(0.5, 1.3))); }
      for (let i = 0; i < 26; i++) { innerAt(between(0.9, 2.2), i / 25, spot); shineLamp(spot.x, spot.y - 0.5, spot.z, col(i % 3 ? CYAN : TEAL), 0.42, 5); }
      // water slides down either side of the way out, like curtains drawn back
      const p = RIVER_LINE[u.to];
      for (const side of [-1, 1]) for (const [w, off, seed] of [[1.25, 0, 3.1], [0.6, 0.18, 8.4]] as const) {
        const g = keep(new THREE.PlaneGeometry(1, 1, 10, 26)); const q = g.attributes.position as THREE.BufferAttribute; const info: number[] = [];
        for (let i = 0; i < q.count; i++) { const x = q.getX(i); const v = q.getY(i) + 0.5; const c = side * (2.35 + x * w); const go = 1.35 + off + 0.55 * Math.sqrt(1 - v); q.setXYZ(i, p.x + p.dz * c + p.dx * go, WATER_Y - 0.03 + v * 3.7, p.z - p.dx * c + p.dz * go); info.push(seed + side, 3.7, w); }
        g.setAttribute('info', new THREE.Float32BufferAttribute(info, 3));
        const m = new THREE.Mesh(g, fallM); m.renderOrder = 3; m.matrixAutoUpdate = false; m.layers.set(1); group.add(m);
        shineLamp(p.x + p.dz * side * 2.3 + p.dx * 2, 0.6, p.z - p.dx * side * 2.3 + p.dz * 2, col('#4fc8ff'), 0.6, 5);
      }
    }
  }

  // --- undergrowth ------------------------------------------------------------------------------------------
  const free = (x: number, z: number, d = 1.62) => !(x > DOCK.x0 - 0.7 && x < DOCK.x1 + 0.7 && z > DOCK.z0 - 0.7 && z < DOCK.z1 + 1.4) && !taken(x - 0.4, z - 0.3) && x > FOREST.x0 + 1 && x < FOREST.x1 - 1 && z < FOREST.z1 - 1 && dry(x, z) && open(x, z, 0.9) && walkCache(x, z).d > d && trunks.every((t) => Math.hypot(t.x - x, t.z - z) > t.r * 0.75) && feet.every((f) => Math.hypot(f.x - x, f.z - z) > f.r);
  /** How far each large plant spreads: none may hang over the boardwalk. */
  const SPREAD: Partial<Record<Name, number>> = { ear: 1.62, reef: 1.0, sword: 0.85, reed: 0.85, plume: 0.7, star: 0.62, ribbon: 0.55, fern: 0.85, fern2: 0.85 };
  const clearWalk = (k: Name, x: number, z: number, s: number) => walkCache(x, z).d > 1.12 + (SPREAD[k] ?? 0.2) * s;
  // the first stretch is an ordinary garden at its best: soft lights tucked low among flowers
  for (let s = 0.8, side = 1; s < 27; s += 1.5, side = -side) {
    const k = 1 - wonder(s); if (k < 0.05) continue;
    for (const [out, power, reach] of [[1.75, 0.22, 3.4], [4.2, 0.85, 6]] as const) {
      const e = edge(s, side, out + rand() * 0.4); shineLamp(e.x, ground(e.x, e.z) + (out < 2 ? 0.55 : 0.35), e.z, col(out < 2 ? '#ffc37a' : '#ffd9a6'), power * k, reach);
    }
    const e = edge(s, side, 1.55); const y = ground(e.x, e.z);
    if (!dry(e.x, e.z)) continue;
    metal.add(new Shape().tube([v3(e.x, y - 0.1, e.z), v3(e.x, y + 0.2, e.z), v3(e.x, y + 0.42, e.z)], () => 0.018, 6, 2, () => col('#5a4030', 0.7)).lathe([[0.02, y + 0.42], [0.05, y + 0.402], [0.10, y + 0.386], [0.15, y + 0.352], [0.152, y + 0.340]], 18, (q) => col('#7a5436', 0.55 + 0.35 * q), () => 0, undefined, 0, () => [e.x, e.z], true), e.x, e.z);
    strips.add(new Shape().lathe([[0.001, y + 0.352], [0.05, y + 0.351], [0.10, y + 0.349]], 10, () => col('#ffc884', 1.5 * k), () => 1, undefined, 0, () => [e.x, e.z]), e.x, e.z);
    shineLamp(e.x, y + 0.30, e.z, col('#ffbe78'), 0.20 * k, 2.4);
    // glass globes strung over the walk, the last of the terrace's light
    if (Math.floor(s / 1.5) % 2 === 0) {
      const g = edge(s + 0.5, side, 0.95); const gy = 2.55 + 0.35 * rand();
      metal.add(new Shape().tube([v3(g.x, gy + 0.13, g.z), v3(g.x + 0.02, gy + 1.6, g.z), v3(g.x, gy + 4.2, g.z)], () => 0.006, 4, 4, () => col('#3a2e26', 0.8)).lathe([[0.03, gy + 0.16], [0.045, gy + 0.13], [0.05, gy + 0.09]], 10, () => col('#c98a55', 0.9), () => 0, undefined, 0, () => [g.x, g.z], true), g.x, g.z);
      strips.add(new Shape().lathe([[0.05, gy + 0.10], [0.10, gy + 0.05], [0.125, gy - 0.02], [0.10, gy - 0.09], [0.05, gy - 0.125], [0.001, gy - 0.135]], 18, () => col('#ffab52', 0.95 * Math.max(0.3, k)), (q) => 1.0 + 0.35 * Math.exp(-Math.pow((q - 0.62) / 0.22, 2)), undefined, 0, () => [g.x, g.z], true), g.x, g.z);
      shineLamp(g.x, gy, g.z, col('#ffc487'), 1.5 * k, 6);
    }
  }
  // rows of glass bulbs keep the boardwalk company, in loose drifts with gaps
  for (const side of [1, -1]) for (let s = 11; s < WALK_LENGTH - 3; s += between(0.42, 1.0)) {
    if (hills(s * 0.35 + side * 20, 4) < 0.36) continue;
    const e = edge(s, side, between(1.52, 2.15)); if (!free(e.x, e.z, 1.42)) continue;
    plant('bulb', e.x, e.z, between(0.6, 1.25), TEAL, 1.0, { power: 0.17, up: 0.26, reach: 2.6, tilt: 0.3 });
  }
  // clumps: one star, with companions round it
  const HERO: Array<[Name, string, number, number, number]> = [
    // kind, light, glow, power, how often
    ['sword', BLUE, 0.9, 0.34, 6], ['star', MAGENTA, 0.95, 0.42, 3], ['ear', TEAL, 1.15, 0.14, 7], ['coil', CYAN, 0.95, 0.22, 2], ['reed', VIOLET, 0.95, 0.30, 2.6], ['pod', AMBER, 0.85, 0.34, 1.6], ['cap', CYAN, 0.95, 0.24, 5], ['fern', TEAL, 0.8, 0, 6],
  ];
  // the further you go, the less anything looks like home
  const STRANGE: typeof HERO = [['reef', '#ff7ab8', 0.95, 0.36, 3], ['ribbon', CYAN, 0.9, 0.26, 4], ['pitcher', '#ffd27a', 0.95, 0.22, 3], ['plume', VIOLET, 0.95, 0.20, 3], ['reef', TEAL, 0.95, 0.34, 2.4], ['quartz', '#7fd8ff', 0.9, 0.26, 1.2]];
  const draw = (list: typeof HERO) => { let q = rand() * list.reduce((a, h) => a + h[4], 0); for (const h of list) { q -= h[4]; if (q <= 0) return h; } return list[0]; };
  /** How strange it gets: nothing by the gate, a third of all plants past the lagoon, half along the river. */
  const pick = (x: number, z: number) => draw(rand() < (z > 84 || x > 48 ? 0.5 : magic(x, z) > 0.95 ? 0.36 : magic(x, z) > 0.5 ? 0.16 : 0) ? STRANGE : HERO);
  const PETAL = ['#cfcbe0', '#e39ab8', '#c94a70', '#a487d8', '#dccba6', '#b83a68'];
  const clump = (x: number, z: number, near: boolean) => {
    let [k, hue, glow, power] = pick(x, z);
    const g = magic(x, z);
    // the ordinary garden by the gate grows flowers, not lanterns
    if (g < 0.35 && (k === 'pod' || k === 'reed' || k === 'star' || k === 'coil' || (k === 'cap' && rand() < 0.6))) {
      const c = col(PETAL[Math.floor(rand() * PETAL.length)]);
      for (let i = 0; i < 4; i++) { const px = x + (rand() - 0.5) * 1.1; const pz = z + (rand() - 0.5) * 1.1; if (free(px, pz)) put('phlox', matrix(px, ground(px, pz) - 0.02, pz, between(0.8, 1.35), rand() * 6.28), c.clone().multiplyScalar(between(0.8, 1.05))); }
      [k, hue, glow, power] = HERO[7];
    }
    const n = k === 'pod' || k === 'coil' || k === 'reef' || k === 'quartz' ? 1 : Math.floor(between(1, near ? 3.4 : 2.2));
    for (let i = 0; i < n; i++) { const a = rand() * 6.28; const d = i ? between(0.4, 0.95) : 0; const px = x + Math.cos(a) * d; const pz = z + Math.sin(a) * d; const big = between(0.75, 1.3) * (g < 0.2 && k === 'star' ? 0.6 : 1); if (free(px, pz) && clearWalk(k, px, pz, big)) plant(k, px, pz, big, hue, glow, { power, up: 0.5, reach: 3.6 }); }
    for (let i = 0; i < (near ? 6 : 3); i++) {
      const a = rand() * 6.28; const d = between(0.5, 1.7); const px = x + Math.cos(a) * d; const pz = z + Math.sin(a) * d; if (!free(px, pz, 1.5)) continue;
      const r = rand();
      if (r < 0.42) { const f = between(0.55, 1.15); plant(rand() < 0.5 ? 'fern' : 'fern2', px, pz, Math.min(f, Math.max(0.35, (walkCache(px, pz).d - 1.12) / 0.85)), TEAL, 0.55); }
      else if (r < 0.72) plant('tuft', px, pz, between(0.7, 1.4), TEAL, 0);
      else if (r < 0.9) plant('spark', px, pz, between(0.8, 1.5), rand() < 0.6 ? CYAN : MAGENTA, 0.9, { power: 0.05, up: 0.12, reach: 1.4 });
      else plant('cap2', px, pz, between(0.7, 1.2), CYAN, 0.9, { power: 0.13, up: 0.18, reach: 2 });
    }
  };
  // parasol trees, standing about in twos and threes as tall as rooms
  for (let i = 0, n = 0; i < 900 && n < 46; i++) {
    const river = n > 14; const p = river ? RIVER_LINE[Math.floor(rand() * RIVER_LINE.length)] : walkAt(between(34, WALK_LENGTH - 4)); const side = rand() < 0.5 ? 1 : -1;
    const off = river ? (p as { w: number }).w + between(1.2, 7) : between(3.6, 9); const x = p.x - p.dz * side * off; const z = p.z + p.dx * side * off;
    if (!free(x, z, 3.4) || !room(x, z, 0.7) || !open(x, z, 4.5) || !clearOfFalls(x, z)) continue;
    const s = between(1.5, 4.1); const hue = rand() < 0.45 ? CYAN : rand() < 0.45 ? VIOLET : rand() < 0.5 ? TEAL : '#ff8ac0';
    plant('parasol', x, z, s, hue, 0.95, { power: 0.42 * s, up: 0.72, reach: 2.2 + s * 1.5, tilt: 0.12 });
    trunks.push({ x, z, r: 0.2 * s });
    n++;
  }
  // round the island's great tree: gold light climbing the trunk, and blossoms hung from its boughs
  const base = ground(ISLAND.x, ISLAND.z);
  for (let i = 0; i < 16; i++) { const a = i * 2.4; shineLamp(ISLAND.x + Math.cos(a) * 2.9, base + 0.4 + i * 0.52, ISLAND.z + Math.sin(a) * 2.9, col('#ffc061'), 0.95, 6.5); }
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4; const d = between(3.6, 8.5); const y = base + between(4.2, 7.6); const x = ISLAND.x + Math.cos(a) * d; const z = ISLAND.z + Math.sin(a) * d; const q = between(0.45, 0.95);
    put('bell', matrix(x, y, z, q, rand() * 6.28), WHITE, vary(i % 3 ? '#ffb84d' : MAGENTA, 0.85)); shineLamp(x, y - 0.7 * q, z, col(i % 3 ? '#ffb84d' : MAGENTA), 0.7 * q, 5.5);
    barkBack.add(new Shape().tube([v3(x, y + q * 0.5, z), v3(x, y + 3, z), v3(x, y + 7, z)], () => 0.012, 4, 2, () => col('#ffffff', 0.4)), x, z);
  }
  for (let i = 0; i < 26; i++) { const a = i * 2.4; const d = between(3.6, 11); clump(ISLAND.x + Math.cos(a) * d, ISLAND.z + Math.sin(a) * d, true); }
  yield;
  for (const side of [1, -1]) for (let s = 0.8; s < WALK_LENGTH - 1; s += between(0.75, 1.25)) {
    if (rand() < 0.3) yield;
    for (const [a, b] of [[1.75, 2.9], [3, 5.2], [5.4, 9.5]]) { const e = edge(s, side, between(a, b)); if (free(e.x, e.z)) clump(e.x, e.z, a < 5); }
    for (let i = 0; i < 9; i++) { const e = edge(s + rand(), side, 1.36 + 3.4 * Math.pow(rand(), 1.4)); if (free(e.x, e.z, 1.34)) plant('clover', e.x, e.z, between(0.8, 1.7), TEAL, 0); }
    for (let i = 0; i < 4; i++) { const e = edge(s + rand(), side, between(1.45, 3.4)); if (free(e.x, e.z, 1.38)) plant(rand() < 0.8 ? 'tuft' : 'spark', e.x, e.z, between(0.5, 1.2), CYAN, 0.9); }
  }
  for (let i = 0; i < RIVER_LINE.length; i += 1) for (const side of [1, -1]) {
    const p = RIVER_LINE[i];
    if (i % 6 === 0) yield;
    for (let k = 0; k < 3; k++) { const out = p.w + (k === 2 ? between(5, 10) : between(0.3, k ? 5.5 : 1.8)); const x = p.x - p.dz * side * out; const z = p.z + p.dx * side * out; if (free(x, z)) clump(x, z, k === 0); }
  }
  // and a low carpet between them, so no bank is bare
  for (let i = 0; i < RIVER_LINE.length; i++) for (const side of [1, -1]) {
    const p = RIVER_LINE[i];
    if (i % 8 === 0) yield;
    for (let k = 0; k < (low ? 4 : 6); k++) {
      const out = p.w + 0.25 + 9 * Math.pow(rand(), 1.3); const along = (rand() - 0.5) * 2.2; const x = p.x - p.dz * side * out + p.dx * along; const z = p.z + p.dx * side * out + p.dz * along;
      if (!free(x, z)) continue;
      const r = rand();
      if (r < 0.34) plant('clover', x, z, between(1.1, 2.1), TEAL, 0);
      else if (r < 0.62) plant('tuft', x, z, between(0.8, 1.6), TEAL, 0);
      else if (r < 0.86) plant(r < 0.74 ? 'fern' : 'fern2', x, z, between(0.6, 1.25), TEAL, 0.55);
      else plant('cap2', x, z, between(0.8, 1.4), rand() < 0.6 ? CYAN : VIOLET, 0.9, { power: 0.13, up: 0.18, reach: 2 });
    }
  }
  for (let a = 0; a < 6.28; a += 0.05) for (const [lo, hi] of [[0.2, 1.4], [1.5, 4], [4, 8]]) {
    const q = between(lo, hi); const x = LAGOON.x + Math.cos(a) * (LAGOON.rx + q); const z = LAGOON.z + Math.sin(a) * (LAGOON.rz + q);
    if (free(x, z)) clump(x, z, lo < 1);
  }
  // the lagoon's banks, stones at the edge of all water, and lilies on it
  for (let i = 0; i < 9000; i++) {
    if (i % 250 === 0) yield;
    const x = between(FOREST.x0, FOREST.x1); const z = between(FOREST.z0 + 2, FOREST.z1); const w = shore(x, z);
    if (w > 7 || w < -3.2 || !inside(x, z)) continue;
    const d = walkCache(x, z).d; const r = rand(); const mid = channel(x, z);
    if (w > 0.9) { if (r < 0.16 && free(x, z)) clump(x, z, false); }
    else if (w > -0.5) { if (r < 0.30 && d > 1.9 && mid > 2.1) boulder(x, WATER_Y + between(-0.12, 0.1), z, between(0.14, 0.62), 0.62); else if (r < 0.46 && w > 0.1 && free(x, z)) clump(x, z, true); }
    else if (d > 1.7 && r < 0.40 && mid > 1.65 && hills(x * 0.4, z * 0.4 + 30) > 0.52) {
      const s = between(0.2, 0.62);
      put('pad', matrix(x, WATER_Y + 0.004, z, s, rand() * 6.28, (rand() - 0.5) * 0.03, (rand() - 0.5) * 0.03), WHITE.clone().multiplyScalar(between(0.7, 1.1)), vary(TEAL, 0.9 * magic(x, z)));
      if (s > 0.36 && rand() < 0.13) put('frog', matrix(x - s * 0.3, WATER_Y + 0.02, z, between(0.8, 1.25), rand() * 6.28), WHITE, vary(rand() < 0.5 ? TEAL : '#ffd27a', 0.9));
      if (rand() < 0.3) { const hue = rand() < 0.5 ? VIOLET : rand() < 0.5 ? MAGENTA : CYAN; plant('lily', x + s * 0.3, z, between(0.8, 1.4), hue, 0.95, { y: WATER_Y + 0.05, power: 0.2, up: 0.15, reach: 2.6, tilt: 0.1 }); }
    }
  }
  // the slopes further off: ferns and glowing things in loose drifts, so no hillside lies bare
  for (let i = 0; i < (low ? 1500 : 3000); i++) {
    if (i % 250 === 0) yield;
    const x = between(FOREST.x0, FOREST.x1); const z = between(FOREST.z0 + 2, 90); const d = walkCache(x, z).d;
    if (d < 6 || d > 21 || shore(x, z) < 1 || !inside(x, z) || hills(x * 0.32 + 9, z * 0.32) < 0.42) continue;
    if (free(x, z)) clump(x, z, false);
  }
  // mossy fallen logs, crowded with mushrooms
  for (let s = 17; s < WALK_LENGTH - 5; s += between(7, 12)) {
    const side = rand() < 0.5 ? 1 : -1; const e = edge(s, side, between(2.3, 3.2)); if (!free(e.x, e.z, 2)) continue;
    const p = walkAt(s); const a = Math.atan2(p.dz, p.dx) + (rand() - 0.5) * 0.9; const L = between(1.4, 2.4); const r = between(0.17, 0.3);
    const ends = [-1, -0.3, 0.4, 1].map((t) => { const x = e.x + Math.cos(a) * t * L; const z = e.z + Math.sin(a) * t * L; return v3(x, ground(x, z) + r * 0.55, z); });
    if (ends.some((q) => walkCache(q.x, q.z).d < 1.5 || !dry(q.x, q.z))) continue;
    barkStill.add(new Shape().tube(ends, (t) => r * (1 - 0.25 * t), low ? 9 : 18, low ? 10 : 20, () => col('#ffffff', 0.8), undefined, undefined, (q, t) => 1 + 0.10 * Math.sin(q * 5 + t * 9), 0.5), e.x, e.z);
    const c = new THREE.CatmullRomCurve3(ends);
    for (let i = 0; i < 6; i++) { const q = c.getPoint(0.08 + i * 0.16); const y = q.y + r * 0.78; plant(i % 2 ? 'cap' : 'cap2', q.x + (rand() - 0.5) * r, q.z + (rand() - 0.5) * r, between(0.6, 1.1), CYAN, 1, { y, power: 0.20, up: 0.18, reach: 2.4 }); }
  }

  // --- light everything and hand it over ----------------------------------------------------------------------------
  const field = new GlowField(lamps);
  const gs = new Map<string, Shape>();
  const TILE = 26;
  /** Phones draw every other point of the land. */
  const EACH = low ? 2 : 1;
  for (let j = 0; j < NZ; j += TILE) for (let i = 0; i < NX; i += TILE) {
    const nx = Math.ceil(Math.min(TILE, NX - i) / EACH); const nz = Math.ceil(Math.min(TILE, NZ - j) / EACH); let wet = true;
    const at = (a: number, b: number) => Math.min(NZ, j + b * EACH) * (NX + 1) + Math.min(NX, i + a * EACH);
    for (let b = 0; b <= nz && wet; b++) for (let a = 0; a <= nx; a++) if (high[at(a, b)] > WATER_Y - 0.25) { wet = false; break; }
    if (wet) continue;
    const s = new Shape();
    for (let b = 0; b <= nz; b++) for (let a = 0; a <= nx; a++) {
      const q = at(a, b); const x = FOREST.x0 + (q % (NX + 1)) * STEP; const z = FOREST.z0 + Math.floor(q / (NX + 1)) * STEP;
      const h = high[q]; const L = high[Math.max(0, q - 1)]; const R = high[Math.min(high.length - 1, q + 1)]; const U = high[Math.max(0, q - NX - 1)]; const D = high[Math.min(high.length - 1, q + NX + 1)];
      s.pos.push(x, h, z); const n = v3((L - R) / (2 * STEP), 1, (U - D) / (2 * STEP)).normalize(); s.nor.push(n.x, n.y, n.z); s.uv.push(x / 1.9, z / 1.9);
      const damp = Math.min(1, Math.max(0, (h - WATER_Y) / 0.25)); s.tint.push(0.35 + 0.35 * damp, 0.35 + 0.35 * damp, 0.35 + 0.35 * damp); s.glow.push(0, 0);
      if (a < nx && b < nz) { const p = b * (nx + 1) + a; s.idx.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2); }
    }
    gs.set(`${i}:${j}`, s);
    yield;
  }
  for (const s of gs.values()) yield* new Still(1e6).add(s, 0, 0).build(field, M.ground, (_k, m) => { keep(m.geometry); group.add(m); });
  const always = (_k: string, m: THREE.Mesh) => { keep(m.geometry); group.add(m); };
  for (const [st, m] of [[wood, M.wood], [strips, M.strip], [metal, M.metal], [barkBack, M.bark], [rocks, M.rock], [caveRock, M.cave]] as const) yield* st.build(field, m, always);
  // near trees swap to their simple form once you are well past them
  const swaps = new Map<string, { fine?: THREE.Mesh; far?: THREE.Mesh; c: THREE.Vector3; r: number }>();
  const swap = (which: 'fine' | 'far') => (key: string, m: THREE.Mesh) => { always(key, m); const b = m.geometry.boundingSphere as THREE.Sphere; const e = swaps.get(key) ?? { c: b.center, r: b.radius }; e[which] = m; swaps.set(key, e);
    m.onBeforeRender = (_g, _s, _c, _b, material) => { const sm = material as THREE.ShaderMaterial; sm.uniforms.part.value = m.userData.part ?? 1; sm.uniformsNeedUpdate = true; }; };
  yield* barkStill.build(field, M.barkNear, swap('fine'));
  yield* barkFar.build(field, M.barkAway, swap('far'));
  yield* herd.build(field);
  group.add(herd.group);

  const water = keep(yield* buildWater(field, low));
  water.mesh.layers.set(HERE_LAYER);
  group.add(water.mesh);
  yield;

  // --- sky and drifting light ------------------------------------------------------------------------------------------
  const skyM = keep(forestSky());
  const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(110, 32, 20)), skyM);
  dome.renderOrder = -9.5; dome.frustumCulled = false; dome.layers.set(1);
  group.add(dome);
  const motes = driftMaterial();
  keep(motes);
  const mg = keep(new THREE.BufferGeometry()); const mp: number[] = []; const mc: number[] = [];
  // fireflies gather round the island's tree
  for (let i = 0; i < (low ? 110 : 230); i++) { const a = rand() * 6.283; const d = 2.6 + 12 * Math.pow(rand(), 0.8); mp.push(ISLAND.x + Math.cos(a) * d, ground(ISLAND.x, ISLAND.z) + between(0.5, 7.5), ISLAND.z + Math.sin(a) * d); const c = col('#ffd070'); mc.push(c.r, c.g, c.b, rand()); }
  for (let i = 0; i < (low ? 160 : 300); i++) {
    const s = between(20, WALK_LENGTH); const river = rand() < 0.45; const q = RIVER_LINE[Math.floor(rand() * RIVER_LINE.length)]; const e = river ? { x: q.x + (rand() - 0.5) * 14, z: q.z + (rand() - 0.5) * 14 } : edge(s, rand() < 0.5 ? 1 : -1, between(0.5, 9));
    mp.push(e.x, between(0.3, 3.4), e.z); const c = col(rand() < 0.62 ? '#ffd27a' : rand() < 0.6 ? '#7ff0ff' : '#d6a0ff'); mc.push(c.r, c.g, c.b, rand());
  }
  mg.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3)); mg.setAttribute('hue', new THREE.Float32BufferAttribute(mc, 4));
  const dots = new THREE.Points(mg, motes); dots.frustumCulled = false; dots.renderOrder = 5; dots.layers.set(HERE_LAYER);
  group.add(dots);

  const sg = keep(new THREE.BufferGeometry()); const sprayDrops = keep(sprayMaterial());
  sg.setAttribute('position', new THREE.Float32BufferAttribute(spray, 3)); sg.setAttribute('go', new THREE.Float32BufferAttribute(throwAt, 4));
  const splash = new THREE.Points(sg, sprayDrops); splash.frustumCulled = false; splash.renderOrder = 4; splash.layers.set(HERE_LAYER);
  group.add(splash);

  const life = creatures(low, rand, ground);
  for (const m of life.meshes) { keep(m.geometry); keep(m.material as THREE.Material); m.layers.set(HERE_LAYER); m.frustumCulled = false; group.add(m); }

  // --- each frame ------------------------------------------------------------------------------------------------------
  const tick: Forest['tick'] = (t, camera, reach, wet, px) => {
    AIR.t.value = t;
    motes.uniforms.px.value = px; sprayDrops.uniforms.px.value = px;
    herd.see(camera, reach, wet);
    const e = camera.position;
    for (const q of swaps.values()) {
      // over a few metres the two forms melt into each other
      const k = q.fine && q.far ? Math.min(1, Math.max(0, (9 * reach + 3 - (Math.hypot(q.c.x - e.x, q.c.z - e.z) - q.r)) / 5)) : q.fine ? 1 : 0;
      if (q.fine) { q.fine.visible = k > 0; q.fine.userData.part = k; }
      if (q.far) { q.far.visible = k < 1; q.far.userData.part = k > 0 ? k - 1 : 1; }
    }
  };
  dome.onBeforeRender = (_g, _s, cam) => { dome.position.setFromMatrixPosition(cam.matrixWorld); dome.updateMatrixWorld(); };
  return {
    group, field, tick, timber: maps.timber, reflect: water.reflect, meteor: (k, from, to) => { const u = skyM.uniforms; u.shoot.value = k; if (k >= 0) { (u.shootA.value as THREE.Vector3).set(...from); (u.shootB.value as THREE.Vector3).set(...to); } },
    sky: (k) => { skyM.uniforms.over.value = k; AIR.dusk.value = 1 - k; dome.visible = true; },
    sample: () => { const s = herd.sample(); dome.visible = true; skyM.uniforms.over.value = 1; return [...s, ...group.children.filter((c) => c !== herd.group)]; },
    dispose: () => { herd.dispose(); for (const j of junk) j.dispose(); },
  };
}

// --- pieces ----------------------------------------------------------------------------------------------------------------

/** A strip built canoe: long, lean, ends swept up. Lies along x, waterline at y = 0. */
export function canoeShape(L: number, seats: number, low: boolean): Shape {
  const s = new Shape();
  const B = 0.5; const D = 0.36;
  const n = low ? 22 : 44; const m = low ? 10 : 18;
  const hull = (grow: number, inner: boolean) => (u: number, v: number, o: THREE.Vector3) => {
    const t = (u - 0.5) * 2; const a = (v - 0.5) * Math.PI;
    const full = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.6)), 0.75);
    const w = (B - grow) * full + 0.004; const rise = 0.30 * Math.pow(Math.abs(t), 4);
    const rim = D * 0.72 + rise; const keel = -D * 0.42 + rise * 0.75 + grow;
    const y = keel + (rim - keel) * (1 - Math.pow(Math.max(0, Math.cos(a)), 0.62));
    o.set((t * (L / 2)) * (1 + 0.02 * (1 - Math.cos(a))), y, Math.sin(a) * w * (0.86 + 0.14 * Math.cos(a)));
    if (inner) o.y = Math.max(o.y, 0.035);
  };
  const strip = (v: number) => col('#ffd9ae', 0.95 + 0.25 * Math.sin(Math.floor(v * 22) * 2.4));
  s.sheet(n, m, hull(0, false), (_u, v) => strip(v), () => 0, undefined, (u, v) => [u * L * 0.5, v * 0.9], true);
  s.sheet(n, m, hull(0.022, true), (_u, v) => strip(v + 0.3), () => 0, undefined, (u, v) => [u * L * 0.5, v * 0.9], false);
  const p = v3(0, 0, 0);
  for (const v of [0.0001, 0.9999]) s.tube(Array.from({ length: 15 }, (_, i) => { hull(0.01, false)(i / 14, v, p); return p.clone().add(v3(0, 0.008, 0)); }), () => 0.021, 7, low ? 20 : 40, () => col('#c98a5a', 0.8));
  // the keelson: a strip along the inside of the bottom and up into both ends, where the two sides meet
  s.tube(Array.from({ length: 25 }, (_, i) => { hull(0.022, true)(0.004 + (i / 24) * 0.992, 0.5, p); p.y += 0.006; return p.clone(); }), () => 0.030, 6, low ? 24 : 48, () => col('#c98a5a', 0.78));
  // a small deck at each end, hollowed along its inner edge
  const q0 = v3(0, 0, 0);
  for (const end of [0, 1]) s.sheet(low ? 6 : 10, low ? 5 : 8, (u, v, o) => {
    const far = 0.17 - 0.05 * Math.sin(v * Math.PI); const at = u * far; const k = end ? 1 - at : at;
    hull(0.01, false)(k, 0.0001, o); hull(0.01, false)(k, 0.9999, q0); o.lerp(q0, v); o.y += -0.012 + 0.018 * Math.sin(v * Math.PI);
  }, (u) => col('#ffd0a0', 0.72 + 0.12 * u), () => 0, undefined, (u, v) => [u * 0.5, v * 0.25], end === 1);
  for (let i = 0; i < 9; i++) { const u = 0.14 + i * 0.09; s.tube(Array.from({ length: 9 }, (_, k) => { hull(0.03, true)(u, 0.02 + k * 0.12, p); return p.clone(); }), () => 0.011, 5, 12, () => col('#ffd0a0', 0.8)); }
  for (let i = 0; i < seats; i++) {
    const x = ((i + 0.5) / seats - 0.5) * L * 0.66; const w = B * 0.84;
    s.sheet(3, 8, (u, v, o) => { const a = v * 6.283; o.set(x + Math.cos(a) * 0.15, 0.20 + Math.sin(a) * 0.022, (u - 0.5) * 2 * w); }, () => col('#d8a070', 0.9), () => 0);
    s.sheet(low ? 8 : 18, 10, (u, v, o) => { const a = v * 6.283; const e = 1 - Math.pow(Math.abs(u - 0.5) * 2, 6) * 0.35; o.set(x + Math.cos(a) * 0.17 * e, 0.255 + Math.sin(a) * 0.042 * e, (u - 0.5) * 1.5 * w); }, (u) => col('#5fb0a8', 0.62 + 0.12 * Math.abs(Math.sin(u * 28))), () => 0, undefined, () => [0.31, 0.31]);
  }
  return s;
}

const sprayGeo = new THREE.PlaneGeometry(2, 1.3);
/** Fine spray at the foot of a fall: soft, but only right there. */
const sprayM = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, toneMapped: false, uniforms: { ...AIR },
  vertexShader: 'varying vec2 u; varying vec3 w; void main(){ u = uv; vec4 c = modelMatrix * vec4(0.,0.,0.,1.); w = c.xyz; float s = length(modelMatrix[0].xyz); vec4 v = viewMatrix * c; v.xy += position.xy * s; gl_Position = projectionMatrix * v; }',
  fragmentShader: `${NOISE}\n${AIR_GLSL}\nvarying vec2 u; varying vec3 w; void main(){ arrive(); vec2 q = (u - .5) * 2.; float n = fbm(u * vec2(3., 2.4) + vec2(w.x, -t * .22)) ; float a = smoothstep(1., .1, length(q)) * smoothstep(.3, .85, n) * .34; vec3 c = throughAir(vec3(.12, .30, .46), w, cameraPosition); gl_FragColor = vec4(c, a); }`,
});

function fallMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, uniforms: { ...AIR },
    vertexShader: 'attribute vec3 info; varying vec2 u; varying vec3 i; varying vec3 vP; void main(){ u = uv; i = info; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${AIR_GLSL}
      varying vec2 u; varying vec3 i; varying vec3 vP;
      void main() {
        arrive();
        float down = (1.0 - u.y) * i.y; float k = down / i.y;
        // falling water speeds up, so everything in it stretches as it drops
        float fall = sqrt(down * 2.0 + 0.35);
        float x = (u.x - 0.5) * i.z;
        float run = fall * 2.3 - t * 2.15;
        // the sheet folds, parts and comes together again on its way down
        float sway = (vn(vec2(x * 0.8 + i.x, run * 0.42)) - 0.5) * 0.34 + (vn(vec2(x * 2.4 - i.x, run * 0.95)) - 0.5) * 0.15;
        float q = x + sway * (0.35 + k);
        float veil = fbm(vec2(q * 2.0 + i.x * 3.1, run * 0.34));
        // clumps of white water, each with a round head and a torn tail
        vec2 g = vec2(q * 4.6 + i.x, run * 1.45); g.y += vn(vec2(floor(g.x) * 7.3, i.x)) * 9.0;
        vec2 c0 = floor(g); vec2 f0 = fract(g) - 0.5; float rnd = h21(c0 + i.x);
        f0.x += (rnd - 0.5) * 0.5;
        float head = smoothstep(0.52, 0.0, length(vec2(f0.x * 1.25, (f0.y - 0.16) * (f0.y > 0.16 ? 2.6 : 0.95)))) * step(0.34, rnd);
        float silk = vn(vec2(q * 9.0 + i.x * 5.0, run * 0.75)) * 0.55 + vn(vec2(q * 23.0, run * 1.7 + i.x)) * 0.30 + vn(vec2(q * 47.0, run * 3.6)) * 0.15;
        float drops = vn(vec2(q * 26.0 + i.x, run * 3.4)) * vn(vec2(q * 14.0 - i.x, run * 2.1));
        // where it strikes a ledge it bursts white and falls on, thinner
        float l1 = 0.30 + 0.10 * vn(vec2(x * 1.7 + i.x, 2.0)); float l2 = 0.63 + 0.12 * vn(vec2(x * 1.3 - i.x, 7.0));
        float hit = exp(-pow((k - l1) * i.y / 0.34, 2.0)) + exp(-pow((k - l2) * i.y / 0.42, 2.0));
        hit *= 0.35 + 0.9 * fbm(vec2(x * 5.0, down * 2.2 - t * 2.6));
        float s = veil * 0.52 + silk * 0.48;
        float body = smoothstep(0.30, 0.62, s + hit * 0.16);
        float white = smoothstep(0.48, 0.82, silk * 0.62 + veil * 0.34) * 0.55 + head * (0.30 + 0.45 * silk) + hit * 0.62 + smoothstep(0.30, 0.60, drops) * 0.30;
        // the last of it goes to foam and air
        float foam = smoothstep(0.80, 1.0, k) * (0.35 + 0.8 * fbm(vec2(x * 3.6, down * 1.6 - t * 1.7)));
        white += foam * 0.75;
        float e = min(u.x, 1.0 - u.x) * i.z;
        float side = smoothstep(0.0, 0.08 + 0.34 * veil, e - 0.10 * silk * i.z * 0.3 - 0.05 * k);
        float lit = 0.30 + 0.70 * smoothstep(0.05, 1.0, k);
        vec3 c = mix(vec3(0.010, 0.042, 0.090), vec3(0.040, 0.165, 0.300), body) * lit;
        // thin water lets the dark rock through; thick water is lit from the pool below and by the moon above
        c += vec3(0.46, 0.68, 0.84) * white * lit * (0.62 + 0.38 * silk);
        c = throughAir(c, vP, cameraPosition);
        float torn = mix(1.0, smoothstep(0.26, 0.58, s + head * 0.3 + hit * 0.2), 0.35 + 0.6 * smoothstep(0.2, 1.0, k));
        // the thin falls fray into mist before they land
        float gone = i.z < 1.7 ? smoothstep(1.0, 0.72, k + 0.12 * veil) : smoothstep(1.0, 0.95, k);
        gl_FragColor = vec4(c, gone * side * clamp(0.10 + body * 0.58 + white * 0.55, 0.0, 0.97) * torn);
      }`,
  });
}

function forestSky(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, transparent: true, toneMapped: false, uniforms: { ...AIR, over: { value: 1 }, sun: { value: new THREE.Vector3(...moonSun(new Date())) }, shoot: { value: -1 }, shootA: { value: new THREE.Vector3(1, 0, 0) }, shootB: { value: new THREE.Vector3(0, 1, 0) } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${AIR_GLSL}
      varying vec3 d; uniform float over; uniform vec3 sun; uniform float shoot; uniform vec3 shootA; uniform vec3 shootB;
      ${METEOR_GLSL}
      void main() {
        vec3 r = normalize(d); float y = max(r.y, 0.0);
        float side = 0.5 + 0.5 * sin(atan(r.x, r.z) * 2.0 + 0.6);
        vec3 low = mix(airFar, airWarm, side * 0.62) * 0.95;
        vec3 c = mix(low, vec3(0.010, 0.024, 0.085), smoothstep(0.0, 0.62, y));
        // ribbons of nebula, faint and finely grained
        float a = fbm(r.xz * 2.1 / (y + 0.55) + 3.0), b = fbm(r.zx * 4.3 / (y + 0.5) + a * 1.6);
        c += (vec3(0.05, 0.022, 0.12) * smoothstep(0.45, 0.85, a) + vec3(0.008, 0.055, 0.085) * smoothstep(0.5, 0.9, b)) * smoothstep(0.05, 0.4, y);
        float m = dot(r, moonDir); float R = 0.99905;
        if (m > R - 0.0004) {
          vec3 x = normalize(cross(moonDir, vec3(0.0, 1.0, 0.0))), u = cross(x, moonDir);
          vec2 q = vec2(dot(r, x), dot(r, u)) / sqrt(1.0 - R * R);
          float seas = 0.62 + 0.55 * smoothstep(0.35, 0.65, fbm(q * 1.7 + 4.0)) + 0.16 * (fbm(q * 7.0) - 0.5);
          // lit the way the moon is lit tonight, with a trace of earthshine on the rest
          vec3 n3 = vec3(q, sqrt(max(1.0 - dot(q, q), 0.0)));
          float day = smoothstep(-0.03, 0.20, dot(n3, sun));
          c = mix(c, vec3(0.66, 0.74, 0.88) * seas * (0.035 + 0.965 * day), smoothstep(R - 0.0003, R + 0.0001, m));
        }
        // the same kind of stars as over the terrace: many faint, few bright, none alike
        for (int j = 0; j < 3; j++) {
          float n = 46.0 + float(j) * 38.0; vec2 g = r.xz / (1.0 + y) * n; vec2 id = floor(g);
          float w = h21(id + float(j) * 17.0); if (w < 0.70) continue;
          vec2 o = vec2(h21(id + 3.1), h21(id + 8.7)) * 0.7 + 0.15; float d2 = length(fract(g) - o);
          float mag = pow(h21(id + 21.0), 7.0); float twk = 0.82 + 0.18 * sin(t * (0.7 + w * 1.6) + w * 60.0);
          float px = fwidth(g.x) + fwidth(g.y);
          c += mix(vec3(0.62, 0.76, 1.0), vec3(1.0, 0.86, 0.68), h21(id + 5.0) * 0.7) * smoothstep(px * (0.55 + 0.75 * mag), 0.0, d2) * (0.10 + 1.3 * mag) * twk * smoothstep(0.10, 0.45, y);
        }
        c += meteor(r) * smoothstep(0.08, 0.2, y);
        float ang = atan(r.x, r.z);
        c += vec3(0.10, 0.15, 0.27) * exp(-acos(clamp(m, -1.0, 1.0)) * 7.0);
        // the forest going on for ever: tier behind tier of trunks and crowns, each a little deeper into the blue
        vec3 mistC = mix(mix(airFar, airWarm, side * 0.62), vec3(0.062, 0.032, 0.076), dusk);
        float wood = smoothstep(0.19, 0.10, r.y); c = mix(c, mistC * 0.8, wood * dusk); // no evening light between the trunks
        for (int i = 0; i < 4; i++) {
          float f = float(i); float n = 26.0 + f * -5.0;
          float q = ang / 6.2831853 * n * 3.0 + f * 11.3;
          float cell = floor(q); float w = h21(vec2(cell, f + 2.0));
          float px = fract(q) - (0.3 + 0.4 * w) + (r.y - 0.1) * (w - 0.5) * 0.9;
          float wide = (0.10 + 0.10 * w) * (1.0 + 1.6 * exp(-max(r.y + 0.02, 0.0) * 34.0));
          float aa = 0.030 + 0.016 * f;
          float trunk = smoothstep(wide + aa, wide - aa, abs(px)) * step(0.22, w);
          float tops = 0.135 + 0.045 * f + 0.13 * fbm(vec2(ang * (5.0 + f) + f * 9.0, 1.0)) + 0.05 * vn(vec2(ang * 42.0, r.y * 40.0 + f)) + 0.028 * vn(vec2(ang * 120.0, r.y * 110.0));
          float open = 0.055 + 0.03 * f + 0.10 * vn(vec2(ang * 19.0 + f * 5.0, 3.0)) + 0.04 * vn(vec2(ang * 70.0, r.y * 60.0));
          float leaves = smoothstep(tops + 0.016, tops - 0.016, r.y) * smoothstep(open - 0.018, open + 0.018, r.y);
          float bush = smoothstep(0.010, -0.010, r.y - 0.018 - 0.03 * fbm(vec2(ang * 24.0 + f * 7.0, 2.0)));
          float m2 = max(max(trunk * step(r.y, tops), leaves), bush);
          vec3 tone = mistC * (0.86 - 0.12 * f) * (0.72 + 0.5 * smoothstep(0.30, 0.0, r.y)) * (0.92 + 0.16 * vn(vec2(ang * 90.0, r.y * 60.0 + f * 7.0)));
          c = mix(c, tone, m2); wood = max(wood, m2);
        }
        c += (h21(gl_FragCoord.xy * 0.713) - 0.5) * 0.003;
        // from the terrace only the far trees show, on the side where the forest is, and the evening sky stays
        gl_FragColor = vec4(max(c, vec3(0.0)), max(over, wood * dusk * here * smoothstep(0.10, 0.42, r.z)));
      }`,
  });
}

function driftMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, uniforms: { ...AIR, px: { value: 900 } },
    vertexShader: 'attribute vec4 hue; uniform float t; uniform float px; varying vec4 h; void main(){ vec3 p = position; float k = hue.a * 40.; p += vec3(sin(t * .21 + k) * .8, sin(t * .33 + k * 1.7) * .35, cos(t * .18 + k * 2.3) * .8); h = vec4(hue.rgb, smoothstep(.1, .9, .5 + .5 * sin(t * (.5 + hue.a * .5) + k * 3.))); vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = clamp(px * .030 / max(-v.z, .3), 1.8, 9.); }',
    fragmentShader: 'varying vec4 h; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(.42, .0, d) * .95 + pow(max(1. - d, 0.), 3.) * .22; gl_FragColor = vec4(h.rgb * a * h.a, 1.); }',
  });
}

/** Drops thrown up where a fall lands: up, over and back down, again and again. */
function sprayMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, uniforms: { ...AIR, px: { value: 900 } },
    vertexShader: 'attribute vec4 go; uniform float t; uniform float px; varying float a; varying vec3 vP; void main(){ float life = go.y * 2. / 6.2; float q = fract(t / life * .92 + go.w * 7.); float s = q * life; vP = position + vec3(go.x * s, go.y * s - 3.1 * s * s, go.z * s); a = smoothstep(0., .12, q) * smoothstep(1., .7, q); vec4 v = viewMatrix * vec4(vP, 1.); gl_Position = projectionMatrix * v; gl_PointSize = clamp(px * (.010 + .012 * go.w) / max(-v.z, .3), 1.2, 7.); }',
    fragmentShader: `${AIR_GLSL}\nvarying float a; varying vec3 vP; void main(){ arrive(); float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(throughAir(vec3(.42, .62, .78), vP, cameraPosition), smoothstep(1., .2, d) * a * .55); }`,
  });
}

/** Living things: fish that glow under the surface, and moths that open and close like slow blinks. */
function creatures(low: boolean, rand: () => number, ground: (x: number, z: number) => number): { meshes: THREE.Mesh[] } {
  const quad = (n: number, make: (i: number) => { a: number[]; b: number[] }) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 0, 0, -1, 1, 0, -1, -1, 0, 1, 0, 0, 1, 1, 0, 1], 3));
    g.setIndex([0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5]);
    const a: number[] = []; const b: number[] = [];
    for (let i = 0; i < n; i++) { const q = make(i); a.push(...q.a); b.push(...q.b); }
    g.setAttribute('home', new THREE.InstancedBufferAttribute(new Float32Array(a), 4));
    g.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(b), 4));
    g.instanceCount = n;
    return g;
  };
  const fishAt = (): [number, number] => { for (;;) { const lagoon = rand() < 0.3; const p = RIVER_LINE[Math.floor(rand() * RIVER_LINE.length)]; const x = lagoon ? LAGOON.x + (rand() - 0.5) * 17 : p.x + (rand() - 0.5) * p.w; const z = lagoon ? LAGOON.z + (rand() - 0.5) * 12 : p.z + (rand() - 0.5) * p.w; if (shore(x, z) < -1.7) return [x, z]; } };
  const shared = { transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide } as const;
  const fish = new THREE.Mesh(quad(low ? 40 : 70, () => { const [x, z] = fishAt(); return { a: [x, z, 0.5 + rand() * 0.9, rand() * 6.283], b: [rand(), 0.15 + rand() * 0.20, 0.16 + rand() * 0.22, rand() < 0.5 ? 1 : -1] }; }), new THREE.ShaderMaterial({
    ...shared, uniforms: { ...AIR },
    vertexShader: /* glsl */ `
      attribute vec4 home; attribute vec4 kind; uniform float t; varying vec2 q; varying float hue; varying vec3 vP; varying float ph;
      void main() {
        float a = home.w + t * kind.w * kind.z / home.z * 1.4; float r = home.z * (1.0 + 0.25 * sin(t * 0.13 + home.w * 3.0));
        vec2 c = home.xy + vec2(cos(a), sin(a) * 0.7) * r;
        vec2 d = normalize(vec2(-sin(a), cos(a) * 0.7)) * kind.w; vec2 n = vec2(-d.y, d.x);
        q = position.xz; hue = kind.x; ph = home.w * 5.0;
        // seen low across the water a flat fish would be a sliver: fill it out toward you, as its real body would
        vec3 to = normalize(cameraPosition - vec3(c.x, 0.0, c.y)); float fat = clamp(0.62 / max(to.y, 0.12), 1.0, 3.2); float far1 = min(fat, 1.2); vec2 flat2 = normalize(to.xz + 1e-4);
        vec2 p = c + d * q.x * kind.y * 1.25 + n * q.y * kind.y * 1.12; p += flat2 * (dot(n * q.y * kind.y * 1.12, flat2) * (fat - 1.0) + dot(d * q.x * kind.y * 1.25, flat2) * (far1 - 1.0));
        vP = vec3(p.x, ${(WATER_Y + 0.006).toFixed(3)}, p.y); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${AIR_GLSL}
      varying vec2 q; varying float hue; varying vec3 vP; varying float ph;
      void main() {
        arrive();
        // seen through moving water, so its outline wavers
        vec2 p = q + (vec2(vn(vP.xz * 9.0 + t * 0.7), vn(vP.zx * 9.0 - t * 0.6)) - 0.5) * 0.05;
        p.y += sin(p.x * 3.4 - t * 5.0 + ph) * 0.17 * smoothstep(0.5, -1.0, p.x);
        float body = 1.0 - smoothstep(0.0, 1.0, abs(p.y) / (0.33 * sqrt(max(0.0, 1.0 - pow(abs((p.x - 0.18) / 0.74), 2.4))) + 0.001));
        float tail = smoothstep(0.10, 0.0, abs(p.y) - (-p.x - 0.52) * 0.75) * smoothstep(-1.0, -0.85, p.x) * smoothstep(-0.50, -0.62, p.x) * 0.55;
        float fin = smoothstep(0.10, 0.0, length(vec2((p.x - 0.22 + abs(p.y) * 0.45) * 2.2, abs(p.y) - 0.34)) - 0.13) * 0.4;
        vec3 c = hue < 0.55 ? vec3(0.10, 0.62, 0.95) : hue < 0.8 ? vec3(1.0, 0.42, 0.12) : vec3(0.75, 0.30, 1.0);
        float spots = smoothstep(0.52, 0.66, vn(p * vec2(5.0, 6.0) + ph));
        float a = clamp(max(body, max(tail, fin)), 0.0, 1.0);
        vec3 lit = c * (0.30 + 0.85 * pow(body, 1.6)) * mix(1.0, 0.45, spots * body) + mix(c, vec3(0.6, 0.8, 0.9), 0.4) * pow(body, 6.0) * 0.18;
        // deep in the water: soft at the edges, brightest along the back, with a dark eye
        float eyeD = smoothstep(0.05, 0.02, length(vec2(p.x - 0.70, abs(p.y) - 0.10)));
        lit *= 1.0 - 0.8 * eyeD;
        gl_FragColor = vec4(throughAir(lit * 0.62, vP, cameraPosition), a * a * 0.62 * smoothstep(17.0, 8.0, distance(vP, cameraPosition)));
      }`,
  }));
  fish.renderOrder = 2;
  const moths = new THREE.Mesh(quad(low ? 26 : 46, () => {
    const river = rand() < 0.6; const p = river ? RIVER_LINE[Math.floor(rand() * RIVER_LINE.length)] : walkAt(24 + rand() * (WALK_LENGTH - 28)); const off = (river ? (p as { w: number }).w + rand() * 2 : 1.6 + rand() * 3) * (rand() < 0.5 ? 1 : -1);
    const x = p.x - p.dz * off; const z = p.z + p.dx * off; return { a: [x, Math.max(ground(x, z), WATER_Y) + 0.7 + rand() * 1.5, z, rand() * 6.283], b: [rand(), 0.045 + rand() * 0.055, 0.5 + rand() * 0.9, rand()] };
  }), new THREE.ShaderMaterial({
    ...shared, uniforms: { ...AIR },
    vertexShader: /* glsl */ `
      attribute vec4 home; attribute vec4 kind; uniform float t; varying vec2 q; varying float hue; varying vec3 vP;
      void main() {
        float w = home.w; float a = t * 0.32 * kind.z + w;
        vec3 c = home.xyz + vec3(sin(a) * 0.8 + sin(a * 2.7 + w) * 0.3, sin(a * 1.9 + w * 2.0) * 0.28 + abs(sin(t * 6.0 * kind.z + w)) * 0.03, cos(a * 0.9) * 0.8);
        vec2 d = normalize(vec2(cos(a) + 0.8 * cos(a * 2.7 + w), -0.9 * sin(a * 0.9)) + 1e-3);
        // wings beat in bursts, then glide
        float beat = sin(t * 15.0 * kind.z + w * 9.0); float fold = mix(0.35, 1.15 * beat, smoothstep(-0.2, 0.4, sin(t * 0.8 + w * 4.0)));
        q = position.xz; hue = kind.x;
        vec3 s = vec3(-d.y, 0.0, d.x), f = vec3(d.x, 0.25, d.y);
        vec3 p = c + s * q.x * cos(fold) * kind.y + vec3(0.0, abs(q.x) * sin(fold) * kind.y, 0.0) + f * q.y * kind.y * 0.8;
        vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${AIR_GLSL}
      varying vec2 q; varying float hue; varying vec3 vP;
      void main() {
        arrive();
        vec2 p = vec2(abs(q.x), q.y);
        float a = atan(p.y - 0.05, p.x); float r = length(p - vec2(0.0, 0.05));
        // a broad upper wing and a smaller lower one
        float edge = 0.92 * smoothstep(-0.12, 0.35, a) * (1.0 - 0.45 * smoothstep(0.75, 1.5, a)) + 0.66 * smoothstep(0.05, -0.35, a) * (1.0 - 0.5 * smoothstep(-0.9, -1.5, a)) + 0.03 * sin(a * 14.0);
        if (r > edge) discard;
        float k = r / edge;
        vec3 c = hue < 0.5 ? vec3(0.10, 0.75, 1.0) : hue < 0.8 ? vec3(0.62, 0.38, 1.0) : vec3(1.0, 0.72, 0.25);
        float vein = pow(abs(cos(a * 9.0)), 24.0) * 0.5;
        float eye = smoothstep(0.16, 0.08, length(p - vec2(0.55, 0.38)));
        vec3 lit = c * (0.12 + 0.75 * smoothstep(0.25, 0.85, k) * smoothstep(1.0, 0.9, k) + vein + eye * 1.2) + vec3(0.02);
        gl_FragColor = vec4(throughAir(lit * 0.75, vP, cameraPosition), 1.0);
      }`,
  }));
  moths.renderOrder = 4;
  return { meshes: [fish, moths] };
}
