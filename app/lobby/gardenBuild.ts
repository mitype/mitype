// Builds the terrace: every wall, slab, cushion and stone, lit by the lamps
// around it (see gardenBake.ts). The planting is in gardenPlants.ts. Called
// once when the garden loads.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Baker, C, LED, LightField, V, lamp, limb, place, type Lamp } from './gardenBake';
import { flagstoneTexture, grainTexture, gravelTexture, lanternPaperTexture, lawnTexture, pebbleTexture, sandTexture, screenTexture, wishSignTexture } from './gardenTextures';
import {
  BEDS, BED_TREES, BLOSSOMS, CORNHOLE_BOARDS, DECK, DECK_BENCHES, DECK_PLANTERS, DECK_STEPS, EVERGREENS, FENCE_LIGHTS, FIRE, GAME_AREAS, GAME_BENCHES, GATE, HEDGES,
  HORSESHOE_PITS, LANTERNS, LOUNGE_TABLE, PATHS, PATH_LIGHTS, POSTS, QUIET, SECTIONAL, SOLIDS, STRINGS, TERRACE, WALLS, WISH, WISH_STAND, hedgeEdge, pongCans,
} from './gardenLayout';
import { addPlants } from './gardenPlants';
import { paperGeometry } from './WishLanterns';
import { ROOM, seededRandom } from './lobbyMath';


const AMBER = '#ffbd74';
const CANDLE = '#ffab58';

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

/** Copper screens on the walls round the fire: centre, and which way they face. */
const SCREENS = [
  { x: 22.55, z: -8.82, r: 0 }, { x: 24.0, z: -8.82, r: 0 }, { x: 25.45, z: -8.82, r: 0 },
  { x: 26.97, z: -6.6, r: -Math.PI / 2 }, { x: 26.97, z: -5.15, r: -Math.PI / 2 }, { x: 26.97, z: -3.7, r: -Math.PI / 2 },
  // and on their other side, facing the games and the path
  { x: 21.9, z: -8.98, r: Math.PI }, { x: 25.3, z: -8.98, r: Math.PI }, { x: 27.13, z: -5.15, r: Math.PI / 2 },
];
const SCREEN_SIZE = { w: 1.15, h: 0.86, y: 1.74 };
const EAVE_ZS = [-7.6, -5.4, -3.3, 3.3, 5.4, 7.6, 10.2];
/** The curved bench round the wish circle (radians either side of straight ahead). */
const BENCH_ARC = 1.12;

function buildLamps(): Lamp[] {
  const out: Lamp[] = [];
  // strings: one lamp stands in for every few bulbs
  for (const s of STRINGS) {
    const n = Math.max(2, Math.round(stringLength(s) / 1.5));
    for (let i = 0; i < n; i++) {
      const p = onString(s, (i + 0.5) / n);
      out.push(lamp(p.x, p.y, p.z, AMBER, 0.78, 6.5));
    }
  }
  // the fire
  out.push(lamp(FIRE.x, DECK.height + FIRE.h + 0.28, FIRE.z, '#ff8f45', 2.3, 7.5));
  for (const o of ORBS) out.push(lamp(o.x, o.y, o.z, '#ffb84d', 0.5, 4.5));
  for (const s of SCREENS) {
    const nx = Math.sin(s.r);
    const nz = Math.cos(s.r);
    out.push(lamp(s.x + nx * 0.2, SCREEN_SIZE.y + 0.52, s.z + nz * 0.2, '#ffb050', 1.05, 2.4, { to: [s.x + nx * 0.12, 0, s.z + nz * 0.12], cone: 1.6 }));
  }
  for (let k = 0; k <= DECK_STEPS.count; k++) {
    for (let x = DECK_STEPS.x0 + 0.2; x < DECK_STEPS.x1; x += 0.4) out.push(lamp(x, 0.06 + 0.1 * (DECK_STEPS.count - k), DECK.z1 + DECK_STEPS.depth * k + 0.05, LED, 0.13, 1.2));
  }
  for (const p of DECK_PLANTERS) {
    const long = p.d > p.w;
    const n = Math.max(1, Math.round((long ? p.d : p.w) / 1.5));
    for (let i = 0; i < n; i++) {
      const o = (i + 0.5) / n - 0.5;
      if (long) out.push(lamp(p.x - p.w / 2 - 0.1, 0.3, p.z + o * p.d, LED, 0.42, 1.9, { to: [p.x - p.w / 2 - 0.5, 0, p.z + o * p.d], cone: 1 }));
      else out.push(lamp(p.x + o * p.w, 0.3, p.z + p.d / 2 + 0.1, LED, 0.42, 1.9, { to: [p.x + o * p.w, 0, p.z + p.d / 2 + 0.5], cone: 1 }));
    }
  }
  for (const h of HEDGES) for (const [x, z] of hedgeEdge(h, 0.45)) out.push(lamp(x, 0.07, z, LED, 0.12, 1.15));
  // uplights: evergreens, small trees, the shade tree, the blossom trees
  for (const t of EVERGREENS) out.push(lamp(t.x + t.nx * 0.62, 0.14, t.z + t.nz * 0.62, '#ffd27a', 5.2, 4.4, { to: [t.x, 1.9, t.z], cone: 5 }));
  for (const t of BED_TREES) out.push(lamp(t.x - 0.35, 0.15, t.z - 0.25, '#ffcf90', 1.7, 4.4, { to: [t.x, 2.4, t.z], cone: 4 }));
  out.push(lamp(21.35, 0.45, -7.15, '#ffcf9c', 1.8, 6.5, { to: [20.8, 3.4, -7.65], cone: 3 }));
  for (const t of BLOSSOMS) for (const [dx, dz] of [[-1.1, -0.8], [1.0, -1.0], [0.2, 1.3]]) out.push(lamp(t.x + dx * t.s, 0.16, t.z + dz * t.s, '#ffd3bd', 4.6 * t.s, 6.5, { to: [t.x + dx * 0.35, 3.2 * t.s, t.z + dz * 0.35], cone: 2.4 }));
  // lanterns, candles, path lights and fence lights
  for (const l of LANTERNS) out.push(lamp(l.x, 0.2 * l.s + 0.05, l.z, CANDLE, 0.36 * l.s, 2.4));
  out.push(lamp(LOUNGE_TABLE.x, LOUNGE_TABLE.h + 0.16, LOUNGE_TABLE.z, CANDLE, 0.3, 2.2));
  out.push(lamp(QUIET.table.x, QUIET.table.h + 0.2, QUIET.table.z, CANDLE, 0.75, 3.4));
  for (const p of PATH_LIGHTS) out.push(lamp(p.x, 0.44, p.z, '#ffc889', 0.5, 2.9));
  // soft uplights hidden among the plants along the fence
  const bed = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number) => {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 2.3);
    for (let i = 0; i < n; i++) {
      const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
      const z = z0 + ((z1 - z0) * (i + 0.5)) / n;
      out.push(lamp(x + nx * 0.75, 0.3, z + nz * 0.75, '#ffd9a0', 1.25, 2.6, { to: [x, 0.75, z], cone: 1.1 }));
    }
  };
  bed(41.35, -20.6, 41.35, 11, -1, 0);
  bed(13.5, -21.35, 41, -21.35, 0, 1);
  bed(12.85, -20.4, 12.85, -9.6, 1, 0);
  bed(21, 11.4, 28.4, 11.4, 0, -1);
  bed(31.8, 11.4, 41, 11.4, 0, -1);
  for (const f of FENCE_LIGHTS) {
    out.push(lamp(f.x + f.nx * 0.16, 1.72, f.z + f.nz * 0.16, '#ffbd74', 0.95, 4.6));
  }
  // the wish circle: light under the bench, round the edge, and on the lantern stand
  for (let i = 0; i < 9; i++) {
    const a = -BENCH_ARC + (i / 8) * BENCH_ARC * 2;
    out.push(lamp(WISH.x + Math.cos(a) * (WISH.bench - 0.34), 0.12, WISH.z + Math.sin(a) * (WISH.bench - 0.34), LED, 0.24, 1.9));
  }
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    out.push(lamp(WISH.x + Math.cos(a) * (WISH.r + 0.02), 0.07, WISH.z + Math.sin(a) * (WISH.r + 0.02), LED, 0.17, 1.6));
  }
  out.push(lamp(WISH.x, 2.6, WISH.z, '#c8b8ff', 0.5, 6));
  const st = WISH_STAND;
  const fx = Math.sin(st.r);
  const fz = Math.cos(st.r);
  out.push(lamp(st.x + fx * 0.42, 1.72, st.z + fz * 0.42, '#ffc27c', 0.62, 3.2));
  // the quiet corner sits in the glow of its blossom tree and two lanterns
  out.push(lamp(QUIET.table.x, 2.5, QUIET.table.z, AMBER, 0.75, 5));
  // downlights under the club's eave, and the glow from inside through the door
  for (const z of EAVE_ZS) out.push(lamp(12.75, 4.05, z, '#ffcb92', 3.6, 6, { to: [12.75, 0, z], cone: 7 }));
  out.push(lamp(12.62, 2.3, -7.3, '#ffc27c', 0.9, 4));
  out.push(lamp(12.3, 2.2, 0, '#ff9fae', 0.8, 4.5));
  out.push(lamp(12.9, 2.6, 0, '#ffc890', 2.2, 4.5, { to: [13.4, 0, 0], cone: 2 }));
  // something is glowing beyond the gate
  out.push(lamp(GATE.x, 0.9, GATE.z + 0.9, '#2fe0d0', 2.0, 4.6));
  out.push(lamp(GATE.x - 1.4, 0.5, GATE.z + 1.6, '#8a5cff', 1.6, 4.2));
  return out;
}

/** Soft contact shadows on the ground under furniture. */
const FOOTPRINTS = SOLIDS.filter((s) => s.h < 3.1 && !BEDS.some((b) => b.x === s.x && b.z === s.z));
function groundShade(x: number, y: number, z: number): number {
  let s = 1;
  for (const f of FOOTPRINTS) {
    const ox = Math.abs(x - f.x);
    const oz = Math.abs(z - f.z);
    if (ox > 3.8 || oz > 4.6) continue;
    const r = f.r ?? 0;
    const d = f.r !== undefined ? Math.max(0, Math.hypot(ox, oz) - r * 0.85) : Math.hypot(Math.max(0, ox - (f.w ?? 0) / 2 + 0.06), Math.max(0, oz - (f.d ?? 0) / 2 + 0.06));
    if (d < 0.7) s *= 1 - 0.62 * Math.exp(-(d * d) / 0.045);
  }
  return Math.max(s, y > 0.2 ? 0.45 : 0.3);
}

export interface Terrace { group: THREE.Group; sway: { value: number }; bulbs: THREE.ShaderMaterial; /** The two leaves of the gate, hung from their posts. */ leaves: THREE.Mesh[]; /** What stands beyond the gate until the forest is there. */ ahead: THREE.Mesh; dispose: () => void }

/** A curved block: between two radii and two angles (x = cos, z = sin), from y0 to y1. */
function arcBlock(r0: number, r1: number, a0: number, a1: number, y0: number, y1: number, n: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const quad = (p: number[][], m: number[]) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]); nor.push(...m); } };
  const at = (r: number, a: number, y: number) => [Math.cos(a) * r, y, Math.sin(a) * r];
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const b = a0 + ((a1 - a0) * (i + 1)) / n;
    const m = (a + b) / 2;
    quad([at(r0, a, y1), at(r0, b, y1), at(r1, b, y1), at(r1, a, y1)], [0, 1, 0]);
    if (y1 - y0 < 0.012) continue;
    quad([at(r0, a, y0), at(r0, b, y0), at(r0, b, y1), at(r0, a, y1)], [-Math.cos(m), 0, -Math.sin(m)]);
    quad([at(r1, b, y0), at(r1, a, y0), at(r1, a, y1), at(r1, b, y1)], [Math.cos(m), 0, Math.sin(m)]);
  }
  if (y1 - y0 >= 0.012) {
    quad([at(r1, a0, y0), at(r0, a0, y0), at(r0, a0, y1), at(r1, a0, y1)], [Math.sin(a0), 0, -Math.cos(a0)]);
    quad([at(r0, a1, y0), at(r1, a1, y0), at(r1, a1, y1), at(r0, a1, y1)], [-Math.sin(a1), 0, Math.cos(a1)]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Builds the terrace a little at a time, so nothing on screen has to stop and wait for it. */
export function* growTerrace(low: boolean): Generator<void, Terrace> {
  const field = new LightField(buildLamps());
  const group = new THREE.Group();
  const trash: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(x: T): T => { trash.push(x); return x; };
  const rand = seededRandom(2027);
  const jitter = (c: THREE.Color, k: number) => c.clone().multiplyScalar(1 - k / 2 + rand() * k);

  const plain = keep(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const both = keep(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const mapped = (map: THREE.Texture, side: THREE.Side = THREE.FrontSide) => keep(new THREE.MeshBasicMaterial({ vertexColors: true, map: keep(map), side }));
  const addMesh = (b: Baker, m: THREE.Material, noBake = true) => {
    const mesh = new THREE.Mesh(keep(b.build()), m);
    mesh.matrixAutoUpdate = false;
    mesh.userData.noBake = noBake;
    group.add(mesh);
    return mesh;
  };

  yield;
  // --- ground ---------------------------------------------------------------
  const cell = low ? 0.34 : 0.2;
  const stone = new Baker(field);
  const stoneCol = C('#dccbb2');
  const S = { tile: 3, shade: groundShade, cell };
  const paved: Array<readonly [number, number, number, number]> = [
    PATHS.main, PATHS.games, PATHS.quiet, QUIET.floor, PATHS.gate,
    [12, 18.45, 1.45, 8.8], [12, 15.2, -3.2, -1.45],
  ];
  for (const r of paved) { stone.ground(r[0], r[1], r[2], r[3], 0, stoneCol, S); yield; }
  yield;
  addMesh(stone, closeUp(mapped(flagstoneTexture(low))));

  const lawn = new Baker(field);
  // (in strips whose edges fall on the same grid)
  const LAWN = 6; const wide = (TERRACE.x1 - TERRACE.x0 + 0.1) / LAWN;
  for (let i = 0; i < LAWN; i++) { lawn.ground(TERRACE.x0 - 0.1 + i * wide, TERRACE.x0 - 0.1 + (i + 1) * wide, TERRACE.z0, TERRACE.z1, -0.014, C('#a6c46e', 2.5), { tile: 2.4, cell: low ? 0.5 : 0.3, shade: groundShade }); yield; }
  yield;
  addMesh(lawn, mapped(lawnTexture()));

  yield;
  // beds: river pebbles and dark mulch
  const pebbles = new Baker(field);
  for (const b of BEDS) { yield; pebbles.ground(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, 0.006, C('#a8957e'), { tile: 1.2, cell: low ? 0.5 : 0.3 }); }
  yield;
  addMesh(pebbles, mapped(pebbleTexture()));

  yield;
  // fine gravel for cornhole, and two sand pits for horseshoes
  const sand = new Baker(field);
  const court = GAME_AREAS.cornhole;
  const gravel = new Baker(field);
  gravel.ground(court.x0, court.x1, court.z0, court.z1, 0.004, C('#dccbb0', 1.75), { tile: 1, cell, shade: groundShade });
  yield;
  addMesh(gravel, mapped(gravelTexture()));
  const PIT = 0.95;
  for (const p of HORSESHOE_PITS) sand.ground(p.x - PIT, p.x + PIT, p.z - PIT, p.z + PIT, 0.01, C('#e2c9a0'), { tile: 1.5, cell: 0.2, shade: groundShade });
  yield;
  addMesh(sand, mapped(sandTexture()));

  yield;
  // --- hard surfaces ----------------------------------------------------------
  const hard = new Baker(field);
  const cutStone = new Baker(field);
  const beyond = C('#1c2a1c');
  yield;
  // dark ground beyond the gate, until the forest is there (see Forest.tsx)
  const front = new Baker(field);
  front.ground(12.2, 110, TERRACE.z1, 100, -0.03, beyond, { cell: 4 });
  hard.ground(-40, 110, -100, TERRACE.z0, -0.03, beyond, { cell: 4 });
  hard.ground(TERRACE.x1, 110, TERRACE.z0, TERRACE.z1, -0.03, beyond, { cell: 3 });
  hard.ground(-40, 12.05, TERRACE.z0, -9, -0.03, beyond, { cell: 3 });

  const concrete = C('#cfc3b4', 0.78);
  const block = C('#8a8078');
  const teak = C('#a8733f');
  yield;
  // cut stone edging where paving meets grass
  const edging = C('#b9aa96');
  const edge = (x0: number, x1: number, z0: number, z1: number) => cutStone.box((x0 + x1) / 2, 0.004, (z0 + z1) / 2, x1 - x0, 0.034, z1 - z0, edging, { seg: 0.5, tile: 1.6 });
  const E = 0.11;
  edge(15.2, 22.0, -1.45 - E, -1.45); edge(24.8, 28.9, -1.45 - E, -1.45); edge(31.1, 32.35, -1.45 - E, -1.45);
  edge(18.45, 28.9, 1.45, 1.45 + E); edge(31.4, 32.35, 1.45, 1.45 + E);
  edge(28.9 - E, 28.9, 1.45, 11); edge(31.4, 31.4 + E, 1.45, 7.3); edge(31.4, 31.4 + E, 9, 11);
  edge(28.9 - E, 28.9, -20.7, -1.45); edge(31.1, 31.1 + E, -20.7, -1.45);
  edge(12, 15.2, -3.2 - E, -3.2); edge(15.2, 15.2 + E, -3.2, -1.45);
  edge(31.4, 33.8, 7.3 - E, 7.3); edge(31.4, 33.8, 9, 9 + E);
  edge(33.8 - E, 33.8, 5.7, 7.3); edge(33.8 - E, 33.8, 9, 10.75); edge(33.8, 39.6, 5.7 - E, 5.7); edge(39.6, 39.6 + E, 5.7, 10.75);
  for (const [x0, x1, z0, z1] of [[court.x0, court.x1, court.z0, court.z1]]) {
    edge(x0 - E, x1 + E, z0 - E, z0); edge(x0 - E, x1 + E, z1, z1 + E); edge(x0 - E, x0, z0, z1); edge(x1, x1 + E, z0, z1);
  }
  yield;
  // deck: big pale slabs with fine joints, floating on a dark recess with light under the lip
  const dw = (DECK.x1 - DECK.x0) / 4;
  const dd = (DECK.z1 - DECK.z0) / 4;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    // honed stone slabs, each cut from a different part of the block, with a fine shadow joint
    cutStone.box(DECK.x0 + dw * (i + 0.5), DECK.height - 0.045, DECK.z0 + dd * (j + 0.5), dw - 0.012, 0.09, dd - 0.012, jitter(C('#d2c6b6', 1.0), 0.16), { seg: low ? 0.35 : 0.22, shade: groundShade, tile: 1.35 + ((i * 3 + j) % 4) * 0.13 });
  }
  hard.box((DECK.x0 + DECK.x1) / 2, 0.1, (DECK.z0 + DECK.z1) / 2 - 0.12, DECK.x1 - DECK.x0 - 0.2, 0.2, DECK.z1 - DECK.z0 - 0.2, C('#2a2623'));
  const led = C(LED, 2.1);
  const stepW = DECK_STEPS.x1 - DECK_STEPS.x0;
  const stepX = (DECK_STEPS.x0 + DECK_STEPS.x1) / 2;
  const strip = (x: number, y: number, z: number, w: number, d: number) => hard.box(x, y, z, w, 0.018, d, C('#000000'), { glow: led });
  hard.box((DECK.x0 + DECK.x1) / 2, (DECK.height - 0.09) / 2, DECK.z1 - 0.13, DECK.x1 - DECK.x0 - 0.1, DECK.height - 0.09, 0.1, C('#6b6056'), { seg: 0.2 });
  strip(stepX, DECK.height - 0.1, DECK.z1 - 0.05, stepW, 0.02);
  for (let k = 0; k < DECK_STEPS.count; k++) {
    const top = DECK.height - 0.1 * (k + 1);
    const z = DECK.z1 + DECK_STEPS.depth * (k + 0.5);
    const w = stepW + (k === 1 ? 0.35 : 0);
    cutStone.box(stepX, top - 0.035, z, w, 0.07, DECK_STEPS.depth + 0.04, jitter(C('#d2c6b6', 1.0), 0.1), { seg: 0.15, tile: 1.5 });
    // a solid stone base set back under each step, with light washing down it
    hard.box(stepX, (top - 0.07) / 2, z - 0.02, w - 0.09, Math.max(0.02, top - 0.07), DECK_STEPS.depth - 0.05, C('#6b6056'), { seg: 0.12 });
    strip(stepX, top - 0.079, z + DECK_STEPS.depth / 2 - 0.02, w - 0.1, 0.02);
    for (const s of [-1, 1]) strip(stepX + s * (w / 2 - 0.022), top - 0.079, z - 0.01, 0.02, DECK_STEPS.depth - 0.06);
  }
  yield;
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


  yield;
  // --- the fence -------------------------------------------------------------
  const board = C('#8f6246');
  const fenceRun = (x0: number, z0: number, x1: number, z1: number, face: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.round(len / (low ? 0.2 : 0.17));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const g = new THREE.PlaneGeometry(len / n - 0.012, TERRACE.fence, 1, low ? 4 : 7);
      hard.add(g, place(x0 + (x1 - x0) * t, TERRACE.fence / 2, z0 + (z1 - z0) * t, 0, face), jitter(board, 0.35));
    }
    const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    hard.add(new THREE.PlaneGeometry(len, TERRACE.fence), place((x0 + x1) / 2 - Math.sin(face) * 0.06, TERRACE.fence / 2, (z0 + z1) / 2 - Math.cos(face) * 0.06, 0, face), C('#1a120e'));
    hard.box((x0 + x1) / 2, TERRACE.fence + 0.03, (z0 + z1) / 2, along ? len : 0.14, 0.06, along ? 0.14 : len, jitter(board, 0.1), { seg: 0.7 });
    // posts, every few metres and at both ends (so corners close)
    const m = Math.max(1, Math.round(len / 3.4));
    for (let i = 0; i <= m; i++) {
      const px = x0 + ((x1 - x0) * i) / m;
      const pz = z0 + ((z1 - z0) * i) / m;
      hard.box(px, TERRACE.fence / 2 + 0.05, pz, 0.15, TERRACE.fence + 0.1, 0.15, jitter(board, 0.15).multiplyScalar(0.8), { seg: 0.4 });
      hard.box(px, TERRACE.fence + 0.12, pz, 0.2, 0.05, 0.2, jitter(board, 0.1).multiplyScalar(0.8));
    }
  };
  const { x1: FX, z0: FZ0, z1: FZ1 } = TERRACE;
  fenceRun(12.2, FZ0, FX, FZ0, 0);
  fenceRun(FX, FZ0, FX, FZ1, -Math.PI / 2);
  fenceRun(12.2, FZ1, GATE.x - GATE.w / 2 - 0.2, FZ1, Math.PI);
  fenceRun(GATE.x + GATE.w / 2 + 0.2, FZ1, FX, FZ1, Math.PI);
  fenceRun(12.2, FZ0, 12.2, -9.2, Math.PI / 2);
  yield;
  // small lights on the fence: a brass plate with a frosted glass
  for (const f of FENCE_LIGHTS) {
    const yaw = Math.atan2(f.nx, f.nz);
    const at = (y: number, z: number) => place(f.x, 0, f.z, 0, yaw).multiply(place(0, y, z));
    hard.add(new THREE.BoxGeometry(0.12, 0.34, 0.03), at(1.72, 0.05), C('#6a4c32'));
    hard.add(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 12), at(1.72, 0.12), C('#ffe2b8'), { glow: C('#ffb562', 1.5) });
    for (const y of [1.6, 1.84]) hard.add(new THREE.CylinderGeometry(0.056, 0.056, 0.025, 12), at(y, 0.12), C('#6a4c32'));
  }

  yield;
  // free standing slatted walls, the same from both sides
  for (const w of WALLS) {
    const long = w.w > w.d;
    const len = long ? w.w : w.d;
    const rows = 13;
    for (let i = 0; i < rows; i++) {
      const y = 0.12 + (i + 0.5) * ((w.h - 0.14) / rows);
      hard.box(w.x, y, w.z, long ? len : 0.07, (w.h - 0.14) / rows - 0.014, long ? 0.07 : len, jitter(board, 0.3), { seg: low ? 0.6 : 0.35 });
    }
    hard.box(w.x, w.h / 2, w.z, long ? len - 0.05 : 0.03, w.h - 0.1, long ? 0.03 : len - 0.05, C('#1a120e'));
    hard.box(w.x, w.h + 0.03, w.z, long ? len + 0.1 : 0.16, 0.06, long ? 0.16 : len + 0.1, jitter(board, 0.1), { seg: 0.5 });
    const m = Math.max(1, Math.round(len / 2.4));
    for (let i = 0; i <= m; i++) {
      const o = (i / m - 0.5) * len;
      hard.box(w.x + (long ? o : 0), w.h / 2, w.z + (long ? 0 : o), 0.11, w.h, 0.11, jitter(board, 0.1).multiplyScalar(0.75), { seg: 0.4 });
    }
  }

  yield;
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

  yield;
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

  yield;
  // the sectional: teak base, deep cream cushions, rust and sand pillows
  const cream = C('#dcc6a4', 0.92);
  const soft = (m: THREE.Matrix4, w: number, h: number, d: number, r: number, c: THREE.Color) =>
    hard.add(new RoundedBoxGeometry(w, h, d, low ? 2 : 4, r), m, c, { wrap: 0.3 });
  const sofa = (b: { x: number; z: number; length: number; r: number }, seats: number, arms: readonly number[], D: number = SECTIONAL.depth) => {
    const base = place(b.x, 0, b.z, 0, b.r);
    const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => base.clone().multiply(place(x, y, z, rx, ry, rz));
    const L = b.length;
    for (let i = 0; i < 3; i++) hard.add(new THREE.BoxGeometry(L, 0.055, D, 10, 1, 3), at(0, 0.07 + i * 0.07, 0), jitter(teak, 0.2));
    for (let i = 0; i < 4; i++) hard.add(new THREE.BoxGeometry(L, 0.075, 0.035, 10, 1, 1), at(0, 0.33 + i * 0.1, -D / 2 + 0.02), jitter(teak, 0.2));
    const w = L / seats;
    for (let i = 0; i < seats; i++) {
      const x = -L / 2 + w * (i + 0.5);
      soft(at(x, 0.36, 0.06), w - 0.015, 0.2, D - 0.13, 0.065, jitter(cream, 0.05));
      soft(at(x, 0.63, -D / 2 + 0.2, -0.16), w - 0.03, 0.44, 0.2, 0.085, jitter(cream, 0.05));
    }
    for (const arm of arms) for (let i = 0; i < 3; i++) hard.add(new THREE.BoxGeometry(0.04, 0.075, D, 1, 1, 4), at(arm * (L / 2 + 0.02), 0.3 + i * 0.1, 0), jitter(teak, 0.2));
    return at;
  };
  const longAt = sofa(SECTIONAL.long, 4, [-1]);
  const shortAt = sofa(SECTIONAL.short, 3, [1]);
  const pillow = (m: THREE.Matrix4, c: string, s = 0.42) => soft(m, s, s, 0.15, 0.07, C(c));
  pillow(longAt(-1.72, 0.66, 0.0, -0.3, 0.45, 0.1), '#c46f42');
  pillow(longAt(-1.38, 0.64, 0.02, -0.32, 0.1, -0.06), '#e2b98a', 0.38);
  pillow(longAt(1.5, 0.66, -0.02, -0.3, -0.3, 0.08), '#cf8250');
  pillow(longAt(0.32, 0.64, 0.0, -0.3, 0.12, 0.15), '#a9563a', 0.38);
  pillow(shortAt(-0.75, 0.66, 0.0, -0.3, 0.3, 0.1), '#e2b98a');
  pillow(shortAt(1.02, 0.66, 0.0, -0.3, -0.35, -0.05), '#c46f42');
  yield;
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

  yield;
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

  yield;
  // --- the quiet corner -----------------------------------------------------------
  for (const [i, c] of QUIET.chairs.entries()) {
    const at = sofa({ x: c.x, z: c.z, length: 0.78, r: c.r }, 1, [-1, 1], 0.8);
    pillow(at(0.02, 0.64, -0.02, -0.3, 0.1, 0.05), i ? '#b9c4a0' : '#e2b98a', 0.36);
  }
  const love = sofa({ ...QUIET.sofa }, 2, [-1, 1], 0.85);
  pillow(love(-0.62, 0.66, 0, -0.3, 0.35, 0.08), '#b9c4a0', 0.38);
  pillow(love(0.62, 0.66, 0, -0.3, -0.35, -0.08), '#cf8250', 0.38);
  const qt = QUIET.table;
  cyl(qt.x, qt.h - 0.03, qt.z, qt.r, qt.r, 0.05, teak);
  cyl(qt.x, qt.h / 2 - 0.03, qt.z, qt.r * 0.5, qt.r * 0.68, qt.h - 0.06, jitter(teak, 0.1).multiplyScalar(0.7));
  for (const [dx, dz, h] of [[0.04, 0.02, 0.17], [-0.09, 0.07, 0.11], [0.02, -0.12, 0.08]] as const) {
    cyl(qt.x + dx, qt.h + h / 2, qt.z + dz, 0.036, 0.036, h, C('#f6e2c0'), C('#ff9440', 0.55));
    hard.add(new THREE.SphereGeometry(0.014, 8, 8), place(qt.x + dx, qt.h + h + 0.026, qt.z + dz).scale(V(0.7, 1.8, 0.7)), C('#000'), { glow: C('#ffd08a', 4) });
  }

  yield;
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

  yield;
  // posts and cables for the string lights
  for (const p of POSTS) {
    hard.add(new THREE.CylinderGeometry(0.035, 0.045, 3.6, 10, 8), place(p.x, 1.8, p.z), C('#57483c'), { wrap: 0.2 });
    hard.add(new THREE.SphereGeometry(0.055, 10, 8), place(p.x, 3.62, p.z), C('#57483c'), { wrap: 0.2 });
  }
  for (const s of STRINGS) hard.add(limb([0, 0.25, 0.5, 0.75, 1].map((t) => onString(s, t)), 0.007, 0.007, 3, 14), new THREE.Matrix4(), C('#2a2422'));

  yield;
  // the ring that carries the orbs, hung from the tree
  // each string is screwed to the underside of the eave
  for (const s of STRINGS) if (s.a[0] === 12.95) hard.add(new THREE.CylinderGeometry(0.022, 0.03, 0.03, 12), place(s.a[0], 4.195, s.a[2]), C('#2a2422'));
  hard.add(new THREE.TorusGeometry(ORB_RING.r, 0.028, 8, 48), place(ORB_RING.x, ORB_RING.y, ORB_RING.z, Math.PI / 2), C('#3a3432'), { wrap: 0.4 });
  for (const o of ORBS) hard.add(limb([V(o.x, ORB_RING.y, o.z), V(o.x, (ORB_RING.y + o.y + o.r) / 2, o.z), V(o.x, o.y + o.r, o.z)], 0.006, 0.006, 3, 2), new THREE.Matrix4(), C('#2a2422'));
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.4;
    hard.add(limb([V(ORB_RING.x + Math.cos(a) * ORB_RING.r, ORB_RING.y, ORB_RING.z + Math.sin(a) * ORB_RING.r), V(ORB_RING.x + Math.cos(a) * 0.45, ORB_RING.y + 0.3, ORB_RING.z + Math.sin(a) * 0.45), V(ORB_RING.x, ORB_RING.y + 0.62, ORB_RING.z)], 0.007, 0.007, 3, 4), new THREE.Matrix4(), C('#2a2422'));
  }

  yield;
  // low path lights: a slim stem and a little hat
  for (const p of PATH_LIGHTS) {
    cyl(p.x, 0.22, p.z, 0.014, 0.018, 0.44, C('#4a3a2c'));
    cyl(p.x, 0.425, p.z, 0.03, 0.03, 0.06, C('#ffe2b8'), C('#ffbe70', 1.7));
    hard.add(new THREE.ConeGeometry(0.105, 0.07, 18, 1), place(p.x, 0.485, p.z), C('#7a5636'), { wrap: 0.3 });
  }

  yield;
  // --- the wish circle -------------------------------------------------------------
  // rings of cut stone, a star laid into the middle, light round the rim
  const W = (y: number) => place(WISH.x, y, WISH.z);
  hard.add(arcBlock(0, WISH.r + 0.1, 0, Math.PI * 2, 0, 0.004, 48), W(0.001), C('#4d443b'));
  const rings: Array<[number, number, number, string]> = [
    [1.34, 1.52, 30, '#8f7f70'], [1.52, 2.05, 18, '#d8c8b0'], [2.05, 2.6, 24, '#c9b8a0'], [2.6, 3.15, 30, '#dccbb2'], [3.15, 3.58, 36, '#c4b29a'],
  ];
  for (const [r0, r1, n, col] of rings) {
    const turn = rand();
    for (let i = 0; i < n; i++) {
      const a = ((i + turn) / n) * Math.PI * 2;
      const gap = 0.006;
      cutStone.add(arcBlock(r0 + gap, r1 - gap, a + gap / r1, a + (Math.PI * 2) / n - gap / r1, 0, 0.022, low ? 1 : 2), W(0), jitter(C(col), 0.24), { tile: 1.6, shade: groundShade });
    }
  }
  yield;
  // the star: eight points in two tones, on a pale ground
  cutStone.add(arcBlock(0, 1.33, 0, Math.PI * 2, 0, 0.004, 40), W(0.014), C('#cdbda6'), { tile: 1.6 });
  const wedge = (a: number, tip: number, base: number, half: number, col: THREE.Color, side: number) => {
    const g = new THREE.BufferGeometry();
    const t = [Math.cos(a) * tip, 0, Math.sin(a) * tip];
    const b = [Math.cos(a + side * half) * base, 0, Math.sin(a + side * half) * base];
    g.setAttribute('position', new THREE.Float32BufferAttribute(side > 0 ? [0, 0, 0, ...b, ...t] : [0, 0, 0, ...t, ...b], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    cutStone.add(g, W(0.021 + (tip > 1.2 ? 0.002 : 0)), col, { tile: 1.6 });
  };
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) wedge(Math.PI / 4 + (i * Math.PI) / 2, 0.92, 0.36, Math.PI / 4, C(s > 0 ? '#a4714a' : '#7c5237'), s);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) wedge((i * Math.PI) / 2, 1.26, 0.3, Math.PI / 4, C(s > 0 ? '#5b5a63' : '#3f3e47'), s);
  hard.add(arcBlock(3.6, 3.645, 0, Math.PI * 2, 0, 0.004, low ? 48 : 96), W(0.02), C('#000'), { glow: C(LED, 1.9) });
  cutStone.add(arcBlock(3.66, 3.8, 0, Math.PI * 2, 0, 0.03, low ? 40 : 72), W(0), C('#a99a86'), { tile: 1.6 });
  yield;
  // the curved bench: a stone foot, warm slats, light underneath
  cutStone.add(arcBlock(WISH.bench - 0.1, WISH.bench + 0.24, -BENCH_ARC + 0.06, BENCH_ARC - 0.06, 0, 0.36, low ? 16 : 28), W(0.02), C('#9a8c7c'), { tile: 1.6 });
  hard.add(arcBlock(WISH.bench - 0.14, WISH.bench - 0.12, -BENCH_ARC + 0.08, BENCH_ARC - 0.08, 0.34, 0.358, low ? 16 : 28), W(0.02), C('#000'), { glow: C(LED, 2) });
  for (let i = 0; i < 4; i++) {
    const r = WISH.bench - 0.2 + i * 0.135;
    const parts = 5;
    for (let j = 0; j < parts; j++) {
      const a0 = -BENCH_ARC + (j / parts) * BENCH_ARC * 2;
      hard.add(arcBlock(r, r + 0.12, a0 + 0.002, a0 + (BENCH_ARC * 2) / parts - 0.002, 0.4, 0.45, low ? 4 : 7), W(0), jitter(slat, 0.22), { wrap: 0.1 });
    }
  }

  yield;
  // the stand: posts, a little roof, two shelves of paper lanterns waiting to be lit
  const stand = place(WISH_STAND.x, 0, WISH_STAND.z, 0, WISH_STAND.r);
  const onStand = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => stand.clone().multiply(place(x, y, z, rx, ry, rz));
  const timber = C('#96643a');
  const part = (x: number, y: number, z: number, w: number, h: number, d: number, c: THREE.Color, rx = 0) => hard.add(new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w / 0.25)), Math.max(1, Math.round(h / 0.4)), 1), onStand(x, y, z, rx), c, { wrap: 0.1 });
  for (const s of [-1, 1]) {
    part(s * 0.56, 1.09, -0.14, 0.07, 2.18, 0.07, jitter(timber, 0.15));
    part(s * 0.56, 0.42, 0.18, 0.06, 0.84, 0.06, jitter(timber, 0.15));
  }
  for (const [y, z, d] of [[0.36, 0.03, 0.42], [0.86, 0.03, 0.42]] as const) for (let i = 0; i < 3; i++) part(0, y, z - d / 2 + (i + 0.5) * (d / 3), 1.24, 0.03, d / 3 - 0.01, jitter(timber, 0.2));
  for (let i = 0; i < 5; i++) part(0, 0.46 + i * 0.082, -0.17, 1.1, 0.07, 0.02, jitter(timber, 0.25).multiplyScalar(0.8));
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) part(0, 2.33 - i * 0.045, -0.1 + s * (0.06 + i * 0.1), 1.5, 0.022, 0.125, jitter(timber, 0.25).multiplyScalar(0.75), s * 0.42);
  part(0, 1.9, -0.1, 1.2, 0.07, 0.06, timber);
  for (const s of [-1, 1]) part(s * 0.34, 2.02, 0.0, 0.03, 0.03, 0.22, timber);
  const cord = C('#3a2c20');
  const waiting = new Baker(field);
  const PAPERS = ['#fbf1dc', '#f8e3c2', '#f6d6c2', '#f3ece2'];
  const paper = (m: THREE.Matrix4, s: number, lit = 0) => waiting.add(paperGeometry(low ? 24 : 40, low ? 10 : 16, 7, 0.17), m.scale(V(s, s, s)), C(PAPERS[Math.floor(rand() * PAPERS.length)], 0.8), { wrap: 0.6, glow: C('#ff8a3a', lit) });
  const hoop = (m: THREE.Matrix4, s: number) => hard.add(new THREE.TorusGeometry(0.158 * s, 0.009 * s + 0.002, 5, 20), m.multiply(place(0, 0.006, 0, Math.PI / 2)), C('#6e4526'), { wrap: 0.3 });
  for (let i = 0; i < 4; i++) paper(onStand(-0.42 + i * 0.28, 0.88, 0.02 + (i % 2) * 0.05, 0, rand() * 0.6), 0.5, i === 1 ? 0.16 : 0.035);
  for (let i = 0; i < 3; i++) paper(onStand(-0.36 + i * 0.36, 0.38, 0.03, 0, rand() * 0.6), 0.6, 0.03);
  for (let i = 0; i < 4; i++) hoop(onStand(-0.42 + i * 0.28, 0.88, 0.02 + (i % 2) * 0.05), 0.5);
  for (let i = 0; i < 3; i++) hoop(onStand(-0.36 + i * 0.36, 0.38, 0.03), 0.6);
  for (const x of [-0.36, 0.36]) {
    hoop(onStand(x, 1.4, -0.1), 0.46);
    paper(onStand(x, 1.4, -0.1, 0, 0.4), 0.46, 0.2);
    hard.add(limb([V(0, 1.7, 0), V(0, 1.8, 0), V(0, 1.89, 0)], 0.004, 0.004, 3, 2), onStand(x, 0, -0.1), cord);
  }
  cyl(WISH_STAND.x, 1.83, WISH_STAND.z, 0.03, 0.05, 0.05, C('#3a3432'), C('#ffb562', 0.4));
  const signs = new Baker(field);
  signs.add(new THREE.PlaneGeometry(0.74, 0.185, 4, 1), onStand(0, 2.02, 0.125), C('#ffffff', 0.45), { wrap: 0.3, glow: C('#ffb060', 0.12) });
  part(0, 2.02, 0.11, 0.78, 0.215, 0.018, timber.clone().multiplyScalar(0.6));

  yield;
  // --- the games -------------------------------------------------------------------
  // pong: six red cans at each end, a chalk line to throw from, a ball waiting
  const red = C('#dc2f22', 1.35);
  yield;
  // moulded plastic: a foot, a waist with two raised hoops, a rolled rim
  const can = [
    [0.001, 0.02], [0.19, 0], [0.206, 0.012], [0.212, 0.05], [0.226, 0.215], [0.24, 0.225], [0.243, 0.25], [0.232, 0.262], [0.243, 0.41], [0.257, 0.42], [0.26, 0.445], [0.249, 0.457],
    [0.259, 0.6], [0.284, 0.61], [0.293, 0.63], [0.293, 0.655], [0.282, 0.672], [0.264, 0.668], [0.25, 0.6], [0.2, 0.06], [0.001, 0.05],
  ].map(([a, b]) => new THREE.Vector2(a, b));
  const LIP = 17;
  /** Smooth plastic catches the lights in two soft streaks. */
  const gloss = (cx: number, cz: number) => (x: number, y: number, z: number) => {
    const a = Math.atan2(z - cz, x - cx);
    const near = (at: number, tight: number) => Math.exp(-Math.pow(Math.atan2(Math.sin(a - at), Math.cos(a - at)) / tight, 2));
    return (0.82 + 0.9 * near(0.9, 0.2) + 0.55 * near(-2.1, 0.34)) * (0.72 + 0.28 * Math.min(1, y / 0.25));
  };
  for (const c of pongCans()) {
    const col = jitter(red, 0.1);
    const seg = low ? 22 : 48;
    hard.add(new THREE.LatheGeometry(can.slice(0, LIP + 1), seg), place(c.x, 0, c.z), col, { wrap: 0.4, shade: gloss(c.x, c.z) });
    hard.add(new THREE.LatheGeometry(can.slice(LIP), low ? 18 : 30), place(c.x, 0, c.z), C('#efe4d6', 0.62), { wrap: 0.2, shade: (_x, y) => 0.16 + 0.84 * Math.max(0, y / 0.67) });
    // two grab handles, turned a little differently on each can
    const turn = rand() * 3.14;
    for (const s of [0, Math.PI]) {
      const at = (x: number, y: number, z: number, rz = 0) => place(c.x, 0, c.z, 0, turn + s).multiply(place(x, y, z, 0, 0, rz));
      hard.add(new RoundedBoxGeometry(0.035, 0.03, 0.15, 2, 0.012), at(0.315, 0.535, 0), col, { wrap: 0.4 });
      for (const e of [-0.062, 0.062]) hard.add(new RoundedBoxGeometry(0.07, 0.03, 0.026, 2, 0.01), at(0.282, 0.538, e), col.clone().multiplyScalar(0.85), { wrap: 0.4 });
    }
  }
  const pong = GAME_AREAS.pong;
  const chalk = C('#e9e4d8');
  const line = (x0: number, x1: number, z0: number, z1: number) => hard.ground(x0, x1, z0, z1, 0.004, chalk, { cell: 0.5 });
  line(pong.x0, pong.x1, pong.z0, pong.z0 + 0.05); line(pong.x0, pong.x1, pong.z1 - 0.05, pong.z1);
  line(pong.x0, pong.x0 + 0.05, pong.z0, pong.z1); line(pong.x1 - 0.05, pong.x1, pong.z0, pong.z1);
  line(pong.x0, pong.x1, pong.z0 + 2.6, pong.z0 + 2.65); line(pong.x0, pong.x1, pong.z1 - 2.65, pong.z1 - 2.6);
  hard.add(new THREE.SphereGeometry(0.105, 22, 16), place(17.7, 0.1, -12.6), C('#f3e9d6'), { wrap: 0.35 });
  hard.add(new THREE.TorusGeometry(0.1055, 0.003, 5, 40), place(17.7, 0.1, -12.6, 0.6, 0.3), C('#7a4a2c'));
  hard.add(new THREE.TorusGeometry(0.1055, 0.003, 5, 40), place(17.7, 0.1, -12.6, 0.6, 1.87), C('#7a4a2c'));

  yield;
  // cornhole: raked boards with a painted border, and their bags
  const PLY = C('#c99a5e');
  for (const [bi, b] of CORNHOLE_BOARDS.entries()) {
    const tint = C(bi ? '#2f5a5e' : '#a4482c');
    const base = place(b.x, 0, b.z, 0, b.r);
    const tilt = Math.atan2(0.2, 1.2);
    const onBoard = (x: number, y: number, z: number, rx = 0, ry = 0) => base.clone().multiply(place(0, 0.19, 0, tilt)).multiply(place(x, y, z, rx, ry));
    // the top is drawn round its hole
    const shape = new THREE.Shape([new THREE.Vector2(-0.305, -0.61), new THREE.Vector2(0.305, -0.61), new THREE.Vector2(0.305, 0.61), new THREE.Vector2(-0.305, 0.61)]);
    shape.holes.push(new THREE.Path().absellipse(0, 0.38, 0.078, 0.078, 0, Math.PI * 2, true));
    hard.add(new THREE.ShapeGeometry(shape, 14), onBoard(0, 0.02, 0, -Math.PI / 2), PLY);
    hard.add(new THREE.CylinderGeometry(0.078, 0.078, 0.05, 20, 1, true).scale(-1, 1, 1), onBoard(0, -0.005, -0.38), C('#2a1a10'));
    for (const s of [-1, 1]) {
      hard.add(new THREE.BoxGeometry(0.022, 0.07, 1.22), onBoard(s * 0.305, -0.012, 0), PLY.clone().multiplyScalar(0.7));
      hard.add(new THREE.BoxGeometry(0.61, 0.07, 0.022), onBoard(0, -0.012, s * 0.61), PLY.clone().multiplyScalar(0.7));
      hard.add(new THREE.BoxGeometry(0.03, 0.004, 1.12), onBoard(s * 0.262, 0.022, 0), tint);
      hard.add(new THREE.BoxGeometry(0.52, 0.004, 0.03), onBoard(0, 0.022, s * 0.56), tint);
      hard.add(new THREE.BoxGeometry(0.05, 0.28, 0.03), base.clone().multiply(place(s * 0.27, 0.14, -0.52)), PLY.clone().multiplyScalar(0.7));
    }
    hard.add(new THREE.TorusGeometry(0.096, 0.012, 5, 28), onBoard(0, 0.021, -0.38, Math.PI / 2), tint);
    for (let i = 0; i < 4; i++) {
      const m = i < 2 ? onBoard(-0.12 + i * 0.2, 0.045, 0.02 + i * 0.24, 0, rand() * 3) : base.clone().multiply(place(0.55 + i * 0.09, 0.03, 0.1 + (i - 2) * 0.24, 0, rand() * 3));
      hard.add(new RoundedBoxGeometry(0.15, 0.045, 0.15, 2, 0.02), m, i % 2 ? C('#d9c7a8') : tint.clone().multiplyScalar(1.4), { wrap: 0.3 });
    }
  }

  yield;
  // horseshoes: a timber frame round each pit, an iron stake, a few shoes
  const metal = C('#8b8f9a');
  for (const p of HORSESHOE_PITS) {
    for (const s of [-1, 1]) {
      hard.box(p.x + s * (PIT + 0.05), 0.045, p.z, 0.1, 0.11, PIT * 2 + 0.2, jitter(teak, 0.15).multiplyScalar(0.8), { seg: 0.4 });
      hard.box(p.x, 0.045, p.z + s * (PIT + 0.05), PIT * 2, 0.11, 0.1, jitter(teak, 0.15).multiplyScalar(0.8), { seg: 0.4 });
    }
    cyl(p.x, 0.2, p.z, 0.014, 0.014, 0.4, metal);
    const shoe = (x: number, y: number, z: number, rx: number, ry: number, c: THREE.Color) => {
      const g = new THREE.TorusGeometry(0.075, 0.012, 6, 22, Math.PI * 1.45);
      g.rotateZ(-Math.PI * 0.225);
      g.scale(1, 1.18, 0.6);
      hard.add(g, place(x, y, z, rx, ry), c, { wrap: 0.3 });
    };
    shoe(p.x + 0.02, 0.022, p.z + 0.05, -Math.PI / 2, 0.4, metal);
    shoe(p.x - 0.42, 0.022, p.z - 0.24, -Math.PI / 2, 1.9, C('#a9743f'));
    shoe(p.x + 0.36, 0.022, p.z + 0.33, -Math.PI / 2, 4.1, metal);
  }

  yield;
  // benches for watching: stone ends, warm slats
  for (const b of GAME_BENCHES) {
    for (const s of [-1, 1]) cutStone.box(b.x, 0.2, b.z + s * 0.62, 0.42, 0.4, 0.2, C('#9a8c7c'), { seg: 0.2, tile: 1.6 });
    for (let i = 0; i < 4; i++) hard.box(b.x - 0.18 + i * 0.12, 0.425, b.z, 0.105, 0.05, 1.85, jitter(slat, 0.22), { seg: 0.3 });
  }

  yield;
  // --- the club from outside ----------------------------------------------------
  const wx = ROOM.halfWidth;
  const facade = C('#8a5a38');
  const dark = C('#241a16');
  const top = 6.3;
  const eave = 4.2;
  const back = ROOM.back - 0.32;
  const step = low ? 0.2 : 0.15;
  hard.box(wx + 0.06, (eave + top) / 2, (back + ROOM.front) / 2, 0.1, top - eave, ROOM.front - back + 0.2, dark, { seg: 1.2 });
  for (let z = back + 0.07; z < 12; z += step) hard.box(wx + 0.14, (eave + top) / 2, z, 0.05, top - eave, step / 2, jitter(facade, 0.3), { seg: 0.7 });
  hard.box(wx + 0.55, eave + 0.09, (back + ROOM.front) / 2, 1.1, 0.16, ROOM.front - back + 0.2, C('#5b4a40'), { seg: 0.45 });
  hard.box(wx + 0.12, top + 0.04, (back + ROOM.front) / 2, 0.3, 0.09, ROOM.front - back + 0.3, C('#4a3d36'), { seg: 0.8 });
  for (const z of EAVE_ZS) hard.add(new THREE.CircleGeometry(0.06, 16), place(12.75, eave + 0.005, z, Math.PI / 2), C('#000'), { glow: C('#ffdcae', 4) });
  yield;
  // the whole back of the building, and solid cladding round its corner
  hard.box(0, top / 2, back + 0.1, wx * 2 + 0.24, top, 0.12, dark, { seg: 1.5 });
  for (let x = wx + 0.09; x > -wx; x -= x > 4 ? step : 0.45) hard.box(x, top / 2, back + 0.02, x > 4 ? step - 0.02 : 0.42, top, 0.05, jitter(facade, 0.3), { seg: 0.9 });
  hard.box(0, top + 0.04, back + 0.04, wx * 2 + 0.4, 0.09, 0.3, C('#4a3d36'), { seg: 1.5 });
  const clad = (z0: number, z1: number) => {
    hard.box(wx + 0.05, eave / 2, (z0 + z1) / 2, 0.06, eave, z1 - z0, dark, { seg: 1 });
    for (let z = z0 + step / 2; z < z1; z += step) hard.box(wx + 0.12, eave / 2, z, 0.05, eave, step - 0.02, jitter(facade, 0.3), { seg: 0.5 });
  };
  clad(back, -5.6);
  clad(11.6, 17.85);
  yield;
  // a wall lantern on that corner
  hard.box(12.24, 2.3, -7.3, 0.14, 0.09, 0.07, C('#3a3432'));
  cyl(12.4, 2.28, -7.3, 0.07, 0.055, 0.26, C('#ffe2b8'), C('#ffb562', 1.3));
  hard.add(new THREE.ConeGeometry(0.11, 0.09, 6), place(12.4, 2.46, -7.3), C('#3a3432'));
  yield;
  // outdoor speakers: on brackets, tipped toward the lounge, with proper cones
  for (const s of [-1, 1]) {
    const box = place(12.5, 3.05, s * 1.85, 0.2, Math.PI / 2 - s * 0.22);
    const at = (x: number, y: number, z: number, rx = 0) => box.clone().multiply(place(x, y, z, rx));
    const shell = C('#4a4644');
    hard.add(new RoundedBoxGeometry(0.27, 0.46, 0.24, 3, 0.035), at(0, 0, 0), shell);
    hard.add(new RoundedBoxGeometry(0.235, 0.425, 0.03, 2, 0.014), at(0, 0, 0.115), C('#1c1a1a'));
    const cone = (y: number, r: number) => {
      hard.add(new THREE.LatheGeometry([[0.001, 0.32], [0.22, 0.26], [0.27, 0.02], [0.84, 0.34], [0.92, 0.42], [1, 0.36], [1.02, 0.2]].map(([a, b]) => new THREE.Vector2(a * r, b * r * 0.8)), 26), at(0, y, 0.126, Math.PI / 2), C('#5f5a58'), { wrap: 0.2 });
    };
    cone(-0.065, 0.098);
    cone(0.125, 0.045);
    hard.box(12.28, 3.05, s * 1.85, 0.26, 0.05, 0.05, C('#2e2b2b'));
    hard.box(12.17, 3.05, s * 1.85, 0.03, 0.2, 0.12, C('#2e2b2b'));
    hard.box(12.95, eave / 2, s * 2.6, 0.09, eave, 0.09, C('#4a3d36'), { seg: 0.4 });
  }
  for (const z of [8.55, -8.55]) hard.box(12.95, eave / 2, z, 0.09, eave, 0.09, C('#4a3d36'), { seg: 0.4 });

  yield;
  // --- the gate -----------------------------------------------------------------
  const G = GATE;
  const leaves: THREE.Mesh[] = [];
  const bronze = C('#8a5f3c');
  for (const s of [-1, 1]) {
    hard.box(G.x + s * (G.w / 2 + 0.1), 1.2, G.z, 0.2, 2.4, 0.2, bronze, { seg: 0.3 });
    hard.box(G.x + s * (G.w / 2 + 0.1), 2.44, G.z, 0.28, 0.08, 0.28, bronze);
    // a leaf of the gate: rails and slim bars, taller toward the middle
    const leaf = new Baker(field);
    for (let i = 0; i < 9; i++) {
      const u = (i + 0.5) / 9;
      const x = G.x + s * (G.w / 2) * (1 - u);
      const h = 1.25 + 0.42 * Math.sin(u * Math.PI / 2);
      leaf.box(x, h / 2 + 0.06, G.z, 0.03, h, 0.03, bronze, { seg: 0.3 });
    }
    for (const y of [0.2, 1.05]) leaf.box(G.x + s * G.w / 4, y, G.z, G.w / 2 - 0.03, 0.05, 0.045, bronze, { seg: 0.3 });
    // it hangs from its post, and swings away from you
    const hinge = G.x + s * (G.w / 2);
    const swing = new THREE.Mesh(keep(leaf.build().translate(-hinge, 0, -G.z)), plain);
    swing.position.set(hinge, 0, G.z);
    swing.userData.noBake = true;
    group.add(swing);
    leaves.push(swing);
  }
  const arch = (r: number, z: number) => Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (i / 8); return V(G.x - Math.cos(a) * r, 2.4 + Math.sin(a) * 0.95, z); });
  hard.add(limb(arch(G.w / 2 + 0.1, G.z - 0.08), 0.03, 0.03, 6, 30), new THREE.Matrix4(), bronze);
  hard.add(limb(arch(G.w / 2 + 0.1, G.z + 0.08), 0.03, 0.03, 6, 30), new THREE.Matrix4(), bronze);

  yield;
  // a first few glowing buds past the gate
  for (let i = 0; i < 26; i++) {
    const s = rand() < 0.5 ? -1 : 1;
    const h = 0.16 + rand() * 0.34;
    const x = G.x + s * (1.15 + rand() * 1.5);
    const z = G.z + 0.6 + rand() * 4.2;
    const c = rand() < 0.68 ? C('#27d8d0', 0.75) : C('#8f6bff', 0.95);
    const bud = new THREE.LatheGeometry([[0.001, 0], [0.16, 0.05], [0.24, 0.3], [0.2, 0.62], [0.1, 0.88], [0.001, 1]].map(([a, b]) => new THREE.Vector2(a, b)), 12);
    front.add(bud, place(x, 0, z, (rand() - 0.5) * 0.4, rand() * 6, (rand() - 0.5) * 0.4, h), C('#000'), { glow: c });
  }

  yield;
  // --- planting ------------------------------------------------------------------
  const sway = { value: 0 };
  yield* addPlants({ low, field, group, hard, rand, jitter, keep, addMesh, plain, sway });

  yield;
  addMesh(hard, plain, false);
  const ahead = addMesh(front, plain);
  yield;
  addMesh(cutStone, mapped(grainTexture()));
  yield;
  addMesh(soften, both);
  yield;
  addMesh(waiting, mapped(lanternPaperTexture(), THREE.DoubleSide));
  yield;
  addMesh(signs, mapped(wishSignTexture()));

  yield;
  // --- screens ------------------------------------------------------------------
  const screens = new Baker(field);
  const fittings = new Baker(field);
  for (const s of SCREENS) {
    const nx = Math.sin(s.r);
    const nz = Math.cos(s.r);
    screens.add(new THREE.PlaneGeometry(SCREEN_SIZE.w, SCREEN_SIZE.h, 8, 8), place(s.x + nx * 0.05, SCREEN_SIZE.y, s.z + nz * 0.05, 0, s.r), C('#e2935a', 1.1));
    fittings.add(new THREE.CylinderGeometry(0.03, 0.055, 0.07, 14), place(s.x + nx * 0.1, SCREEN_SIZE.y + 0.5, s.z + nz * 0.1), C('#3a3432'), { glow: C('#3a2410') });
    fittings.add(new THREE.CircleGeometry(0.045, 14), place(s.x + nx * 0.1, SCREEN_SIZE.y + 0.462, s.z + nz * 0.1, Math.PI / 2), C('#000'), { glow: C('#ffd9a0', 5) });
  }
  yield;
  addMesh(screens, keep(new THREE.MeshBasicMaterial({ vertexColors: true, map: keep(screenTexture()), alphaTest: 0.5, side: THREE.DoubleSide })));
  yield;
  addMesh(fittings, plain);

  yield;
  // --- bulbs --------------------------------------------------------------------
  const bulbs = keep(bulbMaterial());
  const glass = keep(new THREE.LatheGeometry(new THREE.SplineCurve([[0.0005, -0.062], [0.013, -0.0595], [0.025, -0.049], [0.031, -0.030], [0.030, -0.012], [0.022, 0.010], [0.0135, 0.026], [0.011, 0.034]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(low ? 12 : 20), low ? 14 : 24));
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

  return { group, sway, bulbs, leaves, ahead, dispose: () => trash.forEach((t) => t.dispose()) };
}
/** All of it at once (tests). */
export function buildTerrace(low: boolean): Terrace { const g = growTerrace(low); for (;;) { const r = g.next(); if (r.done) return r.value; } }

/** Fine grit and tiny pits in the stone, worked out on the spot, for when you look down at your feet. */
function closeUp(m: THREE.MeshBasicMaterial): THREE.MeshBasicMaterial {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec2 g = vMapUv * 3.0; float far = max(length(dFdx(g)), length(dFdy(g)));
        float a = grit(g * 46.0), b = grit(g * 118.0 + 7.0), c = grit(g * 290.0);
        float fine = (a - 0.5) * 0.20 * smoothstep(0.012, 0.004, far) + (b - 0.5) * 0.24 * smoothstep(0.0050, 0.0018, far) + (c - 0.5) * 0.22 * smoothstep(0.0022, 0.0008, far);
        float pit = smoothstep(0.80, 0.92, a * 0.55 + b * 0.45) * 0.30 * smoothstep(0.0050, 0.0018, far);
        diffuseColor.rgb *= 1.0 + fine - pit;
      }`).replace('void main() {', `float grain2(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float grit(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(grain2(i), grain2(i + vec2(1.0, 0.0)), f.x), mix(grain2(i + vec2(0.0, 1.0)), grain2(i + 1.0), f.x), f.y); }
      void main() {`);
  };
  return m;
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
