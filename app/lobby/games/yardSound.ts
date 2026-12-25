// The knocks of the terrace games. Each is built the way the real thing rings:
// struck iron and moulded plastic sing on a few notes that die away at their own
// speeds, a bag of corn or a shoe in sand is a short burst of soft noise. They
// are worked out once, when first needed. Pure numbers, so the tests can check
// that none is ever harsh.

import { seededRandom } from '../lobbyMath';
import type { Sound } from './yardPhysics';

export type HitKind = Sound;
interface Ring { f: number; a: number; d: number }
interface Knock { rings: Ring[]; /** Noise: loudness, how fast it dies (s), how dull (0 to 1, higher is duller). */ noise: [number, number, number]; long: number; gain: number }
const r = (f: number, a: number, d: number): Ring => ({ f, a, d });

const KNOCKS: Record<HitKind, Knock> = {
  // iron on an iron stake: bright, not quite in tune with itself, ringing on
  stake: { rings: [r(1180, 0.5, 0.42), r(1193, 0.35, 0.5), r(2710, 0.5, 0.3), r(4270, 0.32, 0.2), r(5990, 0.2, 0.12), r(8150, 0.1, 0.06)], noise: [0.5, 0.004, 0.1], long: 1.4, gain: 0.5 },
  shoe: { rings: [r(1630, 0.5, 0.12), r(3110, 0.4, 0.08), r(5200, 0.2, 0.04)], noise: [0.4, 0.004, 0.2], long: 0.4, gain: 0.4 },
  // a big empty plastic can
  rim: { rings: [r(196, 0.7, 0.07), r(431, 0.6, 0.06), r(782, 0.4, 0.045), r(1340, 0.2, 0.03)], noise: [0.5, 0.008, 0.45], long: 0.4, gain: 0.7 },
  can: { rings: [r(128, 0.8, 0.10), r(287, 0.5, 0.07), r(512, 0.3, 0.05)], noise: [0.35, 0.012, 0.6], long: 0.45, gain: 0.6 },
  in: { rings: [r(104, 1, 0.16), r(214, 0.6, 0.12), r(388, 0.3, 0.07)], noise: [0.3, 0.03, 0.75], long: 0.6, gain: 0.75 },
  // corn in canvas, on plywood
  board: { rings: [r(112, 0.8, 0.05), r(238, 0.6, 0.04), r(455, 0.3, 0.025)], noise: [0.9, 0.02, 0.55], long: 0.3, gain: 0.8 },
  slide: { rings: [], noise: [0.5, 0.05, 0.5], long: 0.25, gain: 0.3 },
  hole: { rings: [r(92, 0.5, 0.07)], noise: [0.6, 0.06, 0.55], long: 0.35, gain: 0.55 },
  ground: { rings: [r(74, 0.7, 0.04)], noise: [0.7, 0.022, 0.75], long: 0.25, gain: 0.55 },
  grass: { rings: [r(88, 0.7, 0.045), r(171, 0.3, 0.03)], noise: [0.55, 0.018, 0.8], long: 0.25, gain: 0.5 },
  sand: { rings: [r(66, 0.6, 0.05)], noise: [0.9, 0.035, 0.35], long: 0.3, gain: 0.6 },
};

/** One knock, `take` 0 to 2 for a slightly different one each time. Always between -1 and 1. */
export function hitSound(kind: HitKind, rate: number, take: number): Float32Array<ArrayBuffer> {
  const k = KNOCKS[kind];
  const n = Math.floor(k.long * rate);
  const out = new Float32Array(n);
  const rand = seededRandom(kind.length * 131 + take * 17 + kind.charCodeAt(0));
  const rings = k.rings.map((q) => ({ w: 2 * Math.PI * q.f * (0.985 + rand() * 0.03), a: q.a * (0.8 + rand() * 0.4), d: q.d }));
  const [loud, dies, dull] = k.noise;
  let low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let v = 0;
    for (const q of rings) v += q.a * Math.sin(q.w * t) * Math.exp(-t / q.d);
    low += (rand() * 2 - 1 - low) * (1 - dull * 0.9);
    v += low * loud * Math.exp(-t / dies);
    // no click at either end
    out[i] = v * Math.min(1, t / 0.0008) * Math.min(1, (n - i) / (rate * 0.02));
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < n; i++) out[i] *= k.gain / (peak || 1);
  return out;
}
