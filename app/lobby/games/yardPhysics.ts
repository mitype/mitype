// How a ball, a bag and a horseshoe really move on the terrace: the arc through
// the air, the bounce off a rim, the slide up a board, the clang on the stake.
//
// Everyone works out the same throw from the same few numbers, so only those
// are sent. Pure numbers (no three.js), so the tests can check it all.

import { CORNHOLE_BOARDS, GAME_AREAS, HORSESHOE_PITS, pongCans } from '../gardenLayout';

export type YardKind = 'pong' | 'cornhole' | 'horseshoes';
export const isYard = (kind: string): kind is YardKind => kind === 'pong' || kind === 'cornhole' || kind === 'horseshoes';

const G = 9.81;
const FPS = 60;
/** Numbers kept for each thing in each picture: where it is (3) and how it is turned (a quaternion, 4). */
export const STRIDE = 7;

export type Sound = 'rim' | 'can' | 'in' | 'grass' | 'board' | 'slide' | 'hole' | 'ground' | 'stake' | 'sand' | 'shoe';
export interface Heard { t: number; kind: Sound; v: number }
/** A throw played out: `data` holds `objs` things for each of `count` pictures, 60 a second. */
export interface Sim { data: Float32Array; objs: number; count: number; heard: Heard[] }

/** Where a throw comes down (on the ground plan), and how much it is turned off true (horseshoes). */
export interface TossAim { x: number; z: number; spin: number }

// --- where everything is ----------------------------------------------------------

/** Where players stand, and which way they face (yaw), by seat. */
export const THROW_SPOTS: Record<YardKind, Array<{ x: number; z: number; r: number }>> = {
  // each behind their own cans, facing each other
  pong: [{ x: 16.4, z: GAME_AREAS.pong.z1 + 0.28, r: Math.PI }, { x: 16.4, z: GAME_AREAS.pong.z0 - 0.28, r: 0 }],
  // either side of the front edge of the near board, as the rules have it
  cornhole: [{ x: 24.5, z: -12.0, r: Math.PI }, { x: 26.1, z: -12.0, r: Math.PI }],
  // either side of the near pit
  horseshoes: [{ x: 35.12, z: -9.55, r: Math.PI }, { x: 37.88, z: -9.55, r: Math.PI }],
};
/** Where the hand lets go: to the right, up, and forward of where they stand. Matches throwPose.ts. */
const LET_GO: Record<YardKind, readonly [number, number, number]> = { pong: [0.16, 2.05, 0.3], cornhole: [0.21, 1.12, 0.79], horseshoes: [0.2, 1.32, 0.95] };
/** The top of the arc. */
const APEX: Record<YardKind, number> = { pong: 3.35, cornhole: 2.65, horseshoes: 2.6 };

export function letGo(kind: YardKind, seat: number): [number, number, number] {
  const s = THROW_SPOTS[kind][seat] ?? THROW_SPOTS[kind][0];
  const [right, up, fwd] = LET_GO[kind];
  const fx = Math.sin(s.r); const fz = Math.cos(s.r);
  return [s.x - fz * right + fx * fwd, up, s.z + fx * right + fz * fwd];
}

export const CAN = { rim: 0.278, top: 0.655, tube: 0.015, foot: 0.206, floor: 0.055 } as const;
export const BALL_RADIUS = 0.105;
export const BOARD = { w: 0.305, l: 0.61, tilt: Math.atan2(0.2, 1.2), y: 0.21, hole: 0.38, holeR: 0.078 } as const;
export const BAG = { half: 0.075, thick: 0.045 } as const;
export const SHOE = { a: 0.085, stretch: 1.18, tube: 0.0125, gap: Math.PI * 0.225, stake: 0.014, stakeTop: 0.4 } as const;
/** Close enough to the stake to count (six inches, as in the real rules). */
export const SHOE_NEAR = 0.152;

const CANS = pongCans();
/** The cans a seat throws at: seat 0 the far six, seat 1 the near six. */
export const cansFor = (seat: number) => (seat === 1 ? CANS.slice(6) : CANS.slice(0, 6));
const TARGET_BOARD = CORNHOLE_BOARDS[0];
export const STAKE = HORSESHOE_PITS[0];

/** What each game is aimed at when your turn begins. */
export function firstAim(kind: YardKind, seat: number, standing?: boolean[]): { x: number; z: number } {
  if (kind === 'pong') {
    const cans = cansFor(seat);
    const up = cans.findIndex((_, i) => standing?.[i] ?? true);
    // the point of the triangle first
    const front = standing?.[5] ?? true ? 5 : up;
    return { x: cans[Math.max(0, front)].x, z: cans[Math.max(0, front)].z };
  }
  if (kind === 'cornhole') return { x: TARGET_BOARD.x, z: TARGET_BOARD.z - 0.08 };
  return { x: STAKE.x, z: STAKE.z };
}
/** How far the ring may be moved. */
export function aimLimits(kind: YardKind, seat: number): { x0: number; x1: number; z0: number; z1: number; y: number } {
  if (kind === 'pong') {
    const zs = cansFor(seat).map((c) => c.z);
    return { x0: 15.4, x1: 17.4, z0: Math.min(...zs) - 0.35, z1: Math.max(...zs) + 0.35, y: CAN.top + 0.03 };
  }
  if (kind === 'cornhole') return { x0: TARGET_BOARD.x - 0.6, x1: TARGET_BOARD.x + 0.6, z0: TARGET_BOARD.z - 0.75, z1: TARGET_BOARD.z + 1.1, y: 0.26 };
  return { x0: STAKE.x - 0.8, x1: STAKE.x + 0.8, z0: STAKE.z - 0.8, z1: STAKE.z + 0.9, y: 0.05 };
}

/** How the time you press Throw, and a little luck, change where it goes. `bar`: -1 (soft) to 1 (hard), 0 is the middle of the gold. */
export const GOLD = 0.17;
const SPREAD: Record<YardKind, { power: number; side: number; long: number; turn: number }> = {
  pong: { power: 1.6, side: 0.06, long: 0.06, turn: 0 },
  cornhole: { power: 1.35, side: 0.05, long: 0.07, turn: 0.5 },
  horseshoes: { power: 1.3, side: 0.062, long: 0.15, turn: 0.5 },
};
export function wander(kind: YardKind, seat: number, aim: { x: number; z: number }, bar: number, luck: () => number): TossAim {
  const s = SPREAD[kind];
  const from = letGo(kind, seat);
  const dx = aim.x - from[0]; const dz = aim.z - from[2];
  const d = Math.hypot(dx, dz) || 1;
  const off = Math.sign(bar) * Math.max(0, Math.abs(bar) - GOLD);
  const long = off * s.power + luck() * s.long * (1 + Math.abs(off) * 2);
  const side = luck() * s.side * (1 + Math.abs(off) * 2);
  return { x: aim.x + (dx / d) * long - (dz / d) * side, z: aim.z + (dz / d) * long + (dx / d) * side, spin: luck() * s.turn * (1 + Math.abs(off)) };
}

// --- the arc ----------------------------------------------------------------------

interface Flight { vx: number; vy: number; vz: number; time: number }
/** The speed that carries something from `from`, over the top of the arc, down to height `ty` at (tx, tz). */
export function flight(kind: YardKind, from: readonly number[], tx: number, ty: number, tz: number): Flight {
  const top = Math.max(APEX[kind], from[1] + 0.3, ty + 0.3);
  const vy = Math.sqrt(2 * G * (top - from[1]));
  const time = vy / G + Math.sqrt((2 * (top - ty)) / G);
  return { vx: (tx - from[0]) / time, vy, vz: (tz - from[2]) / time, time };
}

// --- turning things (quaternions as [x, y, z, w]) -----------------------------------

type Q = [number, number, number, number];
export const qMul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qAxis = (x: number, y: number, z: number, angle: number): Q => { const s = Math.sin(angle / 2); return [x * s, y * s, z * s, Math.cos(angle / 2)]; };
function toward(a: Q, b: Q, k: number): Q {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const o: Q = [a[0] + (b[0] * sign - a[0]) * k, a[1] + (b[1] * sign - a[1]) * k, a[2] + (b[2] * sign - a[2]) * k, a[3] + (b[3] * sign - a[3]) * k];
  const l = Math.hypot(...o) || 1;
  return [o[0] / l, o[1] / l, o[2] / l, o[3] / l];
}

class Film {
  private readonly out: number[] = [];
  readonly heard: Heard[] = [];
  count = 0;
  private readonly objs: number;
  constructor(objs: number) { this.objs = objs; }
  put(x: number, y: number, z: number, q: Q) { this.out.push(x, y, z, q[0], q[1], q[2], q[3]); }
  next() { this.count++; }
  hear(t: number, kind: Sound, v: number) {
    const last = this.heard[this.heard.length - 1];
    if (last && last.kind === kind && t - last.t < 0.05) return;
    this.heard.push({ t, kind, v: Math.min(1, v) });
  }
  done(): Sim { return { data: new Float32Array(this.out), objs: this.objs, count: this.count, heard: this.heard }; }
}

// --- trashcan pong ------------------------------------------------------------------

/** Someone standing at the far end: the ball bounces off them, not through them. */
const BODY = { r: 0.24, h: 1.7 };

/** Throws a ball. `standing`: which of the six cans are still there. `someone`: the other player is at the far end. */
export function throwBall(seat: number, aim: TossAim, standing: readonly boolean[], someone: boolean): { sim: Sim; can: number | null } {
  const film = new Film(1);
  const cans = cansFor(seat);
  const from = letGo('pong', seat);
  const f = flight('pong', from, aim.x, CAN.top, aim.z);
  let [x, y, z] = from;
  let { vx, vy, vz } = f;
  const R = BALL_RADIUS;
  const other = someone ? THROW_SPOTS.pong[seat === 1 ? 0 : 1] : null;
  // gentle backspin, as a set shot has
  const flat = Math.hypot(vx, vz) || 1;
  let ax = -vz / flat; let az = vx / flat; let w = 7;
  let q: Q = [0, 0, 0, 1];
  let inside: number | null = null;
  let quiet = 0;
  const sub = 5; const dt = 1 / (FPS * sub);
  // bounce off something in the direction (nx, ny, nz)
  const hit = (nx: number, ny: number, nz: number, keep: number, rub: number, kind: Sound, t: number): boolean => {
    const vn = vx * nx + vy * ny + vz * nz;
    if (vn >= 0) return false;
    if (vn < -0.35) film.hear(t, kind, -vn / 6);
    const j = (1 + (vn < -0.5 ? keep : 0)) * vn;
    vx -= j * nx; vy -= j * ny; vz -= j * nz;
    const left = vx * nx + vy * ny + vz * nz;
    const tx = vx - left * nx; const ty = vy - left * ny; const tz = vz - left * nz;
    vx -= tx * rub; vy -= ty * rub; vz -= tz * rub;
    return true;
  };
  for (let i = 0; i < FPS * sub * 7; i++) {
    const t = i * dt;
    if (i % sub === 0) { film.put(x, y, z, q); film.next(); }
    vy -= G * dt;
    x += vx * dt; y += vy * dt; z += vz * dt;
    q = toward(q, qMul(qAxis(ax, 0, az, w * dt), q), 1);
    if (y < R) {
      y = R;
      if (hit(0, 1, 0, 0.62, 0.22, 'grass', t)) {
        const s = Math.hypot(vx, vz);
        if (s > 0.02) { ax = vz / s; az = -vx / s; w = s / R; }
      }
      const s = Math.hypot(vx, vz);
      // rolling through grass
      if (Math.abs(vy) < 0.4) { const k = Math.max(0, 1 - (1.5 * dt) / Math.max(s, 1e-3)); vx *= k; vz *= k; w = s / R; }
    }
    cans.forEach((c, n) => {
      if (!standing[n]) return;
      const dx = x - c.x; const dz = z - c.z;
      const d = Math.hypot(dx, dz);
      if (d > CAN.rim + R + 0.03 || y > CAN.top + R + 0.03) return;
      const nx = d > 1e-6 ? dx / d : 1; const nz = d > 1e-6 ? dz / d : 0;
      // the rolled rim: the nearest point round the ring
      const gx = d - CAN.rim; const gy = y - CAN.top;
      const g = Math.hypot(gx, gy);
      if (g < R + CAN.tube) {
        const ux = gx / (g || 1); const uy = gy / (g || 1);
        const push = R + CAN.tube - g;
        x += nx * ux * push; z += nz * ux * push; y += uy * push;
        hit(nx * ux, uy, nz * ux, 0.5, 0.05, 'rim', t);
        return;
      }
      if (y > CAN.top) return;
      const wall = CAN.foot + (CAN.rim - CAN.foot) * Math.max(0, y / CAN.top);
      if (d < CAN.rim - 0.02) {
        // inside: rattles about and settles
        if (d + R > wall - 0.01) {
          const push = d + R - (wall - 0.01);
          x -= nx * push; z -= nz * push;
          hit(-nx, 0, -nz, 0.4, 0.08, 'can', t);
        }
        if (y < CAN.floor + R) { y = CAN.floor + R; hit(0, 1, 0, 0.36, 0.2, 'can', t); vx *= 0.985; vz *= 0.985; }
        if (y < CAN.top - R * 1.2 && inside === null) { inside = n; film.hear(t, 'in', 1); }
      } else if (d < wall + R) {
        const push = wall + R - d;
        x += nx * push; z += nz * push;
        hit(nx, 0, nz, 0.45, 0.1, 'can', t);
      }
    });
    if (other && y < BODY.h) {
      const dx = x - other.x; const dz = z - other.z; const d = Math.hypot(dx, dz) || 1;
      if (d < BODY.r + R) { const push = BODY.r + R - d; x += (dx / d) * push; z += (dz / d) * push; hit(dx / d, 0, dz / d, 0.2, 0.3, 'ground', t); }
    }
    // the planting round the lawn stops it
    if (x < 13.75) { x = 13.75; hit(1, 0, 0, 0.1, 0.4, 'grass', t); }
    if (x > 19.9) { x = 19.9; hit(-1, 0, 0, 0.1, 0.4, 'grass', t); }
    if (z < GAME_AREAS.pong.z0 - 3) { z = GAME_AREAS.pong.z0 - 3; hit(0, 0, 1, 0.1, 0.4, 'grass', t); }
    if (z > GAME_AREAS.pong.z1 + 3) { z = GAME_AREAS.pong.z1 + 3; hit(0, 0, -1, 0.1, 0.4, 'grass', t); }
    const slow = Math.hypot(vx, vy, vz) < (inside !== null ? 0.35 : 0.12);
    quiet = slow ? quiet + dt : 0;
    if (quiet > 0.18 && t > 1) break;
  }
  film.put(x, y, z, q); film.next();
  return { sim: film.done(), can: inside };
}

// --- cornhole ----------------------------------------------------------------------

/** A bag at rest. `on`: the board, the ground, or down the hole. */
export interface Bag { seat: number; x: number; z: number; yaw: number; on: 'board' | 'ground' | 'hole'; /** Lying on top of others. */ up: number }
const TILT = Math.sin(BOARD.tilt);
const LEVEL = Math.cos(BOARD.tilt);
/** The hole on the ground plan. */
export const HOLE = { x: TARGET_BOARD.x, z: TARGET_BOARD.z - BOARD.hole * LEVEL };
/** The top of the board over a point (higher toward the hole). */
export const boardTop = (z: number) => BOARD.y + ((TARGET_BOARD.z - z) / LEVEL) * TILT;
const overBoard = (x: number, z: number, by = 0) => Math.abs(x - TARGET_BOARD.x) < BOARD.w + by && Math.abs(z - TARGET_BOARD.z) / LEVEL < BOARD.l + by;

/** Where a resting bag is drawn. */
export function bagPlace(b: Bag): { x: number; y: number; z: number; q: Q } {
  const lift = BAG.thick / 2 + b.up * BAG.thick * 0.8;
  if (b.on === 'board') return { x: b.x, y: boardTop(b.z) + lift, z: b.z, q: qMul(qAxis(1, 0, 0, BOARD.tilt), qAxis(0, 1, 0, b.yaw)) };
  return { x: b.x, y: lift + 0.004, z: b.z, q: qAxis(0, 1, 0, b.yaw) };
}

interface Loose extends Bag { y: number; vx: number; vy: number; vz: number; w: number; q: Q; fly: boolean; still: boolean; over: Set<number> }

/** Throws a bag among the ones already there. All of them can be pushed. */
export function throwBag(seat: number, aim: TossAim, before: readonly Bag[]): { sim: Sim; bags: Bag[] } {
  const film = new Film(before.length + 1);
  const from = letGo('cornhole', seat);
  const f = flight('cornhole', from, aim.x, boardTop(Math.max(TARGET_BOARD.z - 0.6, Math.min(TARGET_BOARD.z + 0.6, aim.z))) + BAG.thick / 2, aim.z);
  const all: Loose[] = before.map((b) => ({ ...b, ...bagPlace(b), vx: 0, vy: 0, vz: 0, w: 0, fly: false, still: true, over: new Set<number>() }));
  const me: Loose = { seat, x: from[0], y: from[1], z: from[2], yaw: aim.spin, on: 'ground', up: 0, vx: f.vx, vy: f.vy, vz: f.vz, w: 9, q: [0, 0, 0, 1], fly: true, still: false, over: new Set() };
  all.push(me);
  const mine = all.length - 1;
  const sub = 5; const dt = 1 / (FPS * sub);
  let quiet = 0;
  for (let i = 0; i < FPS * sub * 6; i++) {
    const t = i * dt;
    if (i % sub === 0) { for (const b of all) film.put(b.x, b.y, b.z, b.q); film.next(); }
    let moving = false;
    all.forEach((b, n) => {
      if (b.still) return;
      moving = true;
      b.yaw += b.w * dt;
      if (b.fly) {
        b.vy -= G * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        // flat as a plate, nose a touch up, settling as it goes
        const lean = 0.16 * Math.cos(Math.min(1, t / f.time) * Math.PI * 0.9);
        if (b.on !== 'hole') b.q = toward(b.q, qMul(qAxis(1, 0, 0, lean), qAxis(0, 1, 0, b.yaw)), n === mine && t < 0.02 ? 1 : 0.2);
        else b.q = toward(b.q, qMul(qAxis(1, 0, 0, 0.9), qAxis(0, 1, 0, b.yaw)), 0.05);
        const under = b.on !== 'hole' && overBoard(b.x, b.z);
        // already below the top: it has met the front or side of the board
        if (under && b.y - BAG.thick / 2 <= boardTop(b.z) && b.y > boardTop(b.z) - 0.09) {
          // straight in, touching nothing but the rim
          if (Math.hypot(b.x - HOLE.x, b.z - HOLE.z) < BOARD.holeR * 0.8) {
            b.on = 'hole'; b.vx = 0; b.vz = -0.15; b.vy *= 0.4; b.w *= 0.4; b.x = HOLE.x; b.z = HOLE.z;
            film.hear(t, 'hole', 1);
            return;
          }
          b.over = new Set(all.flatMap((o, k) => (k !== n && o.on === 'board' && !o.fly && Math.hypot(o.x - b.x, o.z - b.z) < BAG.half * 1.25 ? [k] : [])));
          b.up = b.over.size ? Math.max(...[...b.over].map((k) => all[k].up)) + 1 : 0;
          b.on = 'board'; b.fly = false;
          film.hear(t, 'board', Math.abs(b.vy) / 7);
          b.vx *= 0.34; b.vz *= 0.34; b.vy = 0; b.w *= 0.25;
        } else if (b.y < BAG.thick / 2) {
          b.y = BAG.thick / 2;
          if (b.on === 'hole') { b.still = true; b.vx = b.vy = b.vz = b.w = 0; film.hear(t, 'ground', 0.25); return; }
          b.on = 'ground'; b.fly = false; b.up = 0;
          film.hear(t, 'ground', Math.abs(b.vy) / 7);
          b.vx *= 0.25; b.vz *= 0.25; b.w *= 0.2;
        } else if (under && b.y < boardTop(b.z) && b.on !== 'hole') { b.vx *= 0.2; b.vz *= -0.1; b.z = TARGET_BOARD.z + Math.sign(b.z - TARGET_BOARD.z || 1) * (BOARD.l * LEVEL + 0.09); }
        return;
      }
      // sliding
      const s = Math.hypot(b.vx, b.vz);
      const drag = (b.on === 'board' ? (b.up ? 0.62 : 0.4) : 0.95) * G * dt;
      if (b.on === 'board') b.vz += G * TILT * LEVEL * dt * (s > 0.03 ? 1 : 0);
      const k = s > drag ? 1 - drag / s : 0;
      b.vx *= k; b.vz *= k; b.w *= 1 - 6 * dt;
      b.x += b.vx * dt; b.z += b.vz * dt;
      if (b.on === 'board') {
        b.y += (boardTop(b.z) + BAG.thick / 2 + b.up * BAG.thick * 0.8 - b.y) * 0.25;
        b.q = toward(b.q, qMul(qAxis(1, 0, 0, BOARD.tilt), qAxis(0, 1, 0, b.yaw)), 0.12);
        const h = Math.hypot(b.x - HOLE.x, b.z - HOLE.z);
        if (h < BOARD.holeR * 0.92 && s < 1.75) {
          b.on = 'hole'; b.fly = true; b.up = 0; b.vy = -0.4; b.vx = (HOLE.x - b.x) * 3; b.vz = (HOLE.z - b.z) * 3 - 0.1;
          film.hear(t, 'hole', 0.9);
          return;
        }
        if (h < BOARD.holeR * 1.35 && s < 1.4) { b.vx += ((HOLE.x - b.x) / (h || 1)) * 2.4 * dt; b.vz += ((HOLE.z - b.z) / (h || 1)) * 2.4 * dt; }
        if (!overBoard(b.x, b.z, 0.012)) { b.fly = true; b.on = 'ground'; b.up = 0; b.vy = 0; return; }
      } else {
        b.y += (BAG.thick / 2 + 0.004 + b.up * BAG.thick * 0.8 - b.y) * 0.3;
        b.q = toward(b.q, qAxis(0, 1, 0, b.yaw), 0.15);
      }
      if (Math.hypot(b.vx, b.vz) < 0.02 && k === 0) { b.still = true; b.vx = b.vz = b.w = 0; }
    });
    // bags shove each other along
    for (let a = 0; a < all.length; a++) for (let c = a + 1; c < all.length; c++) {
      const p = all[a]; const o = all[c];
      if (p.fly || o.fly || p.on === 'hole' || p.on !== o.on || p.over.has(c) || o.over.has(a) || (p.still && o.still)) continue;
      const dx = o.x - p.x; const dz = o.z - p.z; const d = Math.hypot(dx, dz) || 1e-6;
      const gap = BAG.half * 1.86 - d;
      if (gap <= 0) continue;
      const nx = dx / d; const nz = dz / d;
      const v = (o.vx - p.vx) * nx + (o.vz - p.vz) * nz;
      p.x -= nx * gap * 0.5; p.z -= nz * gap * 0.5; o.x += nx * gap * 0.5; o.z += nz * gap * 0.5;
      if (v < 0) { const j = -v * 0.55; p.vx -= nx * j; p.vz -= nz * j; o.vx += nx * j; o.vz += nz * j; if (v < -0.4) film.hear(t, 'slide', -v / 3); }
      p.still = false; o.still = false;
    }
    quiet = moving ? 0 : quiet + dt;
    if (quiet > 0.12) break;
  }
  for (const b of all) { if (!b.fly && b.on !== 'hole') { const p = bagPlace(b); film.put(p.x, p.y, p.z, p.q); } else film.put(b.x, b.y, b.z, b.q); }
  film.next();
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return { sim: film.done(), bags: all.map((b) => ({ seat: b.seat, x: r3(b.x), z: r3(b.z), yaw: r3(b.yaw % (Math.PI * 2)), on: b.on, up: b.up })) };
}

// --- horseshoes ---------------------------------------------------------------------

/** A shoe at rest: its middle, and the way its open end points (yaw). */
export interface Shoe { seat: number; x: number; z: number; yaw: number; up: number }
const POINTS = Array.from({ length: 19 }, (_, i) => {
  const a = -SHOE.gap + ((Math.PI + SHOE.gap * 2) * i) / 18;
  return [SHOE.a * Math.cos(a), -SHOE.a * SHOE.stretch * Math.sin(a)] as const;
});
const HIT = SHOE.stake + SHOE.tube;

/** How far a shoe is from the stake (0 when touching). */
export function shoeGap(s: { x: number; z: number; yaw: number }): number {
  const c = Math.cos(s.yaw); const n = Math.sin(s.yaw);
  let best = Infinity;
  for (const [px, pz] of POINTS) best = Math.min(best, Math.hypot(s.x + px * c + pz * n - STAKE.x, s.z - px * n + pz * c - STAKE.z));
  return Math.max(0, best - HIT);
}
/** A ringer: the stake stands inside the shoe, behind a line across its two tips. */
export function isRinger(s: { x: number; z: number; yaw: number }): boolean {
  const dx = STAKE.x - s.x; const dz = STAKE.z - s.z;
  const c = Math.cos(s.yaw); const n = Math.sin(s.yaw);
  const lx = dx * c - dz * n; const lz = dx * n + dz * c;
  const tips = SHOE.a * SHOE.stretch * Math.sin(SHOE.gap);
  return lz < tips && (lx / SHOE.a) ** 2 + (lz / (SHOE.a * SHOE.stretch)) ** 2 < 1;
}
export function shoePlace(s: Shoe): { x: number; y: number; z: number; q: Q } {
  return { x: s.x, y: 0.024 + s.up * 0.022, z: s.z, q: qAxis(0, 1, 0, s.yaw) };
}

/** Pitches a shoe: one and a quarter turns in the air, landing open end first. */
export function throwShoe(seat: number, aim: TossAim, before: readonly Shoe[]): { sim: Sim; shoes: Shoe[]; ringer: boolean } {
  const film = new Film(1);
  const from = letGo('horseshoes', seat);
  const d = Math.hypot(aim.x - from[0], aim.z - from[2]) || 1;
  const fx = (aim.x - from[0]) / d; const fz = (aim.z - from[2]) / d;
  // it meets the stake on its way down, so it is sent a hand's width past it
  const f = flight('horseshoes', from, aim.x + fx * 0.13, 0.024, aim.z + fz * 0.13);
  let [x, y, z] = from;
  let { vx, vy, vz } = f;
  let w = (-1.25 * Math.PI * 2) / f.time;
  let yaw = Math.atan2(fx, fz) + aim.spin - w * f.time;
  let down = false; let caught = false; let quiet = 0;
  const sub = 10; const dt = 1 / (FPS * sub);
  const inertia = 0.0062;
  for (let i = 0; i < FPS * sub * 5; i++) {
    const t = i * dt;
    if (i % sub === 0) {
      // nose a touch up, with a slow wobble, flat by the time it is down
      const k = down ? 0 : Math.max(0, 1 - t / f.time);
      const lean = 0.2 * k + (down ? 0 : 0.05 * Math.sin(t * 11));
      film.put(x, y, z, qMul(qAxis(-fz, 0, fx, lean), qAxis(0, 1, 0, yaw)));
      film.next();
    }
    if (!down) { vy -= G * dt; y += vy * dt; }
    x += vx * dt; z += vz * dt; yaw += w * dt;
    if (!down && y < 0.024) {
      y = 0.024; down = true;
      const pit = Math.abs(x - STAKE.x) < 0.95 && Math.abs(z - STAKE.z) < 0.95;
      film.hear(t, pit ? 'sand' : 'grass', Math.abs(vy) / 8);
      const keep = pit ? 0.17 : 0.26;
      vx *= keep; vz *= keep; w *= 0.25; vy = 0;
    }
    if (down) {
      const s = Math.hypot(vx, vz); const drag = 7.5 * dt; const k = s > drag ? 1 - drag / s : 0;
      vx *= k; vz *= k; w *= 1 - 9 * dt;
      quiet = s < 0.03 && Math.abs(w) < 0.4 ? quiet + dt : 0;
      if (quiet > 0.1) break;
    }
    if (y > SHOE.stakeTop) continue;
    // iron on iron
    const c = Math.cos(yaw); const n = Math.sin(yaw);
    for (const [px, pz] of POINTS) {
      const rx = px * c + pz * n; const rz = -px * n + pz * c;
      const ox = x + rx - STAKE.x; const oz = z + rz - STAKE.z;
      const g = Math.hypot(ox, oz);
      if (g >= HIT || g < 1e-7) continue;
      const nx = ox / g; const nz = oz / g;
      x += nx * (HIT - g); z += nz * (HIT - g);
      // the speed of that point of the shoe (turning about the upright: v = w x r)
      const pvx = vx + w * rz; const pvz = vz - w * rx;
      const vn = pvx * nx + pvz * nz;
      if (vn >= 0) continue;
      const arm = rz * nx - rx * nz;
      const j = (-(1 + 0.16) * vn) / (1 + (arm * arm) / inertia);
      vx += j * nx; vz += j * nz; w += (arm * j) / inertia;
      w = Math.max(-26, Math.min(26, w)) * 0.8;
      if (vn < -0.5) film.hear(t, 'stake', -vn / 6);
      caught = true;
      break;
    }
  }
  if (caught) { vx = 0; vz = 0; }
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const up = before.filter((b) => Math.hypot(b.x - x, b.z - z) < 0.15).length;
  const me: Shoe = { seat, x: r3(x), z: r3(z), yaw: r3(yaw % (Math.PI * 2)), up };
  const rest = shoePlace(me);
  film.put(rest.x, rest.y, rest.z, rest.q); film.next();
  return { sim: film.done(), shoes: [...before, me], ringer: isRinger(me) };
}

