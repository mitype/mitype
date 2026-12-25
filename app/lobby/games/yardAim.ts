// Where you are aiming on the terrace, shared by the panel and the 3D scene.

import type { MutableRefObject } from 'react';
import { aimLimits, cansFor, firstAim, type YardKind } from './yardPhysics';

export interface YardAim { kind: YardKind; seat: number; x: number; z: number; /** The turn it was set up for. */ turn: string; /** A tap on the scene (-1 to 1 each way), to be looked up. */ tap: { x: number; y: number } | null; /** Pong: which cans are still there. */ standing: readonly boolean[] | null }
export type YardAimRef = MutableRefObject<YardAim>;

export const noAim = (): YardAim => ({ kind: 'pong', seat: 0, x: 0, z: 0, turn: '', tap: null, standing: null });

function hold(a: YardAim) {
  const l = aimLimits(a.kind, a.seat);
  a.x = Math.min(l.x1, Math.max(l.x0, a.x));
  a.z = Math.min(l.z1, Math.max(l.z0, a.z));
}
/** A new turn: aim at the natural first target (keeping your own aim while it still makes sense). */
export function beginAim(ref: YardAimRef, kind: YardKind, seat: number, turn: string, standing: readonly boolean[] | null) {
  const a = ref.current;
  a.standing = standing;
  if (a.turn === turn) return;
  const same = a.kind === kind && a.seat === seat && a.turn !== '';
  const keep = same && kind === 'pong' && !!standing && cansFor(seat).some((c, i) => standing[i] && Math.hypot(c.x - a.x, c.z - a.z) < 0.24);
  Object.assign(a, { kind, seat, turn, tap: null });
  if (!keep) Object.assign(a, firstAim(kind, seat, standing ? [...standing] : undefined));
}
/** Drags the ring: right and away from you, whichever way you face. */
export function dragAim(ref: YardAimRef, dx: number, dy: number) {
  const a = ref.current;
  const s = a.kind === 'pong' && a.seat === 1 ? -1 : 1;
  a.x += dx * 0.0042 * s;
  a.z += dy * 0.0085 * s;
  hold(a);
}
export function tapAim(ref: YardAimRef, x: number, y: number) { ref.current.tap = { x, y }; }
export function clearTap(ref: YardAimRef) { ref.current.tap = null; }
export function putAim(ref: YardAimRef, x: number, z: number) {
  const a = ref.current;
  // a tap far from the target is not an aim
  const l = aimLimits(a.kind, a.seat);
  if (x < l.x0 - 0.8 || x > l.x1 + 0.8 || z < l.z0 - 1.2 || z > l.z1 + 1.2) return;
  a.x = x; a.z = z;
  hold(a);
}
/** Where the ring settles: on a can or the stake when it is nearly there. */
export function aimedAt(a: YardAim): { x: number; z: number } {
  if (a.kind === 'pong') {
    let best: { x: number; z: number } | null = null; let d = 0.3;
    cansFor(a.seat).forEach((c, i) => { if (a.standing && !a.standing[i]) return; const q = Math.hypot(c.x - a.x, c.z - a.z); if (q < d) { d = q; best = c; } });
    return best ?? { x: a.x, z: a.z };
  }
  if (a.kind === 'horseshoes') { const f = firstAim('horseshoes', 0); if (Math.hypot(f.x - a.x, f.z - a.z) < 0.1) return f; }
  return { x: a.x, z: a.z };
}
