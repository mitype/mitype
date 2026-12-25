// Wish lanterns: where a lantern is at any moment after it is lit, and the
// checks on lanterns sent by other people. Pure (no React, no three.js), so
// every screen works out the same flight and the tests can check it.
//
// What someone writes on their lantern is theirs: it is shown only on their
// own screen and never sent.

import { clamp } from './lobbyMath';
import { WISH } from './gardenLayout';
import { RIVER_LINE, UNDERPASSES, WATER_Y } from './forestPath';

/** Lit and held while the paper fills with warm air (seconds). */
export const FILL_TIME = 2.6;
/** It rises over the terrace, then the breeze takes it across the treetops to the river (seconds). */
export const RISE_TIME = 38;
const CROSS_TIME = 74;
/** How fast it follows the river (metres a second): canoes glide past underneath. */
const RIVER_SPEED = 0.62;
/** Time between lanterns from one person (ms). */
export const WISH_GAP_MS = 25000;
/** Most lanterns in the sky at once; the oldest make way. */
export const MAX_LANTERNS = 40;
export const WISH_LENGTH = 60;

export interface Lantern {
  id: string;
  /** Who lit it. */
  from: string;
  x: number;
  y: number;
  z: number;
  /** Makes each flight its own (0 to 1). */
  seed: number;
  /** When it was lit (performance.now on this screen). */
  at: number;
  mine: boolean;
}

export interface LanternPose { x: number; y: number; z: number; tiltX: number; tiltZ: number; turn: number; /** 0 to 1: how full of air */ full: number; /** flame brightness */ glow: number; scale: number }

// the way over the river: from beyond the dock to the great waterfall, by distance
const UPSTREAM = (() => {
  const out: Array<{ x: number; z: number; w: number; s: number; dx: number; dz: number; /** Metres to climb, to clear what stands over the river here. */ up: number }> = [];
  let s = 0;
  for (let i = 3; i <= 88; i++) {
    const p = RIVER_LINE[i];
    if (out.length) s += Math.hypot(p.x - out[out.length - 1].x, p.z - out[out.length - 1].z);
    let up = 0;
    for (const u of UNDERPASSES) { const d = Math.max(u.from - i, i - u.to, 0); up = Math.max(up, 1 - Math.min(1, d / 9)); }
    out.push({ x: p.x, z: p.z, w: p.w, dx: p.dx, dz: p.dz, s, up: up * up * (3 - 2 * up) });
  }
  return out;
})();
export const RIVER_REACH = UPSTREAM[UPSTREAM.length - 1].s;
/** How long a lantern can be seen after it is lit (seconds). */
export const LANTERN_LIFE = Math.round(RISE_TIME + CROSS_TIME + RIVER_REACH / RIVER_SPEED);

/** A lantern floating over the river, `s` metres along it. */
export function overRiver(s: number, seed: number, t: number): { x: number; y: number; z: number } {
  const at = Math.min(RIVER_REACH, Math.max(0, s));
  let i = 0;
  while (i < UPSTREAM.length - 2 && UPSTREAM[i + 1].s < at) i++;
  const a = UPSTREAM[i]; const b = UPSTREAM[i + 1];
  const k = Math.min(1, (at - a.s) / (b.s - a.s || 1));
  const mix = (p: number, q: number) => p + (q - p) * k;
  const g = seed * 6.283;
  const off = (Math.sin(g * 7) * 0.62 + 0.18 * Math.sin(t * 0.11 + g * 3)) * mix(a.w, b.w);
  return {
    x: mix(a.x, b.x) - mix(a.dz, b.dz) * off,
    y: WATER_Y + 2.7 + 1.5 * Math.abs(Math.sin(g * 5)) + 0.35 * Math.sin(t * 0.21 + g) + 6.4 * mix(a.up, b.up),
    z: mix(a.z, b.z) + mix(a.dx, b.dx) * off,
  };
}

const ease = (t: number) => t * t * (3 - 2 * t);

/** Where a lantern is, `t` seconds after it was lit. */
export function lanternAt(l: Pick<Lantern, 'x' | 'y' | 'z' | 'seed'>, t: number): LanternPose {
  const p = rising(l, t);
  if (t <= RISE_TIME) return p;
  const u = t - RISE_TIME;
  // across the treetops, high all the way, and down to the water only once the river is open below
  const from = rising(l, RISE_TIME);
  const k = Math.min(1, u / CROSS_TIME);
  const go = ease(k);
  const w = overRiver((u - CROSS_TIME) * RIVER_SPEED, l.seed, t);
  const x = from.x + (w.x - from.x) * go;
  const z = from.z + (w.z - from.z) * go;
  const y = w.y + (Math.max(from.y, 24) + 2 * Math.sin(k * 3.1416) - w.y) * (1 - ease(clamp((k - 0.68) / 0.32, 0, 1)));
  // the breeze takes hold of it little by little
  const held = 1 - ease(clamp(u / 16, 0, 1));
  return { ...p, x: x + (p.x - x) * held, y: y + (p.y - y) * held, z: z + (p.z - z) * held };
}

/** The first part of the flight, up over the terrace. */
function rising(l: Pick<Lantern, 'x' | 'y' | 'z' | 'seed'>, t: number): LanternPose {
  const s = l.seed * 6.283;
  const full = ease(clamp(t / FILL_TIME, 0, 1));
  const up = Math.max(0, t - FILL_TIME);
  // a slow lift off, then a steady climb
  const climb = 0.62 * (up - 2.4 * (1 - Math.exp(-up / 2.4)));
  // the evening breeze carries it out past the fence, toward the last light
  const drift = Math.max(0, climb - 3.2);
  // it lifts away from whoever lit it (the seed is the way they were facing), so they can watch it go
  const away = 2.4 * (1 - Math.exp(-up / 5)) + 0.16 * climb;
  const sway = Math.min(1, up / 5);
  const wx = Math.sin(t * 0.55 + s) + 0.5 * Math.sin(t * 0.93 + s * 2.1);
  const wz = Math.cos(t * 0.48 + s * 1.7) + 0.5 * Math.sin(t * 0.81 + s);
  return {
    x: l.x - Math.sin(s) * away + drift * (0.34 + 0.16 * l.seed) + wx * 0.22 * sway,
    y: l.y + climb + Math.sin(t * 1.3 + s) * 0.02 * full,
    z: l.z - Math.cos(s) * away + drift * (0.22 * l.seed - 0.06) + wz * 0.2 * sway,
    tiltX: Math.cos(t * 0.8 + s) * 0.07 * sway + Math.sin(t * 2.1 + s) * 0.015,
    tiltZ: Math.sin(t * 0.7 + s * 1.3) * 0.08 * sway,
    turn: s + up * 0.09,
    full,
    glow: ease(clamp((t - 0.35) / 1.4, 0, 1)) * (1 - ease(clamp((t - (LANTERN_LIFE - 13)) / 12, 0, 1))),
    scale: 0.42 + 0.36 * full,
  };
}

/** Lanterns that are always out over the river, in the same places for everyone. `clock`: the time of day in ms. */
export const HOUSE_LANTERNS = 6;
export function houseLantern(i: number, clock: number): LanternPose & { seed: number } {
  const seed = (i * 0.61803 + 0.13) % 1;
  const lap = RIVER_REACH + 6;
  const sec = clock / 1000;
  const s = (sec * 0.34 + (i / HOUSE_LANTERNS) * lap) % lap;
  const t = sec % 6283;
  const p = overRiver(s, seed, t);
  const g = seed * 6.283;
  // it swells into being and shrinks to a spark again: an unlit bag of paper would only look like a box
  const born = ease(clamp(s / 4, 0, 1)) * (1 - ease(clamp((s - (RIVER_REACH - 5)) / 5, 0, 1)));
  return { ...p, tiltX: Math.cos(t * 0.8 + g) * 0.06, tiltZ: Math.sin(t * 0.7 + g * 1.3) * 0.07, turn: g + ((t * 0.07) % 6.283), full: 1, glow: 0.92 * (0.25 + 0.75 * born), scale: 0.72 * born, seed };
}

/** A tidy, short wish. */
export function cleanWish(raw: string): string {
  return [...raw.replace(/\s+/g, ' ').trim()].slice(0, WISH_LENGTH).join('');
}

/** Checks a lantern someone else lit: at the wish circle, at a sensible height, and not too many too fast. */
export function lanternFrom(msg: Record<string, unknown>, from: string, now: number, sky: readonly Lantern[]): Lantern | null {
  const { x, y, z, s } = msg;
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number' || typeof s !== 'number') return null;
  if (![x, y, z, s].every(Number.isFinite)) return null;
  if (Math.hypot(x - WISH.x, z - WISH.z) > WISH.r + 2.6 || y < 0.5 || y > 2.5 || s < 0 || s > 1) return null;
  if (sky.some((l) => l.from === from && now - l.at < WISH_GAP_MS * 0.8)) return null;
  return { id: `${from}-${Math.round(now)}`, from, x, y, z, seed: s, at: now, mine: false };
}

/** Adds a lantern, letting go of finished ones and the oldest beyond the limit. */
export function withLantern(sky: readonly Lantern[], l: Lantern): Lantern[] {
  return [...sky.filter((o) => l.at - o.at < LANTERN_LIFE * 1000), l].slice(-MAX_LANTERNS);
}

/** Breaks a wish into short lines that fit on the paper. */
export function wishLines(wish: string, width = 14, most = 5): string[] {
  const lines: string[] = [];
  for (const word of wish.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + 1 + word.length <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word.length > width ? word.slice(0, width) : word);
  }
  return lines.filter(Boolean).slice(0, most);
}
