// Where people can go beyond the garden gate: the boardwalk, the dock and the
// river the canoes follow. Plain numbers and maths, with nothing imported, so
// the walking code, the network code and the tests can all use it cheaply.

export interface P2 { x: number; z: number }

export const WATER_Y = -0.34;
export const WALK_WIDTH = 2.3;

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The boardwalk leaves the terrace gate and sweeps left and right to the dock. */
const WALK: number[][] = [
  [30.15, 11.9], [30.2, 15.5], [32.8, 22], [32.4, 29.5], [25.8, 34.6], [22.6, 41.5],
  [27, 48.4], [35.4, 50], [41, 55.6], [38.6, 63.4], [30.6, 66.8], [26.6, 73.6], [29.4, 81], [31.2, 87.2],
];
/** The river: a loop of bends and widths. x, z, half width. */
const RIVER: number[][] = [
  [35, 92, 3.8], [45, 96.5, 3.2], [57, 94, 4.4], [67, 85.5, 3.1], [79, 78, 3.6], [93, 80, 4.8], [103, 90, 3.6], [102, 103, 3.2],
  [91, 112, 4.4], [77, 114, 3.0], [66, 108.5, 3.4], [54, 112, 4.6], [42, 113, 3.2], [31.5, 106, 4.4], [28.5, 97, 4.0],
];
/** The landing at the end of the walk. */
export const DOCK = { x0: 26.6, x1: 38.4, z0: 86.4, z1: 89.6, y: 0.02 } as const;

function spline(pts: readonly number[][], closed: boolean, per: number): number[][] {
  const n = pts.length;
  const out: number[][] = [];
  const at = (i: number) => pts[closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i))];
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
    }
  }
  if (!closed) out.push([...pts[n - 1]]);
  return out;
}

export interface WalkPoint { x: number; z: number; /** Distance from the gate (metres). */ s: number; /** Direction of travel. */ dx: number; dz: number }

const EVERY = 0.25;
/** The boardwalk, sampled evenly every 0.25 m. */
export const WALK_LINE: WalkPoint[] = (() => {
  const raw = spline(WALK, false, 60);
  const out: WalkPoint[] = [];
  let s = 0;
  let next = 0;
  for (let i = 1; i < raw.length; i++) {
    const [ax, az] = raw[i - 1];
    const [bx, bz] = raw[i];
    const l = Math.hypot(bx - ax, bz - az);
    while (next <= s + l) {
      const t = (next - s) / l;
      out.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, s: next, dx: (bx - ax) / l, dz: (bz - az) / l });
      next += EVERY;
    }
    s += l;
  }
  return out;
})();
export const WALK_LENGTH = WALK_LINE[WALK_LINE.length - 1].s;
export function walkAt(s: number): WalkPoint {
  return WALK_LINE[Math.min(WALK_LINE.length - 1, Math.max(0, Math.round(s / EVERY)))];
}
/** How far (x, z) is from the middle of the boardwalk, and how far along that is. */
export function walkDistance(x: number, z: number): { d: number; s: number } {
  let best = Infinity;
  let s = 0;
  for (let i = 0; i < WALK_LINE.length; i += 3) {
    const p = WALK_LINE[i];
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) { best = d; s = p.s; }
  }
  return { d: Math.sqrt(best), s };
}
/** Top of the boardwalk `s` metres from the gate: level at the gate, a gentle rise over the lagoon. */
export function deckHeight(s: number): number {
  return 0.02 + 0.14 * smooth(2, 12, s) * (1 - smooth(WALK_LENGTH - 10, WALK_LENGTH - 2, s)) + 0.16 * smooth(38, 48, s) * (1 - smooth(60, 70, s));
}
/** 0 in the ordinary garden, 1 deep in the glowing forest. The change starts after about 20 steps. */
export function wonder(s: number): number {
  return smooth(13, 36, s);
}

/** Through the gate, or beyond it (only true outside: the club's own rooms never count). */
export function inForest(x: number, z: number): boolean {
  return x > 13 && z > 12;
}
const onDock = (x: number, z: number) => x >= DOCK.x0 && x <= DOCK.x1 && z >= DOCK.z0 && z <= DOCK.z1;

/** Height of the boards underfoot. */
export function forestFloor(x: number, z: number): number {
  return onDock(x, z) ? DOCK.y : deckHeight(walkDistance(x, z).s);
}

/** The nearest place someone can stand beyond the gate, `margin` in from the edges. */
export function clampForest(x: number, z: number, margin = 0): [number, number] {
  const half = WALK_WIDTH / 2 - 0.12 - margin;
  let best: [number, number] = [x, z];
  let bestD = Infinity;
  for (let i = 0; i < WALK_LINE.length; i++) {
    const p = WALK_LINE[i];
    const ox = x - p.x;
    const oz = z - p.z;
    const d = Math.hypot(ox, oz);
    if (d >= bestD) continue;
    bestD = d;
    const k = d > half ? half / d : 1;
    best = [p.x + ox * k, p.z + oz * k];
  }
  const gap = Math.hypot(best[0] - x, best[1] - z);
  const m = 0.15 + margin;
  const dock: [number, number] = [Math.min(DOCK.x1 - m, Math.max(DOCK.x0 + m, x)), Math.min(DOCK.z1 - m, Math.max(DOCK.z0 + m, z))];
  return Math.hypot(dock[0] - x, dock[1] - z) < gap ? dock : best;
}

/** The corners to follow along the boardwalk from one spot to another. */
export function boardwalkRoute(x: number, z: number, tx: number, tz: number): P2[] {
  const a = walkDistance(x, z).s;
  const b = walkDistance(tx, tz).s;
  const way = Math.sign(b - a);
  const out: P2[] = [];
  for (let s = a + way * 1.5; way * (b - s) > 1; s += way * 1.5) { const p = walkAt(s); out.push({ x: p.x, z: p.z }); }
  return out;
}

// --- the river ----------------------------------------------------------------

export interface RiverPoint { x: number; z: number; /** Half width. */ w: number; dx: number; dz: number }
export const RIVER_LINE: RiverPoint[] = (() => {
  const raw = spline(RIVER, true, 14);
  return raw.map(([x, z, w], i) => {
    const [nx, nz] = raw[(i + 1) % raw.length];
    const l = Math.hypot(nx - x, nz - z) || 1;
    return { x, z, w, dx: (nx - x) / l, dz: (nz - z) / l };
  });
})();

/** What the canoes pass under, as places along RIVER_LINE. */
export const UNDERPASSES = [
  { kind: 'arch', from: 41, to: 45 },
  { kind: 'cave', from: 96, to: 110 },
  { kind: 'roots', from: 124, to: 134 },
] as const;

// --- the canoes ------------------------------------------------------------------

export interface CanoeSlot { id: number; seats: 2 | 4; length: number; x: number; z: number }
/** Two canoes wait at the dock: one for two people, one for four. */
export const CANOES: readonly CanoeSlot[] = [
  { id: 0, seats: 2, length: 4.6, x: 29.35, z: 90.55 },
  { id: 1, seats: 4, length: 6.2, x: 35.35, z: 90.6 },
];
export const CANOE_SPEED = 1.55;
const RAMP = 5;

export interface TrackPoint { x: number; z: number; /** Canoe heading: it points along (cos, sin) of this. */ a: number }
interface Track { pts: TrackPoint[]; length: number }
const TRACK_STEP = 0.5;
const tracks: Track[] = [];
/** How far out from its place a returning canoe stops, so it never touches the one waiting there. */
export const ALONGSIDE = 1.5;
/** The same line, with a point every `step` metres. */
function evenly(l: readonly P2[], step: number): P2[] {
  const out: P2[] = [l[0]];
  let carry = 0;
  for (let i = 1; i < l.length; i++) {
    const d = Math.hypot(l[i].x - l[i - 1].x, l[i].z - l[i - 1].z);
    let q = step - carry;
    while (q <= d) { const t = q / d; out.push({ x: l[i - 1].x + (l[i].x - l[i - 1].x) * t, z: l[i - 1].z + (l[i].z - l[i - 1].z) * t }); q += step; }
    carry = d - (q - step);
  }
  out.push(l[l.length - 1]);
  return out;
}
/** A canoe's way round: out from its place at the dock, along the middle of the river, and back alongside. */
export function canoeTrack(slot: number): Track {
  if (tracks[slot]) return tracks[slot];
  const c = CANOES[slot];
  // the river from beside the slot, all the way round
  const n = RIVER_LINE.length;
  let from = 0;
  let bestD = Infinity;
  RIVER_LINE.forEach((p, i) => { const d = Math.hypot(p.x - c.x, p.z - c.z - 1.5); if (d < bestD) { bestD = d; from = i; } });
  const mid: P2[] = [];
  for (let i = 0; i <= n; i++) mid.push(RIVER_LINE[(from + i) % n]);
  const even = evenly(mid, TRACK_STEP);
  const homeward = (even.length - 1) * TRACK_STEP;
  // the river's middle is a little close to the other canoe as it leaves: keep to the far side until past both
  const wide = (x: number) => smooth(24, 28, x) * (1 - smooth(41, 47, x)) * 0.75;
  const out: P2[] = even.map((p, i) => ({ x: p.x, z: p.z + (p.z < 96 && i * TRACK_STEP < 20 ? wide(p.x) : 0) }));
  // the way home: round the last bend in one sweep, level with the dock, then eased in sideways,
  // clear of the canoe waiting there and of one that came home before it
  const turnIn = out.findIndex((p, i) => i * TRACK_STEP > homeward - 40 && p.z < (slot ? 106 : 105));
  const way = out.slice(0, turnIn + 1);
  const SLIDE = slot ? 3.4 : 0.6;
  const p0 = out[turnIn]; const d0 = { x: p0.x - out[turnIn - 1].x, z: p0.z - out[turnIn - 1].z }; const dl = Math.hypot(d0.x, d0.z);
  const p3 = { x: c.x - SLIDE, z: c.z + ALONGSIDE + 1.9 };
  const [h0, h1] = slot ? [7, 3] : [6, 3];
  const home: P2[] = [];
  for (let i = 1; i <= 30; i++) {
    const u = i / 30; const v = 1 - u;
    const [k0, k1, k2, k3] = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
    home.push({ x: k0 * p0.x + k1 * (p0.x + (d0.x / dl) * h0) + k2 * (p3.x - h1) + k3 * p3.x, z: k0 * p0.z + k1 * (p0.z + (d0.z / dl) * h0) + k2 * p3.z + k3 * p3.z });
  }
  // pushed off sideways first, so it swings clear of the canoe in front before it glides forward
  const push: P2[] = [];
  const PUSH = 26;
  for (let i = 0; i <= PUSH; i++) { const u = i / PUSH; push.push({ x: c.x + 2.6 * Math.pow(u, 3.2), z: c.z + 1.95 * (1 - Math.pow(1 - u, 2.2)) }); }
  const from2 = way.findIndex((p) => p.x > push[PUSH].x + 4);
  const a0 = push[PUSH]; const b0 = way[from2];
  for (let i = 1; i < 10; i++) { const u = i / 10; const k = smooth(0, 1, u); push.push({ x: a0.x + (b0.x - a0.x) * u, z: a0.z + (b0.z - a0.z) * k }); }
  const dock: P2[] = [];
  for (let i = 1; i <= PUSH; i++) { const w = 1 - i / PUSH; dock.push({ x: c.x - SLIDE * Math.pow(w, 2.3), z: c.z + ALONGSIDE + 1.9 * (1 - Math.pow(1 - w, 2.3)) }); }
  const line = evenly([...push, ...way.slice(from2), ...home, ...dock], TRACK_STEP / 2);
  const total = (line.length - 1) * (TRACK_STEP / 2);
  const pts = line.map((p, i) => {
    const a = line[Math.max(0, i - 11)];
    const b = line[Math.min(line.length - 1, i + 11)];
    return { x: p.x, z: p.z, a: Math.atan2(b.z - a.z, b.x - a.x) };
  });
  // moored square to the dock at both ends, bow swinging out only a little as it is pushed off
  pts.forEach((p, i) => {
    const s = i * (TRACK_STEP / 2);
    const k = Math.max(1 - smooth(1.6, 6.5, s), smooth(total - 9.5, total - 1, s));
    p.a = Math.atan2(Math.sin(p.a) * (1 - k), Math.cos(p.a) * (1 - k) + k);
  });
  tracks[slot] = { pts, length: total };
  return tracks[slot];
}

/** Metres travelled `sec` seconds into a ride: easing away from the dock and back to it. */
export function rideDistance(slot: number, sec: number): number {
  const L = canoeTrack(slot).length;
  const t = Math.min(rideSeconds(slot), Math.max(0, sec));
  const ramp = (q: number) => (q < RAMP ? (CANOE_SPEED * q * q) / (2 * RAMP) : CANOE_SPEED * (q - RAMP / 2));
  const half = rideSeconds(slot) / 2;
  return t <= half ? ramp(t) : L - ramp(rideSeconds(slot) - t);
}
/** How long a ride takes. */
export function rideSeconds(slot: number): number {
  return canoeTrack(slot).length / CANOE_SPEED + RAMP;
}

/** Where a canoe is `sec` seconds into its ride. Before 0 it is moored in its place. */
export function canoeAt(slot: number, sec: number): TrackPoint {
  const { pts } = canoeTrack(slot);
  const f = Math.min(pts.length - 1.001, Math.max(0, rideDistance(slot, sec) / (TRACK_STEP / 2)));
  const i = Math.floor(f);
  const k = f - i;
  const a = pts[i];
  const b = pts[i + 1];
  const turn = Math.atan2(Math.sin(b.a - a.a), Math.cos(b.a - a.a));
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, a: a.a + turn * k };
}

/** How far along the canoe each seat is (metres from the middle, front seats first). */
export function seatOffset(slot: number, seat: number): number {
  const c = CANOES[slot];
  return ((c.seats - 1 - seat + 0.5) / c.seats - 0.5) * c.length * 0.66;
}
/** Height of the cushions over the water. */
export const CANOE_SEAT = 0.30;

export interface SeatSpot { x: number; z: number; /** Body facing (towards (sin r, cos r)). */ r: number }
export function canoeSeat(at: TrackPoint, slot: number, seat: number): SeatSpot {
  const o = seatOffset(slot, seat);
  return { x: at.x + Math.cos(at.a) * o, z: at.z + Math.sin(at.a) * o, r: Math.PI / 2 - at.a };
}

/** Sitting in a canoe (or out on the river), going by position alone. */
export function inCanoe(x: number, z: number): boolean {
  if (!inForest(x, z) || onDock(x, z)) return false;
  if (z < 72 && x < 50) return false;
  const [cx, cz] = clampForest(x, z, 0);
  return Math.hypot(cx - x, cz - z) > 0.45;
}
/** Two people in canoes: are they in the same one? The two moored canoes are told apart by their places. */
export function sameCanoe(ax: number, az: number, bx: number, bz: number): boolean {
  const moored = (x: number, z: number) => (z < 91.2 && x > 26 && x < 40 ? (x < 32.4 ? 0 : 1) : -1);
  const a = moored(ax, az);
  const b = moored(bx, bz);
  if (a >= 0 && b >= 0) return a === b;
  return Math.hypot(ax - bx, az - bz) < 4.4;
}

/** The nearest point a canoe seat could be at (keeps poses from the network on the river). */
export function clampRiver(x: number, z: number): [number, number] {
  let best: RiverPoint = RIVER_LINE[0];
  let d = Infinity;
  for (const p of RIVER_LINE) { const q = Math.hypot(p.x - x, p.z - z); if (q < d) { d = q; best = p; } }
  if (d <= best.w + 0.5) return [x, z];
  const k = (best.w + 0.5) / d;
  return [best.x + (x - best.x) * k, best.z + (z - best.z) * k];
}

/** Keeps anyone beyond the gate on the boards or on the river, whichever is nearer. */
export function clampBeyond(x: number, z: number, margin = 0): [number, number] {
  const w = clampForest(x, z, margin);
  const dw = Math.hypot(w[0] - x, w[1] - z);
  if (dw < 0.05 || margin > 0) return w;
  const r = clampRiver(x, z);
  return Math.hypot(r[0] - x, r[1] - z) < dw ? r : w;
}
