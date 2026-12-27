// Pure helpers for the lobby (/lobby), so the tests in tests/lobby.test.mjs
// can load this file directly with Node.

import { clampBeyond, inForest } from './forestPath';

/**
 * The club. Metres. x runs left to right, z from the screen wall (back) to
 * the doorway (front). The club itself fills z -9 to 9; the games wing
 * (bowling, pool, darts, chess and checkers) runs from 9 to the door at 21.
 */
export const ROOM = {
  halfWidth: 12,       // side walls at x = -12 and +12
  back: -9,            // the screen wall
  front: 21,           // the doorway wall
  walkHalfWidth: 11.4, // how far people can walk
  walkBack: -8.4,
  walkFront: 20.4,
  ceiling: 6,
} as const;

/**
 * The terrace outside the garden door (see gardenLayout.ts), and the doorway
 * that joins it to the club. People can walk in the club, through the door,
 * or outside, and nowhere else.
 */
export const OUTSIDE = {
  x0: 12.6, x1: 41.5, z0: -21.5, z1: 11.5,
  doorX0: 10.4, doorX1: 13.6, doorHalf: 0.8,
} as const;

/** The gap in the fence at the garden gate. */
const GATEWAY = { x0: 29.35, x1: 30.95, z0: 11, z1: 12.8 } as const;

/** True once someone has stepped out of the club. */
export function isOutside(x: number): boolean {
  return x > ROOM.halfWidth + 0.25;
}

export const INSTANCE_CAP = 24;      // people per lobby instance
export const MAX_INSTANCES = 20;
/** At most five updates a second; how often really is in crowd.ts. */
export const POSE_SEND_MS = 200;

export type AnimCode = 'i' | 'w' | 'r' | 's';    // idle, walk, run, sitting

/** Short gestures anyone can do: none, wave, clap, cheer, and talk (played while chatting). */
export const GESTURES = ['none', 'wave', 'clap', 'cheer', 'talk', 'peace'] as const;
/** Dance moves, in the order the Dance button cycles through them. */
export const DANCES = ['dance-hiphop', 'dance-shimmy', 'dance-silly', 'dance-samba'] as const;
/** The Mixamo characters in public/lobby/characters. */
export const CHARACTERS = [
  'megan', 'kate', 'elizabeth', 'sophie', 'louise', 'remy', 'leonard', 'brian', 'josh', 'alex',
  'adam', 'bryce', 'james', 'michelle', 'jackie',
] as const;
/** The first ten: the characters someone gets by default. New ones are picked in the look studio only, so nobody's default face changes. */
const DEFAULT_CHARACTERS = CHARACTERS.slice(0, 10);

/**
 * What others need to draw someone: position, facing, what they are doing,
 * whether they hold a drink (d), are waving (e) or dancing (m), and seat height when sitting (h).
 * g is the current gesture (index into GESTURES; e is kept as "g is wave" for older clients),
 * k is the dance move (index into DANCES).
 */
export interface Pose { x: number; z: number; r: number; a: AnimCode; d: boolean; e: boolean; m: boolean; h: number; g: number; k: number; /** Which canoe and seat, '' on dry land: see Canoes.aboardAs. */ c: string }

export interface PoseExtras { drink?: boolean; wave?: boolean; gesture?: number; dance?: boolean; danceStyle?: number; seatHeight?: number; canoe?: string }

const canoeWord = (c: unknown, a: AnimCode) => (a === 's' && typeof c === 'string' && c.length < 70 && /^[01]-[0-3](~[\w-]+)?$/.test(c) ? c : '');

function smallIndex(n: unknown, size: number): number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < size ? n : 0;
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function quantize(n: number, places = 2): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

/** Keeps a point inside the walkable floor. */
export function clampToRoom(x: number, z: number, margin = 0.4): [number, number] {
  const mx = ROOM.walkHalfWidth - margin;
  const club: [number, number] = [clamp(x, -mx, mx), clamp(z, ROOM.walkBack + margin, ROOM.walkFront - margin)];
  if (x <= mx) return club;
  const door: [number, number] = [clamp(x, OUTSIDE.doorX0, OUTSIDE.doorX1), clamp(z, -OUTSIDE.doorHalf, OUTSIDE.doorHalf)];
  const out: [number, number] = [
    clamp(x, OUTSIDE.x0 + margin, OUTSIDE.x1 - margin),
    clamp(z, OUTSIDE.z0 + margin, OUTSIDE.z1 - margin),
  ];
  // whichever area is nearest (inside one of them, the point stays put)
  const areas = [door, out];
  // beyond the gate: the gateway itself, the boardwalk, the dock and the river
  if (z > OUTSIDE.z1 - margin) areas.push([clamp(x, GATEWAY.x0, GATEWAY.x1), clamp(z, GATEWAY.z0, GATEWAY.z1)], clampBeyond(x, z, margin));
  let best = club;
  let bestD = Math.hypot(club[0] - x, club[1] - z);
  for (const p of areas) {
    const d = Math.hypot(p[0] - x, p[1] - z);
    if (d < bestD) { best = p; bestD = d; }
  }
  return best;
}

/** A tap-to-walk target: inside the room, a little away from the walls. */
export function clampWalkTarget(x: number, z: number): [number, number] {
  return clampToRoom(x, z, 0.5);
}

/** Wraps any angle into [-PI, PI]. */
export function wrapAngle(a: number): number {
  const t = Math.PI * 2;
  let r = ((a + Math.PI) % t + t) % t - Math.PI;
  if (r === -Math.PI) r = Math.PI;
  return r;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Turns from a toward b the short way round. */
export function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngle(b - a) * t;
}

/** Frame rate independent smoothing factor for exponential follow. */
export function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

/**
 * Body facing (what other people see) from the first-person camera yaw.
 * A camera with yaw y looks along (-sin y, -cos y); a body rotated by r
 * faces (sin r, cos r). So r = y + PI.
 */
export function bodyYawFromCamera(cameraYaw: number): number {
  return wrapAngle(cameraYaw + Math.PI);
}

/** Camera yaw that looks from (x, z) toward (tx, tz). */
export function yawToward(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(-(tx - x), -(tz - z));
}

export function encodePose(x: number, z: number, r: number, a: AnimCode, extras: PoseExtras = {}): Pose {
  const [cx, cz] = clampToRoom(x, z, 0);
  const g = extras.gesture !== undefined ? smallIndex(extras.gesture, GESTURES.length) : extras.wave ? 1 : 0;
  return {
    x: quantize(cx),
    z: quantize(cz),
    r: quantize(wrapAngle(r)),
    a,
    d: !!extras.drink,
    e: g === 1,
    m: !!extras.dance && a === 'i',
    h: a === 's' ? quantize(clamp(extras.seatHeight ?? 0.5, 0, 1.2)) : 0,
    g,
    k: smallIndex(extras.danceStyle, DANCES.length),
    c: canoeWord(extras.canoe, a),
  };
}

/** The compact form sent over the network: booleans as 1 or 0. */
export function poseToWire(p: Pose): Record<string, number | string> {
  return { x: p.x, z: p.z, r: p.r, a: p.a, d: p.d ? 1 : 0, e: p.e ? 1 : 0, m: p.m ? 1 : 0, h: p.h, g: p.g, k: p.k, ...(p.c ? { c: p.c } : {}) };
}

/** Validates a pose from the network. Anything malformed is dropped. */
export function decodePose(raw: unknown): Pose | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const { x, z, r } = o;
  if (typeof x !== 'number' || typeof z !== 'number' || typeof r !== 'number') return null;
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return null;
  const [cx, cz] = clampToRoom(x, z, 0);
  const a: AnimCode = o.a === 'w' || o.a === 'r' || o.a === 's' ? o.a : 'i';
  const h = typeof o.h === 'number' && Number.isFinite(o.h) ? clamp(o.h, 0, 1.2) : 0;
  const waving = o.e === 1 || o.e === true;
  // Older clients only send e (wave); newer ones send the gesture index too.
  const g = o.g !== undefined ? smallIndex(o.g, GESTURES.length) : waving ? 1 : 0;
  return {
    x: cx, z: cz, r: wrapAngle(r), a,
    d: o.d === 1 || o.d === true,
    e: g === 1,
    m: (o.m === 1 || o.m === true) && a === 'i',
    h: a === 's' ? h : 0,
    g,
    k: smallIndex(o.k, DANCES.length),
    c: canoeWord(o.c, a),
  };
}

/** Something other than the place or the way they face: worth telling at once. */
export function doingChanged(prev: Pose | null, next: Pose): boolean {
  return !prev || prev.a !== next.a || prev.d !== next.d || prev.e !== next.e || prev.m !== next.m || prev.g !== next.g || prev.k !== next.k || prev.c !== next.c;
}
export function poseChanged(prev: Pose | null, next: Pose): boolean {
  if (!prev) return true;
  if (prev.a !== next.a || prev.d !== next.d || prev.e !== next.e || prev.m !== next.m) return true;
  if (prev.g !== next.g || prev.k !== next.k) return true;
  if (Math.hypot(prev.x - next.x, prev.z - next.z) > 0.03) return true;
  return Math.abs(wrapAngle(prev.r - next.r)) > 0.06;
}

/**
 * Converts a world direction (dx, dz) into the joystick input BVHEcctrl
 * expects. BVHEcctrl moves along camera forward * y + camera right * x,
 * where right = forward x up = (-fz, 0, fx).
 */
export function joystickToward(dx: number, dz: number, fx: number, fz: number): { x: number; y: number } {
  const fl = Math.hypot(fx, fz) || 1;
  const nfx = fx / fl;
  const nfz = fz / fl;
  const y = dx * nfx + dz * nfz;
  const x = -dx * nfz + dz * nfx;
  const l = Math.hypot(x, y);
  return l > 1e-6 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
}

/** Position in the join order (0 based). Ties break on the key so every client agrees. */
export function instanceRank(entries: ReadonlyArray<{ key: string; joinedAt: string }>, myKey: string): number {
  const sorted = [...entries].sort((a, b) =>
    a.joinedAt < b.joinedAt ? -1 : a.joinedAt > b.joinedAt ? 1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  return sorted.findIndex((e) => e.key === myKey);
}

export function instanceName(n: number): string {
  return `lobby-${clamp(Math.floor(n), 1, MAX_INSTANCES)}`;
}

function hashString(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Small seeded random generator, so generated scenery is the same every visit. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable spawn point just inside the doorway, different per member. */
export function spawnFor(id: string): [number, number] {
  const rand = seededRandom(hashString(id));
  const x = (rand() - 0.5) * 2.4;
  const z = ROOM.front - 1.3 - rand() * 0.6;
  return [quantize(x), quantize(z)];
}

export interface Seat {
  id: string;
  x: number;
  z: number;
  /** Body facing while seated (a body rotated by r faces (sin r, cos r)). */
  r: number;
  height: number;
  /** Where to stand up to, clear of the furniture. */
  exitX: number;
  exitZ: number;
}

/** The closest seat within reach that nobody else is sitting on. */
export function nearestFreeSeat(
  seats: ReadonlyArray<Seat>, x: number, z: number, occupied: ReadonlySet<string>, reach = 1.5,
): Seat | null {
  let best: Seat | null = null;
  let bestD = reach;
  for (const s of seats) {
    if (occupied.has(s.id)) continue;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bestD) { best = s; bestD = d; }
  }
  return best;
}

/** Which seats other people are using, from their poses. */
export function occupiedSeats(seats: ReadonlyArray<Seat>, poses: Iterable<Pose>): Set<string> {
  const out = new Set<string>();
  for (const p of poses) {
    if (p.a !== 's') continue;
    for (const s of seats) {
      if (Math.hypot(s.x - p.x, s.z - p.z) < 0.4) { out.add(s.id); break; }
    }
  }
  return out;
}

/** A stable look for each member: index picks from palettes, so everyone sees the same person. */
export function lookFor(id: string): { skin: number; shirt: number; pants: number; hair: number; style: number } {
  const rand = seededRandom(hashString(`look:${id}`));
  return {
    skin: Math.floor(rand() * 6),
    shirt: Math.floor(rand() * 10),
    pants: Math.floor(rand() * 6),
    hair: Math.floor(rand() * 6),
    style: Math.floor(rand() * 3),
  };
}

/** Short display version of a username for the tag above an avatar. */
export function tagText(username: string | undefined | null): string {
  const u = (username ?? '').trim();
  if (!u) return 'Member';
  return u.length > 18 ? `@${u.slice(0, 17)}…` : `@${u}`;
}

/** Which Mixamo character someone appears as. Stable per member, so everyone sees the same person. */
export function characterFor(id: string): (typeof CHARACTERS)[number] {
  const rand = seededRandom(hashString(`character:${id}`));
  return DEFAULT_CHARACTERS[Math.floor(rand() * DEFAULT_CHARACTERS.length)];
}

// --- chat ------------------------------------------------------------------

/** People within this many metres see each other's chat. */
export const CHAT_RADIUS = 12;
export const CHAT_MAX = 160;
/** Fastest anyone can send messages (ms between them). */
export const CHAT_GAP_MS = 700;

/**
 * Cleans a chat message: no control characters or zero width tricks, single
 * spaces, trimmed, at most CHAT_MAX characters. Returns '' for nothing to send.
 */
export function cleanChat(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const text = raw
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [...text].slice(0, CHAT_MAX).join('');
}

/** True when a message sent from (x, z) should reach someone at (mx, mz). */
export function withinChat(x: number, z: number, mx: number, mz: number): boolean {
  const dx = x - mx;
  const dz = z - mz;
  return dx * dx + dz * dz <= CHAT_RADIUS * CHAT_RADIUS;
}

// --- smooth movement of other people ------------------------------------------

/** Other people are drawn this far behind real time, so there is always a next pose to glide toward. */

/**
 * Where someone is at `renderAt`, given their previous and latest poses (with
 * the times they arrived). Glides between the two; a little past the latest
 * (up to 40 per cent of the gap) if the next one is late, then waits.
 */
export function interpolateXZ(
  prev: { x: number; z: number; at: number } | null,
  cur: { x: number; z: number; at: number },
  renderAt: number,
): [number, number] {
  if (!prev || cur.at - prev.at < 1) return [cur.x, cur.z];
  // After a pause (a heartbeat while standing still) do not stretch across the gap.
  if (cur.at - prev.at > 1900) return [cur.x, cur.z];
  const t = clamp((renderAt - prev.at) / (cur.at - prev.at), 0, 1.4);
  return [lerp(prev.x, cur.x, t), lerp(prev.z, cur.z, t)];
}


// --- camera ----------------------------------------------------------------

/** Horizontal field of view in degrees, close to console first-person games. */
export const VIEW_HFOV = 88;
/** Vertical field of view for a screen shape (width / height), clamped so a
 * portrait phone does not see a narrow slot and a wide monitor is not stretched. */
export function fovFor(aspect: number, extra = 0): number {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 16 / 9;
  const v = (2 * Math.atan(Math.tan((VIEW_HFOV * Math.PI) / 360) / a) * 180) / Math.PI;
  return Math.min(Math.max(v, 50), 78) + extra;
}

// --- seeing your own moves ---------------------------------------------------

/** How the camera shows your own move: over the shoulder, in front of your seat, or circling a dance. */
export type ShowKind = 'gesture' | 'seated' | 'dance' | 'studio';

/**
 * Where the camera goes to show your own move, and what it looks at, as
 * [px, py, pz, tx, ty, tz]. (x, y, z) is where you stand (y is the floor
 * under you), r the way your body faces (towards (sin r, cos r)), orbit how
 * far you have dragged the view around while dancing, seatH the seat top.
 * The camera always stays inside the room.
 */
export function showCamera(kind: ShowKind, x: number, y: number, z: number, r: number, orbit = 0, seatH = 0): [number, number, number, number, number, number] {
  const fx = Math.sin(r);
  const fz = Math.cos(r);
  // the body's right hand side
  const rx = -Math.cos(r);
  const rz = Math.sin(r);
  let px: number;
  let py: number;
  let pz: number;
  let tx: number;
  let ty: number;
  let tz: number;
  if (kind === 'gesture') {
    // behind and over the right shoulder, looking ahead past you
    px = x - fx * 1.55 + rx * 0.95;
    pz = z - fz * 1.55 + rz * 0.95;
    py = y + 1.82;
    tx = x + fx * 1.4;
    tz = z + fz * 1.4;
    ty = y + 1.35;
  } else if (kind === 'seated') {
    // in front of the seat, a little to the side, at the height of a person standing nearby
    px = x + fx * 1.9 + rx * 0.6;
    pz = z + fz * 1.9 + rz * 0.6;
    py = y + seatH + 0.85;
    tx = x;
    tz = z;
    ty = y + seatH + 0.45;
  } else if (kind === 'studio') {
    // the look studio: a full length view of you, a little closer, drag to turn
    // (aimed low, so you stand in the top half of the screen above the studio panel)
    // (far enough back that your head stays in view on wide screens too)
    const a = r + 0.3 + orbit;
    px = x + Math.sin(a) * 3.4;
    pz = z + Math.cos(a) * 3.4;
    py = y + 1.35;
    tx = x;
    tz = z;
    ty = y + 0.45;
  } else {
    // facing you, three quarters on, and you can drag it around
    const a = r + 0.55 + orbit;
    px = x + Math.sin(a) * 2.6;
    pz = z + Math.cos(a) * 2.6;
    py = y + 1.55;
    tx = x;
    tz = z;
    ty = y + 1.05;
  }
  // on the same side of the garden wall as you
  const mx = ROOM.walkHalfWidth - 0.25;
  const [cx, cz] = inForest(x, z) ? [px, pz] : isOutside(x)
    ? [clamp(px, OUTSIDE.x0 + 0.25, OUTSIDE.x1 - 0.25), clamp(pz, OUTSIDE.z0 + 0.25, OUTSIDE.z1 - 0.25)]
    : [clamp(px, -mx, mx), clamp(pz, ROOM.walkBack + 0.25, ROOM.walkFront - 0.25)];
  return [cx, clamp(py, 0.5, ROOM.ceiling - 0.4), cz, tx, ty, tz];
}
