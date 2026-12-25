// The glowing forest, as plain numbers: the lagoon, the waterfalls and the
// shape of the land round the boardwalk and the river (forestPath.ts).
// Pure maths, so it can be tested without a browser.

import { seededRandom } from './lobbyMath';
import { DOCK, RIVER_LINE, WATER_Y, walkDistance } from './forestPath';

export { RIVER_LINE, UNDERPASSES, WALK_LENGTH, WALK_LINE, WALK_WIDTH, WATER_Y, DOCK, deckHeight, walkAt, walkDistance, wonder } from './forestPath';

export interface Fall { x: number; z: number; /** The way the water faces (radians, 0 is +z). */ r: number; w: number; h: number; hue: number }

/** Where the forest is. */
export const FOREST = { x0: -6, x1: 122, z0: 12, z1: 134 } as const;
export const ISLAND = { x: 81, z: 96, r: 7.5 } as const;
export const LAGOON = { x: 44, z: 46.5, rx: 11.5, rz: 8.6 } as const;
export const FALLS: Fall[] = [
  { x: 57.2, z: 44.6, r: -Math.PI / 2 - 0.12, w: 4.6, h: 9.5, hue: 0 },
  { x: 17.8, z: 101.5, r: Math.PI / 2 - 0.2, w: 4, h: 8, hue: 0.4 },
  { x: 108.6, z: 95.5, r: -Math.PI / 2 - 0.1, w: 5, h: 10, hue: 0 },
  { x: 62.5, z: 118.5, r: Math.PI + 0.25, w: 3.4, h: 7, hue: 1 },
];
/** Where each fall lands, and the stream that carries its water on to the river or the lagoon: a line, wide at the fall. */
const STREAMS = FALLS.map((f) => {
  const a = { x: f.x + Math.sin(f.r) * 1.3, z: f.z + Math.cos(f.r) * 1.3 };
  let b: { x: number; z: number } = { x: LAGOON.x, z: LAGOON.z }; let best = Math.hypot(a.x - b.x, a.z - b.z) - LAGOON.rz;
  for (const p of RIVER_LINE) { const d = Math.hypot(p.x - a.x, p.z - a.z) - p.w; if (d < best) { best = d; b = { x: p.x, z: p.z }; } }
  return { a, b, pool: f.w * 0.62 + 0.5, out: 1.0 };
});
function stream(x: number, z: number): number {
  let best = Infinity;
  for (const s of STREAMS) {
    const vx = s.b.x - s.a.x; const vz = s.b.z - s.a.z; const l2 = vx * vx + vz * vz;
    const k = Math.min(1, Math.max(0, ((x - s.a.x) * vx + (z - s.a.z) * vz) / l2));
    // it wanders a little on the way
    const bend = Math.sin(k * 6.283) * 0.7; const l = Math.sqrt(l2);
    const px = s.a.x + vx * k - (vz / l) * bend; const pz = s.a.z + vz * k + (vx / l) * bend;
    const near = Math.min(1, (k * l) / 3.2);
    best = Math.min(best, Math.hypot(px - x, pz - z) - (s.pool + (s.out - s.pool) * near * near * (3 - 2 * near)));
  }
  return best;
}
/** The club and the terrace stand here: nothing of the forest grows in it. */
export const taken = (x: number, z: number) => (x < 14.5 && z < 24) || z < 12.6;

// smooth random hills
const GRID = (() => { const r = seededRandom(4401); return Float32Array.from({ length: 64 * 64 }, () => r()); })();
export function hills(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const u = x - xi;
  const v = z - zi;
  const a = u * u * (3 - 2 * u);
  const b = v * v * (3 - 2 * v);
  const g = (i: number, j: number) => GRID[((zi + j) & 63) * 64 + ((xi + i) & 63)];
  return (g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b;
}

/** Metres from the water's edge: negative out on the water. */
export function shore(x: number, z: number): number {
  let best = Infinity;
  for (const p of RIVER_LINE) {
    const d = Math.hypot(p.x - x, p.z - z) - p.w;
    if (d < best) best = d;
  }
  const ex = (x - LAGOON.x) / LAGOON.rx;
  const ez = (z - LAGOON.z) / LAGOON.rz;
  const e = Math.hypot(ex, ez);
  best = Math.min(best, (e - 1) * Math.min(LAGOON.rx, LAGOON.rz));
  best = Math.min(best, stream(x, z));
  // the landing: always deep enough for the canoes
  const hx = Math.max(0, Math.abs(x - (DOCK.x0 + DOCK.x1) / 2) - (DOCK.x1 - DOCK.x0) / 2 + 0.6);
  const hz = Math.max(0, Math.abs(z - 91.4) - 0.9);
  best = Math.min(best, Math.hypot(hx, hz) - 2.6);
  // a wandering edge, never a clean curve
  return best + (hills(x * 0.34 + 3, z * 0.34) - 0.5) * 2.2 + (hills(x * 1.1, z * 1.1 + 9) - 0.5) * 0.7;
}

const step = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Height of the ground (the bed, where there is water). */
export function land(x: number, z: number): number {
  if (taken(x, z)) return -0.4;
  const w = shore(x, z);
  if (w < 0) return WATER_Y - 0.03 - 1.15 * step(0, -3.6, w) - 0.12 * hills(x * 0.9, z * 0.9);
  const { d } = walkDistance(x, z);
  const bank = WATER_Y - 0.03 + 0.42 * step(0, 1.3, w);
  const rise = step(2.4, 11, d) * step(0.4, 6, w);
  let h = bank + 0.16 * hills(x * 0.8, z * 0.8) * step(0.3, 2, w) + rise * (0.35 + 1.9 * hills(x * 0.13 + 5, z * 0.13 + 2));
  // the ground beside the boardwalk stays just under it
  h = h + (Math.min(h, -0.08) - h) * (1 - step(1.5, 3.4, d));
  // and well under the dock
  const under = Math.max(Math.abs(x - (DOCK.x0 + DOCK.x1) / 2) - (DOCK.x1 - DOCK.x0) / 2, Math.abs(z - (DOCK.z0 + DOCK.z1) / 2) - (DOCK.z1 - DOCK.z0) / 2);
  h = h + (Math.min(h, -0.22) - h) * (1 - step(0.4, 2.4, under));
  return h;
}

