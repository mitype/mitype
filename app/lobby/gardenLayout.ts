// Where everything sits outside, on the terrace beyond the garden door. Pure
// data and math (no three.js), so the same numbers drive the scenery, the
// colliders, the seats and the walking limits.
//
// Plan view, metres. The club's right wall is x = 12; stepping out of the
// door you face +x along the main path, straight to the wish circle.
//
//   z = -22 +----------------- fence and planting ------------------+
//           |  trashcan pong   |  cornhole   | path |  horseshoes   |
//           |  (lawn)          |  (court)    |      |  (sand pits)  |
//           +---- club wall    |             |      |               |
//           |  lawn            | fire deck   |      |               |
//   door ===|=================== main path ========== wish circle   |
//           |  string light    | blossom     | gate |  quiet seats  |
//           |  lounge          | lawn        | path |               |
//   z = 12  +------------------------------- gate ------------------+
//         x = 12                            (boardwalk)          x = 42

import type { Box, Spot } from './clubLayout';
import { boardwalkRoute, forestFloor, inForest } from './forestPath';

/** The opening in the club's right wall. */
export const GARDEN_DOOR = { x: 12, z0: -1.1, z1: 1.1, height: 2.75 } as const;

/** The whole terrace, inside its fence. */
export const TERRACE = { x0: 12.15, x1: 42, z0: -22, z1: 12, fence: 2.2 } as const;

/** Stone paths, as x0, x1, z0, z1. */
export const PATHS = {
  main: [12, 32.4, -1.45, 1.45],
  gate: [28.9, 31.4, 1.45, 12],
  games: [28.9, 31.1, -20.7, -1.45],
  quiet: [31.4, 33.8, 7.3, 9.0],
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** The round stone place under open sky where wish lanterns are lit. */
export const WISH = { x: 35.6, z: 0, r: 3.7, bench: 3.08 } as const;
/** The stand of unlit lanterns, turned to face the middle of the circle. */
export const WISH_STAND = { x: 33.95, z: -2.55, r: Math.atan2(35.6 - 33.95, 2.55) } as const;
export function inWishCircle(x: number, z: number): boolean {
  return Math.hypot(x - WISH.x, z - WISH.z) < WISH.r + 0.15;
}

/** Room for the three garden games, well apart from each other. */
export const GAME_AREAS = {
  pong: { x0: 13.9, x1: 18.9, z0: -17.2, z1: -6.9 },
  cornhole: { x0: 23.2, x1: 27.4, z0: -20.3, z1: -10.2 },
  horseshoes: { x0: 34, x1: 39, z0: -20.4, z1: -8.4 },
} as const;
/** Benches for watching: centre and the way they face. */
export const GAME_BENCHES: Spot[] = [
  { x: 20.4, z: -12.6, r: -Math.PI / 2 }, { x: 28.35, z: -15.2, r: -Math.PI / 2 }, { x: 32.9, z: -14.4, r: Math.PI / 2 },
];

/** The quiet corner: two chairs and a love seat round a small table. */
export const QUIET = {
  floor: [33.8, 39.6, 5.7, 10.75],
  table: { x: 36.6, z: 7.9, r: 0.42, h: 0.45 },
  chairs: [{ x: 34.9, z: 7.9, r: Math.PI / 2 }, { x: 38.3, z: 7.9, r: -Math.PI / 2 }],
  sofa: { x: 36.6, z: 9.95, length: 1.8, r: Math.PI },
  seat: 0.44,
} as const;
/** Flowering trees: the big one on the lawn, a smaller one by the quiet corner. */
export const BLOSSOMS: Array<{ x: number; z: number; s: number }> = [{ x: 24.7, z: 7, s: 1 }, { x: 40.2, z: 10.2, s: 0.78 }];

/** The raised deck with the fire bowl. */
export const DECK = { x0: 20.2, x1: 26.75, z0: -8.55, z1: -2, height: 0.3 } as const;
/** Two floating slabs lead up to it from the stone court. */
export const DECK_STEPS = { x0: 22.2, x1: 24.6, depth: 0.75, count: 2 } as const;
export const FIRE = { x: 23.5, z: -5.25, r: 0.62, h: 0.42 } as const;

/** L shaped slatted bench around the back of the deck. */
export const DECK_BENCHES = {
  back: { x: 24.0, z: -7.95, length: 5.0, r: 0 },
  side: { x: 26.15, z: -5.3, length: 4.4, r: -Math.PI / 2 },
  depth: 0.62, seat: 0.45,
} as const;

/** White capped planters that frame the deck. */
export const DECK_PLANTERS: Box[] = [
  { x: 19.75, z: -4.95, w: 0.9, d: 7.2, h: 0.46 },
  { x: 21.1, z: -1.8, w: 1.8, d: 0.9, h: 0.46 },
  { x: 25.8, z: -1.6, w: 1.9, d: 0.8, h: 0.46 },
];

/** The cream sectional under the string lights, and its low wood table. */
export const SECTIONAL = {
  long: { x: 16.35, z: 7.55, length: 4.1, r: Math.PI },
  short: { x: 13.85, z: 5.55, length: 2.6, r: Math.PI / 2 },
  depth: 0.95, seat: 0.46,
} as const;
export const LOUNGE_TABLE: Box = { x: 16.45, z: 5.35, w: 1.5, d: 0.85, h: 0.4 };

/** Free standing walls: behind the fire benches, and the rose wall behind the lounge. */
export const WALLS: Box[] = [
  { x: 23.6, z: -8.9, w: 6.95, d: 0.12, h: 2.2 },
  { x: 27.05, z: -5.25, w: 0.12, d: 7.4, h: 2.2 },
  { x: 15.35, z: 8.85, w: 6.5, d: 0.12, h: 2.2 },
];

/** Clipped box hedges along the paths. */
export const HEDGES: Box[] = [
  { x: 17.3, z: -1.72, w: 3.6, d: 0.5, h: 0.62 },
  { x: 19.75, z: 1.72, w: 2.2, d: 0.5, h: 0.62 },
  { x: 20.78, z: 5.4, w: 0.5, d: 6.9, h: 0.62 },
  { x: 26.95, z: 1.72, w: 2.6, d: 0.5, h: 0.62 },
  { x: 28.62, z: 6.1, w: 0.5, d: 6.4, h: 0.62 },
];
/** Planted beds (nobody walks here). */
export const BEDS: Box[] = [
  { x: 19.5, z: 5.4, w: 2.1, d: 6.9, h: 1 },
  { x: 16.5, z: 10.45, w: 8.8, d: 3.1, h: 1 },
  { x: 24.7, z: 11.4, w: 7.5, d: 1.2, h: 1 },
  { x: 36.8, z: 11.4, w: 10.4, d: 1.2, h: 1 },
  { x: 41.35, z: -5, w: 1.3, d: 34, h: 1 },
  { x: 27, z: -21.35, w: 30, d: 1.3, h: 1 },
  { x: 12.8, z: -15.6, w: 1.3, d: 12.8, h: 1 },
];
export const BED_TREES: Array<{ x: number; z: number }> = [{ x: 19.55, z: 3.1 }, { x: 19.55, z: 5.5 }, { x: 19.55, z: 7.8 }];
/** The big shade tree at the corner of the deck, holding up the hanging orbs. */
export const SHADE_TREE = { x: 20.75, z: -7.7, r: 0.36 } as const;
export const POSTS: Array<{ x: number; z: number }> = [
  { x: 18.55, z: 2.2 }, { x: 18.55, z: 8.35 }, { x: 28.2, z: 1.85 }, { x: 27.6, z: -1.75 },
  { x: 13.65, z: -9.75 }, { x: 13.65, z: -20.55 }, { x: 21.6, z: -10.2 }, { x: 21.6, z: -20.55 },
  { x: 28.55, z: -10.0 }, { x: 28.55, z: -20.55 }, { x: 40.45, z: -7.6 }, { x: 40.45, z: -20.55 }, { x: 32.2, z: -8.2 },
];
export const LANTERNS: Array<{ x: number; z: number; s: number }> = [
  { x: 13.0, z: -1.65, s: 1 }, { x: 13.0, z: 1.65, s: 1 }, { x: 18.35, z: 3.3, s: 1 }, { x: 18.25, z: 3.75, s: 0.7 },
  { x: 14.0, z: 7.5, s: 0.85 }, { x: 28.9, z: 11.4, s: 1 }, { x: 31.4, z: 11.4, s: 1 },
  { x: 34.05, z: 6.0, s: 1 }, { x: 39.3, z: 6.0, s: 0.8 }, { x: 25.6, z: 6.2, s: 0.8 }, { x: 24.0, z: 8.0, s: 0.65 },
];
/** The arched gate where the boardwalk will begin. */
export const GATE = { x: 30.15, z: 12, w: 2.3, h: 2.5 } as const;

/** Tall evergreens lit from below: where they stand, and which way is the garden. */
export const EVERGREENS: Array<{ x: number; z: number; h: number; nx: number; nz: number }> = [
  ...[[-6.0, 3.0], [-4.6, 3.5], [4.4, 3.5], [5.8, 3.0]].map(([z, h]) => ({ x: 41.4, z, h, nx: -1, nz: 0 })),
  ...[[-14.2, 3.2], [-20.9, 3.0]].map(([z, h]) => ({ x: 41.4, z, h, nx: -1, nz: 0 })),
  ...[[20.4, 3.1], [22.4, 3.4], [32.3, 3.4], [33.7, 3.0]].map(([x, h]) => ({ x, z: -21.4, h, nx: 0, nz: 1 })),
  ...[[27.4, 3.0], [32.7, 3.0]].map(([x, h]) => ({ x, z: 11.45, h, nx: 0, nz: -1 })),
  ...[[-12.4, 3.0], [-18.4, 3.2]].map(([z, h]) => ({ x: 12.75, z, h, nx: 1, nz: 0 })),
];
/** Small lights on the fence, facing in. */
export const FENCE_LIGHTS: Array<{ x: number; z: number; nx: number; nz: number }> = [
  ...[14.8, 18.2, 25.3, 29.9, 36.2, 39.6].map((x) => ({ x, z: -21.96, nx: 0, nz: 1 })),
  ...[-17.6, -11, -1.9, 1.9, 8.6].map((z) => ({ x: 41.96, z, nx: -1, nz: 0 })),
  ...[22.6, 25.8, 34.9, 38.3].map((x) => ({ x, z: 11.96, nx: 0, nz: -1 })),
  ...[-10.6, -15.4, -20.2].map((z) => ({ x: 12.24, z, nx: 1, nz: 0 })),
];
/** Low lights beside the paths. */
export const PATH_LIGHTS: Array<{ x: number; z: number }> = [
  ...[-3.4, -6.6, -12.4, -17.9].flatMap((z) => [{ x: 28.6, z }, { x: 31.4, z: z - 0.9 }]),
  { x: 31.75, z: 3.0 }, { x: 31.75, z: 5.8 }, { x: 31.75, z: 10.2 }, { x: 16.4, z: -1.8 }, { x: 15.45, z: -3.4 },
  { x: 32.6, z: 2.35 }, { x: 32.6, z: -2.75 }, { x: 22.0, z: 1.8 }, { x: 25.2, z: 1.8 }, { x: 19.6, z: -9.9 }, { x: 22.4, z: -14.6 },
];

const WISH_SEATS = [-0.78, -0.27, 0.27, 0.78];

/** Six cans in a triangle at each end of the pong lawn, points facing each other. */
export function pongCans(): Array<{ x: number; z: number }> {
  const a = GAME_AREAS.pong;
  const mid = (a.x0 + a.x1) / 2;
  const out: Array<{ x: number; z: number }> = [];
  for (const end of [-1, 1]) {
    const back = end < 0 ? a.z0 + 1.6 : a.z1 - 1.6;
    for (let row = 0; row < 3; row++) for (let i = 0; i <= 2 - row; i++) out.push({ x: mid + (i - (2 - row) / 2) * 0.64, z: back - end * row * 0.56 });
  }
  return out;
}
/** A crate of balls to the right of where each pong player stands. */
export const BALL_CRATES: Array<{ x: number; z: number }> = [{ x: 16.95, z: -6.74 }, { x: 15.85, z: -17.36 }];
export const CORNHOLE_BOARDS: Spot[] = [{ x: 25.3, z: -19.3, r: 0 }, { x: 25.3, z: -11.2, r: Math.PI }];
export const HORSESHOE_PITS: Array<{ x: number; z: number }> = [{ x: 36.5, z: -19.2 }, { x: 36.5, z: -9.6 }];

/** Where people sit outside. Heights are from the club floor, like every other seat. */
export const TERRACE_SEATS: Array<Spot & { id: string; height: number; exitX: number; exitZ: number }> = [
  ...[-1.5, -0.55, 0.4, 1.35].map((o, i) => ({ id: `fire-back-${i}`, x: DECK_BENCHES.back.x - 0.35 + o, z: DECK_BENCHES.back.z + 0.06, r: 0, height: DECK.height + DECK_BENCHES.seat, exitX: DECK_BENCHES.back.x - 0.35 + o, exitZ: -7.05 })),
  ...[-0.75, 0.2, 1.15].map((o, i) => ({ id: `fire-side-${i}`, x: DECK_BENCHES.side.x - 0.06, z: DECK_BENCHES.side.z + o, r: -Math.PI / 2, height: DECK.height + DECK_BENCHES.seat, exitX: 25.2, exitZ: DECK_BENCHES.side.z + o })),
  ...[-0.85, 0, 0.85].map((o, i) => ({ id: `lounge-long-${i}`, x: 16.75 + o, z: SECTIONAL.long.z - 0.2, r: Math.PI, height: SECTIONAL.seat, exitX: 16.75 + o, exitZ: 6.45 })),
  ...[-0.45, 0.4].map((o, i) => ({ id: `lounge-short-${i}`, x: SECTIONAL.short.x + 0.2, z: SECTIONAL.short.z - 0.1 + o, r: Math.PI / 2, height: SECTIONAL.seat, exitX: 15.0, exitZ: SECTIONAL.short.z - 0.1 + o })),
  ...WISH_SEATS.map((a, i) => ({
    id: `wish-${i}`, x: WISH.x + Math.cos(a) * WISH.bench, z: WISH.z + Math.sin(a) * WISH.bench, r: Math.atan2(-Math.cos(a), -Math.sin(a)),
    height: 0.45, exitX: WISH.x + Math.cos(a) * 2.1, exitZ: WISH.z + Math.sin(a) * 2.1,
  })),
  ...QUIET.chairs.map((c, i) => ({ id: `quiet-chair-${i}`, x: c.x + Math.sin(c.r) * 0.06, z: c.z, r: c.r, height: QUIET.seat, exitX: c.x + Math.sin(c.r) * 0.25, exitZ: c.z - 0.95 })),
  ...[-0.4, 0.4].map((o, i) => ({ id: `quiet-sofa-${i}`, x: QUIET.sofa.x + o, z: QUIET.sofa.z - 0.1, r: Math.PI, height: QUIET.seat, exitX: QUIET.sofa.x + o * 1.4, exitZ: QUIET.sofa.z - 1.0 })),
  ...GAME_BENCHES.flatMap((b, i) => [-0.42, 0.42].map((o, k) => ({ id: `watch-${i}-${k}`, x: b.x, z: b.z + o, r: b.r, height: 0.45, exitX: b.x + Math.sin(b.r) * 0.8, exitZ: b.z + o }))),
];

/** Something solid: a box (w by d) or a round thing (r). */
export interface Solid { x: number; z: number; w?: number; d?: number; r?: number; h: number; y?: number }

/** Everything people walk round outside. The collision shapes and the route finder both use this list. */
export const SOLIDS: readonly Solid[] = [
  ...DECK_PLANTERS.map((p) => ({ ...p, h: 1.2 })),
  ...HEDGES.map((p) => ({ ...p, h: 1.2 })),
  ...BEDS.map((p) => ({ ...p, h: 1.2 })),
  ...WALLS.map((p) => ({ ...p, h: 3 })),
  { x: FIRE.x, z: FIRE.z, r: FIRE.r + 0.1, h: 1.2 },
  { x: DECK_BENCHES.back.x, z: DECK_BENCHES.back.z, w: DECK_BENCHES.back.length + 0.3, d: DECK_BENCHES.depth + 0.2, h: 1.2 },
  { x: DECK_BENCHES.side.x, z: DECK_BENCHES.side.z, w: DECK_BENCHES.depth + 0.2, d: DECK_BENCHES.side.length + 0.3, h: 1.2 },
  { x: SECTIONAL.long.x, z: SECTIONAL.long.z, w: SECTIONAL.long.length, d: SECTIONAL.depth, h: 0.9 },
  { x: SECTIONAL.short.x, z: SECTIONAL.short.z, w: SECTIONAL.depth, d: SECTIONAL.short.length, h: 0.9 },
  { ...LOUNGE_TABLE, h: 0.5 },
  { x: SHADE_TREE.x, z: SHADE_TREE.z, r: SHADE_TREE.r + 0.08, h: 3 },
  ...BLOSSOMS.map((t) => ({ x: t.x, z: t.z, r: 0.3 * t.s, h: 3 })),
  ...POSTS.map((p) => ({ x: p.x, z: p.z, r: 0.1, h: 3 })),
  // the wish circle: its curved bench, and the lantern stand
  ...Array.from({ length: 11 }, (_, i) => -1.05 + i * 0.21).map((a) => ({ x: WISH.x + Math.cos(a) * (WISH.bench + 0.06), z: WISH.z + Math.sin(a) * (WISH.bench + 0.06), r: 0.3, h: 0.5 })),
  { x: WISH_STAND.x, z: WISH_STAND.z, r: 0.55, h: 1.6 },
  // slim posts under the club's eave
  ...[-8.55, -2.6, 2.6].map((z) => ({ x: 12.95, z, r: 0.07, h: 3 })),
  // the quiet corner
  { x: QUIET.table.x, z: QUIET.table.z, r: QUIET.table.r, h: 0.5 },
  ...QUIET.chairs.map((c) => ({ x: c.x, z: c.z, w: 0.8, d: 0.8, h: 0.9 })),
  { x: QUIET.sofa.x, z: QUIET.sofa.z, w: QUIET.sofa.length + 0.2, d: 0.85, h: 0.9 },
  // the games
  ...GAME_BENCHES.map((b) => ({ x: b.x, z: b.z, w: 0.5, d: 1.9, h: 0.5 })),
  ...pongCans().map((c) => ({ x: c.x, z: c.z, r: 0.3, h: 0.8 })),
  ...BALL_CRATES.map((c) => ({ x: c.x, z: c.z, w: 0.44, d: 0.36, h: 0.45 })),
  ...CORNHOLE_BOARDS.map((b) => ({ x: b.x, z: b.z, w: 0.62, d: 1.22, h: 0.4 })),
  ...HORSESHOE_PITS.map((p) => ({ x: p.x, z: p.z, r: 0.1, h: 0.4 })),
];

const inBox = (x: number, z: number, x0: number, x1: number, z0: number, z1: number) => x >= x0 && x <= x1 && z >= z0 && z <= z1;

/** Height of the ground outside: the deck, its steps, or 0. */
export function terraceHeightAt(x: number, z: number): number {
  if (inBox(x, z, DECK.x0, DECK.x1, DECK.z0, DECK.z1)) return DECK.height;
  if (inForest(x, z)) return forestFloor(x, z);
  const run = DECK_STEPS.depth * DECK_STEPS.count;
  if (inBox(x, z, DECK_STEPS.x0, DECK_STEPS.x1, DECK.z1, DECK.z1 + run)) return DECK.height * (1 - (z - DECK.z1) / run);
  return 0;
}

// --- finding the way --------------------------------------------------------
// Tapping a spot walks you there. Outside, a small grid search finds the way
// round the furniture, then straightens it into a few corners. In and out of
// the club you always go through the door.

export interface Step { x: number; z: number }

const CELL = 0.35;
const COLS = Math.round((TERRACE.x1 - 12.4) / CELL);
const ROWS = Math.round((TERRACE.z1 - TERRACE.z0) / CELL);
const BODY = 0.34;

/** How far (x, z) is from the nearest solid thing (negative when inside it). */
export function clearance(x: number, z: number): number {
  let best = Infinity;
  for (const s of SOLIDS) {
    let d: number;
    if (s.r !== undefined) d = Math.hypot(x - s.x, z - s.z) - s.r;
    else {
      const dx = Math.abs(x - s.x) - (s.w ?? 0) / 2;
      const dz = Math.abs(z - s.z) - (s.d ?? 0) / 2;
      d = dx > 0 || dz > 0 ? Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) : Math.max(dx, dz);
    }
    if (d < best) best = d;
  }
  return best;
}

/** The deck is raised, so between it and the ground you can only cross at the steps. */
function crossesDeckEdge(ax: number, az: number, bx: number, bz: number): boolean {
  const on = (x: number, z: number) => inBox(x, z, DECK.x0 - 0.05, DECK.x1 + 0.05, DECK.z0 - 0.05, DECK.z1);
  if (on(ax, az) === on(bx, bz)) return false;
  const mid = (ax + bx) / 2;
  return mid < DECK_STEPS.x0 + 0.2 || mid > DECK_STEPS.x1 - 0.2;
}

let open: Uint8Array | null = null;
function grid(): Uint8Array {
  if (open) return open;
  open = new Uint8Array(COLS * ROWS);
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) if (clearance(cx(i), cz(j)) > BODY) open[j * COLS + i] = 1;
  return open;
}
const cx = (i: number) => 12.4 + (i + 0.5) * CELL;
const cz = (j: number) => TERRACE.z0 + (j + 0.5) * CELL;

/** Can you walk straight from a to b? */
function straight(ax: number, az: number, bx: number, bz: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.12));
  let px = ax;
  let pz = az;
  for (let k = 0; k <= n; k++) {
    const x = ax + ((bx - ax) * k) / n;
    const z = az + ((bz - az) * k) / n;
    if (clearance(x, z) < BODY - 0.06 || crossesDeckEdge(px, pz, x, z)) return false;
    px = x;
    pz = z;
  }
  return true;
}

/** The open grid square nearest a point. */
function nearestOpen(x: number, z: number): number {
  const g = grid();
  const i0 = Math.floor((x - 12.4) / CELL);
  const j0 = Math.floor((z - TERRACE.z0) / CELL);
  let best = -1;
  let bestD = Infinity;
  for (let j = Math.max(0, j0 - 5); j <= Math.min(ROWS - 1, j0 + 5); j++) {
    for (let i = Math.max(0, i0 - 5); i <= Math.min(COLS - 1, i0 + 5); i++) {
      if (!g[j * COLS + i] || crossesDeckEdge(x, z, cx(i), cz(j))) continue;
      const d = Math.hypot(cx(i) - x, cz(j) - z);
      if (d < bestD) { bestD = d; best = j * COLS + i; }
    }
  }
  return best;
}

/** The corners from one spot outside to another (empty when it is a straight walk). */
function outsideRoute(ax: number, az: number, bx: number, bz: number): Step[] {
  if (straight(ax, az, bx, bz)) return [];
  const g = grid();
  const start = nearestOpen(ax, az);
  const goal = nearestOpen(bx, bz);
  if (start < 0 || goal < 0) return [];
  const cost = new Float32Array(COLS * ROWS).fill(Infinity);
  const from = new Int32Array(COLS * ROWS).fill(-1);
  const done = new Uint8Array(COLS * ROWS);
  const gi = goal % COLS;
  const gj = (goal - gi) / COLS;
  // a simple binary heap of [estimate, square]
  const heap: Array<[number, number]> = [[0, start]];
  const push = (e: [number, number]) => {
    heap.push(e);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        let m = k;
        for (const c of [2 * k + 1, 2 * k + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  cost[start] = 0;
  while (heap.length) {
    const at = pop()[1];
    if (at === goal) break;
    if (done[at]) continue;
    done[at] = 1;
    const i = at % COLS;
    const j = (at - i) / COLS;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= COLS || nj >= ROWS) continue;
      const to = nj * COLS + ni;
      if (!g[to] || done[to] || (di && dj && (!g[j * COLS + ni] || !g[nj * COLS + i]))) continue;
      if (crossesDeckEdge(cx(i), cz(j), cx(ni), cz(nj))) continue;
      const c = cost[at] + (di && dj ? 1.414 : 1);
      if (c < cost[to]) {
        cost[to] = c;
        from[to] = at;
        push([c + Math.hypot(ni - gi, nj - gj), to]);
      }
    }
  }
  if (start !== goal && from[goal] < 0) return [];
  const path: Step[] = [];
  for (let at = goal; at >= 0; at = from[at]) path.push({ x: cx(at % COLS), z: cz(Math.floor(at / COLS)) });
  path.reverse();
  // keep only the corners that matter
  const out: Step[] = [];
  let hx = ax;
  let hz = az;
  let k = 0;
  while (k < path.length) {
    if (straight(hx, hz, bx, bz)) return out;
    let far = k;
    for (let m = path.length - 1; m > k; m--) if (straight(hx, hz, path[m].x, path[m].z)) { far = m; break; }
    out.push(path[far]);
    hx = path[far].x;
    hz = path[far].z;
    k = far + 1;
  }
  return out;
}

/** From deep inside the club (the games side) to the garden door, round the furniture. */
const CLUB_TO_DOOR: Step[] = [{ x: 0.3, z: 9 }, { x: 2.9, z: 6.8 }, { x: 3.2, z: -0.9 }, { x: 6.5, z: -0.6 }];
const DOOR_TO_LANES: Step[] = [{ x: 0.3, z: 16.9 }, { x: -7.9, z: 16.9 }];
const DOOR_IN: Step = { x: 11, z: 0 };
const DOOR_OUT: Step = { x: 13.3, z: 0 };
const GATE_IN: Step = { x: GATE.x, z: 11 };
const GATE_OUT: Step = { x: GATE.x, z: 12.9 };

/** The corners to walk round from one spot to another (empty when it is a straight walk). */
export function walkRoute(x: number, z: number, tx: number, tz: number): Step[] {
  const inside = x < 12.2;
  const toInside = tx < 12.2;
  if (inside && toInside) return [];
  // beyond the gate there is only the boardwalk to follow
  const far = !inside && inForest(x, z);
  const toFar = !toInside && inForest(tx, tz);
  if (far && toFar) return boardwalkRoute(x, z, tx, tz);
  if (far) return [...boardwalkRoute(x, z, GATE.x, GATE.z), GATE_OUT, GATE_IN, ...walkRoute(GATE_IN.x, GATE_IN.z, tx, tz)];
  // already in the gateway: straight through, no step back first
  if (toFar && z > 10.6 && Math.abs(x - GATE.x) < 0.75) return [GATE_OUT, ...boardwalkRoute(GATE.x, GATE.z, tx, tz)];
  if (toFar) return [...walkRoute(x, z, GATE_IN.x, GATE_IN.z), GATE_IN, GATE_OUT, ...boardwalkRoute(GATE.x, GATE.z, tx, tz)];
  if (!inside && !toInside) return outsideRoute(x, z, tx, tz);
  if (inside) {
    const lead = CLUB_TO_DOOR.filter((_, i) => (z > 9.5 ? true : z > 4.8 ? i > 0 : i > 2 && x < 5));
    return [...lead, DOOR_IN, DOOR_OUT, ...outsideRoute(DOOR_OUT.x, DOOR_OUT.z, tx, tz)];
  }
  const out = [...outsideRoute(x, z, DOOR_OUT.x, DOOR_OUT.z), DOOR_OUT, DOOR_IN];
  if (tz > 4.8) out.push(...[...CLUB_TO_DOOR].reverse());
  if (tz > 14 && tx < -7) out.push(...DOOR_TO_LANES);
  return out;
}

/** What is underfoot outside, for the sound of steps. */
export function underfoot(x: number, z: number): 'stone' | 'grass' | 'wood' {
  if (inForest(x, z)) return 'wood';
  const on = (r: readonly [number, number, number, number]) => inBox(x, z, r[0], r[1], r[2], r[3]);
  if (Object.values(PATHS).some(on) || on(QUIET.floor) || inWishCircle(x, z)) return 'stone';
  if (inBox(x, z, 12, 18.45, 1.45, 8.8) || inBox(x, z, 12, 15.2, -3.2, -1.45)) return 'stone';
  const c = GAME_AREAS.cornhole;
  if (inBox(x, z, DECK.x0, DECK.x1, DECK.z0, DECK.z1) || inBox(x, z, c.x0, c.x1, c.z0, c.z1)) return 'stone';
  return 'grass';
}

/** The strings of bulbs: from (x, y, z) to (x, y, z), and how far they sag. None cross the wish circle. */
export const STRINGS: Array<{ a: [number, number, number]; b: [number, number, number]; sag: number }> = [
  // fanned over the lounge and the path, from the club's eave to the posts
  { a: [12.95, 4.18, -0.9], b: [18.55, 3.5, 2.2], sag: 0.5 },
  { a: [12.95, 4.18, 1.2], b: [18.55, 3.5, 2.2], sag: 0.5 },
  { a: [12.95, 4.18, 3.0], b: [18.55, 3.5, 2.2], sag: 0.5 },
  { a: [12.95, 4.18, 3.9], b: [18.55, 3.5, 8.35], sag: 0.55 },
  { a: [12.95, 4.18, 5.7], b: [18.55, 3.5, 8.35], sag: 0.5 },
  { a: [12.95, 4.18, 7.4], b: [18.55, 3.5, 8.35], sag: 0.5 },
  { a: [12.95, 4.18, 8.4], b: [18.55, 3.5, 2.2], sag: 0.6 },
  { a: [12.95, 4.18, 2.2], b: [18.55, 3.5, 8.35], sag: 0.6 },
  { a: [18.55, 3.5, 2.2], b: [18.55, 3.5, 8.35], sag: 0.5 },
  // from the eave into the big tree, clear of the view to the fire
  { a: [12.95, 4.18, -6.6], b: [20.95, 3.75, -7.1], sag: 0.6 },
  { a: [12.95, 4.18, -3.2], b: [20.95, 3.75, -7.1], sag: 0.6 },
  // along the main path to the gate path
  { a: [18.55, 3.5, 2.2], b: [28.2, 3.5, 1.85], sag: 0.8 },
  { a: [27.6, 3.5, -1.75], b: [28.2, 3.5, 1.85], sag: 0.35 },
  // round the pong lawn
  { a: [13.65, 3.5, -9.75], b: [21.6, 3.5, -10.2], sag: 0.6 },
  { a: [21.6, 3.5, -10.2], b: [21.6, 3.5, -20.55], sag: 0.8 },
  { a: [13.65, 3.5, -20.55], b: [21.6, 3.5, -20.55], sag: 0.6 },
  { a: [13.65, 3.5, -9.75], b: [13.65, 3.5, -20.55], sag: 0.8 },
  // over the cornhole court
  { a: [21.6, 3.5, -10.2], b: [28.55, 3.5, -10.0], sag: 0.5 },
  { a: [21.6, 3.5, -20.55], b: [28.55, 3.5, -10.0], sag: 0.9 },
  { a: [21.6, 3.5, -10.2], b: [28.55, 3.5, -20.55], sag: 0.9 },
  // over the horseshoe pits
  { a: [32.2, 3.5, -8.2], b: [40.45, 3.5, -7.6], sag: 0.6 },
  { a: [40.45, 3.5, -7.6], b: [40.45, 3.5, -20.55], sag: 0.9 },
  { a: [28.55, 3.5, -20.55], b: [40.45, 3.5, -20.55], sag: 0.9 },
  { a: [28.55, 3.5, -10.0], b: [32.2, 3.5, -8.2], sag: 0.35 },
];

/** Points along the path side(s) of a hedge, for its strip of light. */
export function hedgeEdge(h: Box, step: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (h.w > h.d) {
    const side = h.z < 0 ? 1 : -1;
    for (let x = h.x - h.w / 2 + step / 2; x < h.x + h.w / 2; x += step) out.push([x, h.z + side * (h.d / 2 + 0.05)]);
  } else {
    const side = 1;
    for (let z = h.z - h.d / 2 + step / 2; z < h.z + h.d / 2; z += step) out.push([h.x + side * (h.w / 2 + 0.05), z]);
  }
  return out;
}

/** What a tap on the screen touches outside: the ground, or the first solid thing in the way. */
export interface Touch { x: number; z: number; y: number; solid: boolean }

/**
 * Follows a tap from the eye at (ox, oy, oz) along (dx, dy, dz) until it meets
 * something: a bench, a wall, a hedge, a fence, or the ground.
 */
export function touchOutside(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far = 40): Touch | null {
  const STEP = 0.06;
  let past = inForest(ox, oz);
  for (let t = 0.3; t < far; t += STEP) {
    const x = ox + dx * t;
    const y = oy + dy * t;
    const z = oz + dz * t;
    if (!past && z <= TERRACE.z1 && y <= terraceHeightAt(x, z)) return { x, z, y: 0, solid: false };
    if (y > 4.2 && dy > 0) return null;
    // through the gate in either direction, or stopped by the fence beside it
    if ((z > TERRACE.z1) !== past && x > 13) {
      past = z > TERRACE.z1;
      if (Math.abs(x - GATE.x) > GATE.w / 2) return y < TERRACE.fence ? { x, z: TERRACE.z1 + (past ? -0.1 : 0.4), y, solid: true } : null;
    }
    if (past) {
      if (y <= 0.12) return { x, z, y: 0, solid: false };
      continue;
    }
    const beyond = x > TERRACE.x1 || z < TERRACE.z0 || z > TERRACE.z1 || (x < 12.2 && z < -9);
    if (beyond) { if (y < TERRACE.fence) return { x, z, y, solid: true }; continue; }
    if (y > 3) continue;
    for (const s of SOLIDS) {
      if (y > s.h) continue;
      const inside = s.r !== undefined ? Math.hypot(x - s.x, z - s.z) < s.r : Math.abs(x - s.x) < (s.w ?? 0) / 2 && Math.abs(z - s.z) < (s.d ?? 0) / 2;
      if (inside) return { x, z, y, solid: true };
    }
  }
  return null;
}
