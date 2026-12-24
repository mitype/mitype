// Wish lanterns: where a lantern is at any moment after it is lit, and the
// checks on lanterns sent by other people. Pure (no React, no three.js), so
// every screen works out the same flight and the tests can check it.
//
// What someone writes on their lantern is theirs: it is shown only on their
// own screen and never sent.

import { clamp } from './lobbyMath';

/** Lit and held while the paper fills with warm air (seconds). */
export const FILL_TIME = 2.6;
/** How long a lantern can be seen after it is lit (seconds). */
export const LANTERN_LIFE = 105;
/** Time between lanterns from one person (ms). */
export const WISH_GAP_MS = 25000;
/** Most lanterns in the sky at once; the oldest make way. */
export const MAX_LANTERNS = 24;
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

const ease = (t: number) => t * t * (3 - 2 * t);

/** Open air near a spot: clear of the eave, the small trees and the branches over the deck. */
export function openSkyNear(x: number, z: number): [number, number] {
  let ox = clamp(x, 14.6, 24.6);
  const oz = clamp(z, -2.2, 7);
  if (oz > 1.6 && ox > 18 && ox < 21.2) ox = ox < 19.55 ? 17.6 : 21.7;
  return [ox, oz];
}

/** Where a lantern is, `t` seconds after it was lit. */
export function lanternAt(l: Pick<Lantern, 'x' | 'y' | 'z' | 'seed'>, t: number): LanternPose {
  const s = l.seed * 6.283;
  const full = ease(clamp(t / FILL_TIME, 0, 1));
  const up = Math.max(0, t - FILL_TIME);
  // a slow lift off, then a steady climb
  const climb = 0.62 * (up - 2.4 * (1 - Math.exp(-up / 2.4)));
  const [ox, oz] = openSkyNear(l.x, l.z);
  const toOpen = ease(clamp(up / 7, 0, 1));
  // the evening breeze carries it out past the fence, toward the last light
  const drift = Math.max(0, climb - 2.2);
  const sway = Math.min(1, up / 5);
  const wx = Math.sin(t * 0.55 + s) + 0.5 * Math.sin(t * 0.93 + s * 2.1);
  const wz = Math.cos(t * 0.48 + s * 1.7) + 0.5 * Math.sin(t * 0.81 + s);
  return {
    x: l.x + (ox - l.x) * toOpen + drift * (0.34 + 0.16 * l.seed) + wx * 0.22 * sway,
    y: l.y + climb + Math.sin(t * 1.3 + s) * 0.02 * full,
    z: l.z + (oz - l.z) * toOpen + drift * (0.22 * l.seed - 0.06) + wz * 0.2 * sway,
    tiltX: Math.cos(t * 0.8 + s) * 0.07 * sway + Math.sin(t * 2.1 + s) * 0.015,
    tiltZ: Math.sin(t * 0.7 + s * 1.3) * 0.08 * sway,
    turn: s + up * 0.09,
    full,
    glow: ease(clamp((t - 0.35) / 1.4, 0, 1)) * (1 - ease(clamp((t - (LANTERN_LIFE - 16)) / 15, 0, 1))),
    scale: 0.55 + 0.45 * full,
  };
}

/** A tidy, short wish. */
export function cleanWish(raw: string): string {
  return [...raw.replace(/\s+/g, ' ').trim()].slice(0, WISH_LENGTH).join('');
}

/** Checks a lantern someone else lit: outside, at a sensible height, and not too many too fast. */
export function lanternFrom(msg: Record<string, unknown>, from: string, now: number, sky: readonly Lantern[]): Lantern | null {
  const { x, y, z, s } = msg;
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number' || typeof s !== 'number') return null;
  if (![x, y, z, s].every(Number.isFinite)) return null;
  if (x < 12 || x > 27 || Math.abs(z) > 9 || y < 0.5 || y > 2.5 || s < 0 || s > 1) return null;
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
