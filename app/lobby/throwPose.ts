// How a person throws: the pong shot, the cornhole toss and the horseshoe
// pitch, worked out from how the games are coached.
//
//   Cornhole    An underhand pendulum: bag held flat in front of the waist,
//               straight back past the hip, a step with the opposite foot, let
//               go palm up with the arm out in front, hand on up to the target.
//   Horseshoes  The same pendulum, longer: the shoe is sighted at eye level,
//               swings back to head height behind, the opposite foot steps, it
//               leaves at eye level and the hand finishes above the head.
//   Pong        A set shot: ball on the palm with the other hand beside it, the
//               knees dip, legs and arm rise together, the wrist folds over.
//
// Times are in seconds from pressing Throw. Before zero they fetch the next
// one: from the stack in the other hand, or a ball from the crate beside them.
// Distances are metres for someone of ordinary height. Pure numbers.

import type { YardKind } from './games/yardPhysics';

type Key = readonly [number, number];
type Track = readonly Key[];

/** A smooth curve through the keys, level at both ends. */
export function track(keys: Track, t: number): number {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (t > keys[i + 1][0]) i++;
  const slope = (j: number) => (j <= 0 || j >= n - 1 ? 0 : (keys[j + 1][1] - keys[j - 1][1]) / (keys[j + 1][0] - keys[j - 1][0]));
  // where the track turns round it turns gently, and never swings past its key
  const flat = (j: number) => (j > 0 && j < n - 1 && (keys[j][1] - keys[j - 1][1]) * (keys[j + 1][1] - keys[j][1]) <= 0 ? 0 : slope(j));
  const [t0, a] = keys[i]; const [t1, b] = keys[i + 1];
  const h = t1 - t0; const u = (t - t0) / h; const u2 = u * u; const u3 = u2 * u;
  return a * (2 * u3 - 3 * u2 + 1) + flat(i) * h * (u3 - 2 * u2 + u) + b * (3 * u2 - 2 * u3) + flat(i + 1) * h * (u3 - u2);
}

/** The moment it leaves the hand, and when they are back at rest. */
export const RELEASE: Record<YardKind, number> = { pong: 0.8, cornhole: 0.92, horseshoes: 1.12 };
export const REST: Record<YardKind, number> = { pong: 1.75, cornhole: 2.05, horseshoes: 2.45 };
/** How long they take to fetch the next one, and when in that it is in the throwing hand. */
export const FETCH = 1.15;
export const GRAB = -0.62;

type V3 = [number, number, number];
/** Everything is [to their right, up, forward]. */
export interface ThrowPose {
  /** The throwing hand from its shoulder, as a part of the arm's length; and the way its elbow, fingers and palm point. */
  hand: V3; elbow: V3; tips: V3; palm: V3;
  /** How closed the fingers are. */
  grip: number;
  /** The other hand: beside the ball (1), or carrying the rest (`carry`), or loose. */
  help: number; carry: number;
  /** Upper body: forward, turned (right shoulder forward), and to the right. */
  lean: number; twist: number; side: number;
  /** Hips up and forward. */
  up: number; fwd: number;
  /** The stepping (left) foot: forward and off the ground; and each heel lifting. */
  step: number; lift: number; heelL: number; heelR: number;
}

const D = Math.PI / 180;
const HANG: V3 = [0.10, -0.94, 0.10];

interface Swing { th: Track; reach: Track; lean: Track; twist: Track; up: Track; fwd: Track; step: Track; lift: Track; heel: Track; palmUp: Track }
/** Fetching from the other hand, common to both pendulum throws. */
const TAKE: Track = [[-FETCH, 0], [-0.72, 1], [-0.58, 1], [-0.22, 0]];

const CORNHOLE: Swing = {
  th: [[-FETCH, 6], [-0.12, 40], [0, 42], [0.14, 47], [0.54, -45], [0.8, 6], [0.92, 62], [1.1, 104], [1.28, 116], [1.55, 88], [2.05, 6]],
  reach: [[-FETCH, 0.94], [0, 0.74], [0.14, 0.77], [0.45, 0.95], [0.8, 0.985], [0.92, 0.975], [1.12, 0.94], [1.35, 0.86], [2.05, 0.94]],
  lean: [[-FETCH, 0.03], [0, 0.13], [0.52, 0.40], [0.92, 0.22], [1.2, 0.10], [2.05, 0.03]],
  twist: [[0, 0], [0.52, -0.26], [0.92, 0.12], [1.2, 0.22], [2.05, 0]],
  up: [[-FETCH, 0], [0, -0.006], [0.5, -0.05], [0.76, -0.095], [1.05, -0.02], [1.35, -0.004], [2.05, 0]],
  fwd: [[0, 0], [0.34, -0.01], [0.6, 0.10], [0.92, 0.25], [1.25, 0.30], [1.55, 0.24], [2.05, 0]],
  step: [[0.32, -0.05], [0.72, 0.42], [1.48, 0.42], [1.95, -0.02]],
  lift: [[0.32, 0], [0.52, 0.085], [0.72, 0], [1.48, 0], [1.72, 0.07], [1.95, 0]],
  heel: [[0.72, 0], [1.08, 0.62], [1.45, 0.42], [1.8, 0]],
  palmUp: [[-FETCH, 0.2], [-0.2, 1], [2, 1]],
};
const HORSESHOES: Swing = {
  th: [[-FETCH, 6], [-0.14, 82], [0, 86], [0.16, 88], [0.68, -64], [0.95, 2], [1.12, 84], [1.28, 132], [1.46, 152], [1.8, 100], [2.45, 6]],
  reach: [[-FETCH, 0.94], [0, 0.80], [0.16, 0.82], [0.55, 0.96], [0.95, 0.985], [1.12, 0.98], [1.46, 0.95], [1.8, 0.86], [2.45, 0.94]],
  lean: [[-FETCH, 0.03], [0, 0.07], [0.66, 0.50], [0.95, 0.34], [1.12, 0.18], [1.4, 0.04], [2.45, 0.03]],
  twist: [[0, 0.05], [0.66, -0.34], [1.12, 0.14], [1.4, 0.26], [2.45, 0]],
  up: [[-FETCH, 0], [0, -0.008], [0.62, -0.075], [0.9, -0.12], [1.2, -0.02], [1.5, -0.004], [2.45, 0]],
  fwd: [[0, 0], [0.42, -0.02], [0.74, 0.12], [1.12, 0.32], [1.45, 0.37], [1.8, 0.28], [2.45, 0]],
  step: [[0.44, -0.08], [0.9, 0.5], [1.72, 0.5], [2.28, -0.03]],
  lift: [[0.44, 0], [0.66, 0.10], [0.9, 0], [1.72, 0], [2.0, 0.08], [2.28, 0]],
  heel: [[0.9, 0], [1.3, 0.78], [1.7, 0.5], [2.1, 0]],
  // carried on edge through the swing, rolled level as it comes past the leg
  palmUp: [[-FETCH, 0.15], [-0.15, 0.55], [0.2, 0.35], [0.7, 0.12], [0.95, 0.5], [1.1, 1], [2, 1]],
};

const P = {
  x: [[-FETCH, 0.10], [-0.72, 0.46], [-0.58, 0.46], [-0.12, -0.12], [0, -0.13], [0.4, -0.10], [0.8, -0.02], [1.2, 0], [1.75, 0.10]] as Track,
  y: [[-FETCH, -0.94], [-0.72, -0.86], [-0.58, -0.84], [-0.12, -0.20], [0, -0.17], [0.4, -0.42], [0.62, 0.12], [0.8, 0.76], [0.95, 0.83], [1.18, 0.76], [1.75, -0.94]] as Track,
  z: [[-FETCH, 0.10], [-0.72, 0.16], [-0.58, 0.18], [-0.12, 0.56], [0, 0.56], [0.4, 0.55], [0.62, 0.50], [0.8, 0.52], [0.95, 0.55], [1.18, 0.58], [1.75, 0.10]] as Track,
  // the hand laid back under the ball, then folded over after it
  fold: [[-0.5, 0], [0.66, 0], [0.8, 0.42], [0.92, 1], [1.2, 0.95], [1.55, 0]] as Track,
  down: [[-FETCH, 1], [-0.5, 1], [-0.14, 0], [1.2, 0], [1.6, 1]] as Track,
  help: [[-0.42, 0], [-0.1, 1], [0.66, 1], [0.86, 0]] as Track,
  lean: [[-FETCH, 0.03], [-0.66, 0.38], [-0.12, 0.06], [0, 0.06], [0.4, 0.17], [0.8, 0], [1.2, 0.02], [1.75, 0.03]] as Track,
  side: [[-FETCH, 0], [-0.66, 0.30], [-0.14, 0]] as Track,
  twist: [[-FETCH, 0], [-0.66, -0.2], [-0.12, 0.1], [0.4, 0.06], [0.8, 0.16], [1.2, 0.12], [1.75, 0]] as Track,
  up: [[-FETCH, 0], [-0.66, -0.10], [-0.12, -0.006], [0, -0.008], [0.4, -0.13], [0.66, -0.03], [0.8, 0.045], [0.95, 0.035], [1.2, 0]] as Track,
  heel: [[0.55, 0], [0.82, 0.55], [0.98, 0.45], [1.22, 0]] as Track,
};

const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

function swing(s: Swing, t: number, carrying: boolean): ThrowPose {
  const th = track(s.th, t) * D; const r = track(s.reach, t);
  const c = Math.cos(th); const n = Math.sin(th);
  const take = track(TAKE, t);
  const up = track(s.palmUp, t);
  // the way the hand is moving is the way an open palm faces; on edge it faces the leg
  const ahead: V3 = [0, n, c]; const level = Math.max(0, n);
  const open: V3 = [ahead[0], ahead[1] * (1 - level) + level, ahead[2] * (1 - level * 0.9)];
  return {
    hand: mix([0.10 - 0.06 * Math.max(0, n), -c * r, n * r], [-0.42, -0.60, 0.50], take),
    elbow: mix([0.25, -0.35, -1], [0.7, -0.7, -0.3], take),
    tips: mix([0, -c, n], [-0.75, 0, 0.6], take),
    palm: mix(mix([-1, 0, 0.1], open, up), [0, 1, 0], take),
    grip: t > 1.02 ? 0.12 : 0.55,
    help: 0, carry: carrying ? 1 : take,
    lean: track(s.lean, t), twist: track(s.twist, t) + take * 0.05, side: 0,
    up: track(s.up, t), fwd: track(s.fwd, t),
    step: track(s.step, t), lift: track(s.lift, t), heelL: 0, heelR: track(s.heel, t),
  };
}

function shot(t: number): ThrowPose {
  const f = track(P.fold, t) * 150 * D; const down = track(P.down, t);
  // laid back 55 degrees to begin with
  const a = f - 55 * D;
  const heel = track(P.heel, t);
  return {
    hand: [track(P.x, t), track(P.y, t), track(P.z, t)],
    elbow: mix([0.30, -1, 0.25], [0.4, -0.2, -1], down),
    tips: mix([0.08, Math.cos(a), Math.sin(a)], [0, -1, 0.15], down),
    palm: mix([0, -Math.sin(a), Math.cos(a)], [-1, 0, 0.1], down),
    grip: 0.22, help: track(P.help, t), carry: 0,
    lean: track(P.lean, t), twist: track(P.twist, t), side: track(P.side, t),
    up: track(P.up, t), fwd: 0, step: -0.02, lift: 0, heelL: heel, heelR: heel,
  };
}

/** `carrying`: more are waiting in the other hand. */
export function throwPose(kind: YardKind, t: number, carrying: boolean): ThrowPose {
  return kind === 'pong' ? shot(t) : swing(kind === 'cornhole' ? CORNHOLE : HORSESHOES, t, carrying);
}
export const hanging = (): V3 => [...HANG];

/** One pose on its way to another. */
export function between(a: ThrowPose, b: ThrowPose, k: number): ThrowPose {
  const out = { ...b } as Record<keyof ThrowPose, number | V3>;
  for (const key of Object.keys(b) as Array<keyof ThrowPose>) {
    const p = a[key]; const q = b[key];
    out[key] = Array.isArray(p) && Array.isArray(q) ? mix(p, q, k) : (p as number) + ((q as number) - (p as number)) * k;
  }
  return out as unknown as ThrowPose;
}
