// Long hair for the characters. Every character file comes with hair made by an
// artist (see wakeHair in Character.tsx): that is the crown, the parting and the
// hairline. What is added here grows out from under it: the lengths, the curls,
// the bangs, a ponytail or plaits. Each piece is a soft curved card carrying a
// whole bundle of real drawn strands with see-through gaps and thin ends, laid
// down over the head, neck and shoulders of that very character. The strands
// come from the artists' own hair pictures (public/lobby/hair/strands.webp).
// Built once per character and style, then shared.
//
// The hair is attached to the head at the roots and to the chest at the tips,
// so turning the head does not swing it through the shoulders, and it lags a
// little behind when its owner walks.

import * as THREE from 'three';
import { hairEdge, litAsHair } from './hairEdges';
import { seededRandom } from './lobbyMath';

export type HairCut = 'long' | 'bangs' | 'waves' | 'curls' | 'curlybangs' | 'ponytail' | 'braids' | 'afro' | 'puffs';
interface Shape { /** From the crown, in head heights. */ length: number; wave: number; curl: boolean; bangs: boolean; tied?: 'ponytail' | 'braids' | 'afro' | 'puffs' }
const SHAPES: Record<HairCut, Shape> = {
  long: { length: 2.55, wave: 0.16, curl: false, bangs: false },
  bangs: { length: 2.5, wave: 0.12, curl: false, bangs: true },
  waves: { length: 2.5, wave: 1, curl: false, bangs: false },
  curls: { length: 2.35, wave: 0.35, curl: true, bangs: false },
  curlybangs: { length: 2.3, wave: 0.35, curl: true, bangs: true },
  ponytail: { length: 2.4, wave: 0.45, curl: false, bangs: false, tied: 'ponytail' },
  afro: { length: 1, wave: 0, curl: true, bangs: false, tied: 'afro' },
  puffs: { length: 1, wave: 0, curl: true, bangs: false, tied: 'puffs' },
  braids: { length: 2.4, wave: 0, curl: false, bangs: false, tied: 'braids' },
};

export interface HairOptions {
  cut: HairCut;
  /** Under a hat: nothing may stand out from the crown. */
  hat: boolean;
  /** Nothing above this height shows (it is inside the hat). */
  hatY?: number;
  /** The character's own hair is combed back and tied: the lengths start lower, at the nape and behind the ears. */
  swept: boolean;
  /** Helmet or puffs that are part of the character: only the lengths below them are added. */
  belowOnly: boolean;
  /** Leave a few soft strands beside the face when the hair is tied up. */
  soft?: boolean;
  low?: boolean;
}
/** Phones and tablets get fewer cards. */
const smallDevice = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

// --- measuring the character ---------------------------------------------------

const AZ = 36; const EL = 18; const ROWS = 40;
interface Body {
  /** The middle of the skull, and how far the surface is from it in every direction. */
  c: THREE.Vector3; skull: Float32Array;

  top: number; base: number; h: number; hw: number;
  /** The neck's axis, and how far the body reaches from it at each height below the head. */
  nx: number; nz: number; rows: Float32Array; drop: number;
}
const TAU = Math.PI * 2;

function measure(model: THREE.Object3D, covered: boolean): Body | null {
  const bone = (n: string) => model.getObjectByName(n) ?? model.getObjectByName(`mixamorig${n}`);
  const head = bone('Head'); const neck = bone('Neck');
  if (!head || !neck) return null;
  model.updateMatrixWorld(true);
  const local = (o: THREE.Object3D) => model.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
  const hp = local(head); const np = local(neck);
  const pts: number[] = [];
  const v = new THREE.Vector3();
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh || m.userData.hair || /hair/i.test(m.name)) return;
    m.skeleton.update();
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      model.worldToLocal(v);
      if (v.y > hp.y - 0.75) pts.push(v.x, v.y, v.z);
    }
  });
  let top = -9; let minX = 9; let maxX = -9; let minZ = 9; let maxZ = -9;
  for (let i = 0; i < pts.length; i += 3) if (pts[i + 1] > hp.y) { top = Math.max(top, pts[i + 1]); minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i]); minZ = Math.min(minZ, pts[i + 2]); maxZ = Math.max(maxZ, pts[i + 2]); }
  const h = top - hp.y;
  if (!(h > 0.1)) return null;
  const c = new THREE.Vector3((minX + maxX) / 2, top - h * 0.46, (minZ + maxZ) / 2 - (maxZ - minZ) * 0.03);
  const skull = new Float32Array(AZ * EL);
  const rows = new Float32Array(AZ * ROWS); const drop = 0.7 / ROWS;
  for (let i = 0; i < pts.length; i += 3) {
    const [x, y, z] = [pts[i], pts[i + 1], pts[i + 2]];
    if (y > hp.y - 0.01) {
      const dx = x - c.x; const dy = y - c.y; const dz = z - c.z; const r = Math.hypot(dx, dy, dz);
      const a = Math.floor(((Math.atan2(dx, dz) / TAU + 1) % 1) * AZ) % AZ; const e = Math.min(EL - 1, Math.floor((Math.acos(Math.min(1, Math.max(-1, dy / r))) / Math.PI) * EL));
      skull[e * AZ + a] = Math.max(skull[e * AZ + a], r);
    }
    if (y < hp.y + 0.03 && Math.abs(x - np.x) < 0.165) {
      const dx = x - np.x; const dz = z - np.z; const r = Math.hypot(dx, dz);
      const a = Math.floor(((Math.atan2(dx, dz) / TAU + 1) % 1) * AZ) % AZ; const row = Math.min(ROWS - 1, Math.max(0, Math.floor((hp.y + 0.03 - y) / drop)));
      rows[row * AZ + a] = Math.max(rows[row * AZ + a], r);
    }
  }
  fill(skull, AZ, EL); fill(rows, AZ, ROWS);
  if (covered) {
    // puffs and helmets stand out from the head itself: the hair below them lies on the head
    const low = Array.from(skull.slice(AZ * 9, AZ * 13)).sort((p, q) => p - q); const most = low[Math.floor(low.length * 0.3)] * 1.02;
    for (let i = 0; i < skull.length; i++) skull[i] = Math.min(skull[i], most);
  }
  return { c, skull, top, base: hp.y, h, hw: (maxX - minX) / 2, nx: np.x, nz: np.z, rows, drop };
}
/** Fills the gaps between points, and smooths. The first axis wraps round. */
function fill(f: Float32Array, w: number, n: number) {
  for (let pass = 0; pass < 24; pass++) {
    let holes = 0; const was = f.slice();
    for (let y = 0; y < n; y++) for (let x = 0; x < w; x++) {
      if (was[y * w + x] > 0) continue;
      let s = 0; let k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy; if (yy < 0 || yy >= n) continue; const q = was[yy * w + ((x + dx + w) % w)]; if (q > 0) { s += q; k++; } }
      if (k) f[y * w + x] = s / k; else holes++;
    }
    if (!holes) break;
  }
  for (let pass = 0; pass < 2; pass++) {
    const was = f.slice();
    for (let y = 0; y < n; y++) for (let x = 0; x < w; x++) {
      let s = 0; let k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy; if (yy < 0 || yy >= n) continue; const g = dx || dy ? 1 : 2; s += was[yy * w + ((x + dx + w) % w)] * g; k += g; }
      f[y * w + x] = Math.max(was[y * w + x] * 0.985, s / k);
    }
  }
}
function sample(f: Float32Array, w: number, n: number, a: number, r: number): number {
  const x = ((a / TAU + 1) % 1) * w - 0.5; const y = Math.min(n - 1.001, Math.max(0, r - 0.5));
  const x0 = Math.floor(x); const y0 = Math.floor(y); const fx = x - x0; const fy = y - y0;
  const at = (i: number, j: number) => f[Math.min(n - 1, j) * w + ((i + w) % w)];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}
const skullAt = (b: Body, a: number, polar: number) => sample(b.skull, AZ, EL, a, (polar / Math.PI) * EL);
const bodyAt = (b: Body, a: number, y: number) => sample(b.rows, AZ, ROWS, a, (b.base + 0.03 - y) / b.drop);

const step = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Keeps a point outside the head, neck and shoulders by `gap`. */
function clear(b: Body, p: THREE.Vector3, gap: number) {
  const dx = p.x - b.c.x; const dy = p.y - b.c.y; const dz = p.z - b.c.z; const r = Math.hypot(dx, dy, dz) || 1e-5;
  if (p.y > b.base + b.h * 0.04) {
    const want = skullAt(b, Math.atan2(dx, dz), Math.acos(Math.min(1, Math.max(-1, dy / r)))) + gap;
    if (r < want) { const k = want / r; p.set(b.c.x + dx * k, b.c.y + dy * Math.min(k, 1.25), b.c.z + dz * k); }
  }
  if (p.y < b.base + 0.03) {
    const nx = p.x - b.nx; const nz = p.z - b.nz; const n = Math.hypot(nx, nz) || 1e-5;
    const want = Math.min(0.24, bodyAt(b, Math.atan2(nx, nz), p.y)) + gap;
    if (n < want) { p.x = b.nx + (nx / n) * want; p.z = b.nz + (nz / n) * want; }
  }
}

// --- cards ---------------------------------------------------------------------

/** Where each bundle of strands is in the picture: left, top, width, height (roots at the top). */
const P = 1 / 1024;
const strip = (i: number, row: 0 | 1): Strip => [(i * 170 + 12) * P, (row ? 516 : 4) * P, 144 * P, 498 * P];
type Strip = readonly [number, number, number, number];
const STRAIGHT = [strip(0, 0), strip(1, 0), strip(5, 0)]; const LOOSE = [strip(1, 0), strip(2, 0), strip(4, 0)]; const THIN = [strip(3, 0)];
const CURLS = [strip(0, 1), strip(1, 1), strip(2, 1), strip(3, 1)];
/** The lower half of a curl, for short ones. */
const TIGHT: Strip[] = [0, 1, 2, 3].map((i) => [(i * 170 + 12) * P, (516 + 150) * P, 144 * P, 330 * P] as const);
const FRINGE: Strip[] = [[(4 * 170 + 10) * P, 516 * P, 148 * P, 238 * P], [(4 * 170 + 10) * P, 768 * P, 148 * P, 246 * P]];
const WISP: Strip = [(5 * 170 + 10) * P, 768 * P, 148 * P, 246 * P];

interface Card { pts: THREE.Vector3[]; width: number; strip: Strip; /** 0 deep underneath, 1 on top. */ layer: number; /** Follows the body's curve at this distance from it. */ gap: number; /** Narrower at the end than in the middle (1 is not at all). */ tip: number; /** Turns round itself on the way down (radians). */ turn?: number; flip?: boolean; free?: boolean; /** Part of a ball round this point: lit as one round shape. */ round?: THREE.Vector3 }

const DOWN = new THREE.Vector3(0, -1, 0);
const o1 = new THREE.Vector3();

/** A point on the scalp: round the head by `a` (0 is the face), at `share` of its height. */
function onScalp(b: Body, a: number, share: number, out: number): THREE.Vector3 {
  const y = b.base + b.h * share; const polar = Math.acos(Math.min(0.999, Math.max(-0.999, (y - b.c.y) / (b.top - b.c.y))));
  const r = skullAt(b, a, polar) + out;
  return new THREE.Vector3(b.c.x + Math.sin(a) * Math.sin(polar) * r, b.c.y + Math.cos(polar) * r, b.c.z + Math.cos(a) * Math.sin(polar) * r);
}

/** Hair falling from `p`: down over the head, then the neck, and on over the shoulder to rest round `rest`. */
function fall(b: Body, p0: THREE.Vector3, L: number, seg: number, gap: number, rest: number): THREE.Vector3[] {
  const pts = [p0.clone()]; const p = p0.clone(); const ds = L / seg;
  // it sets off along the head
  o1.copy(p).sub(b.c).normalize(); const d = DOWN.clone().addScaledVector(o1, 0.96 * o1.y).normalize();
  for (let i = 1; i <= seg; i++) {
    const was = p.clone();
    d.lerp(DOWN, 0.10 + 0.35 * step(b.top - b.h * 0.1, b.base + b.h * 0.4, p.y)).normalize(); p.addScaledVector(d, ds);
    if (p.y < b.base + b.h * 0.10) {
      const nx = p.x - b.nx; const nz = p.z - b.nz; const n = Math.hypot(nx, nz); let a = Math.atan2(nx, nz); let e = rest - a;
      if (e > Math.PI) e -= TAU; if (e < -Math.PI) e += TAU;
      a += e * Math.min(0.5, 3.4 * ds / b.h);
      const want = Math.max(bodyAt(b, a, p.y), b.hw * 0.72) + gap; const k = n > want ? 1 - (1 - want / n) * Math.min(0.6, 2.2 * ds / b.h) : 1;
      p.x = b.nx + Math.sin(a) * n * k; p.z = b.nz + Math.cos(a) * n * k;
    } else {
      // it lies on the head, it does not stand off it
      o1.copy(p).sub(b.c); const r = o1.length(); const want = skullAt(b, Math.atan2(o1.x, o1.z), Math.acos(Math.min(1, Math.max(-1, o1.y / r)))) + gap;
      if (r > want) { const k = 1 - (1 - want / r) * 0.5; p.x = b.c.x + o1.x * k; p.z = b.c.z + o1.z * k; }
    }
    clear(b, p, gap);
    d.add(p.clone().sub(was).multiplyScalar(0.9 / ds)).normalize();
    pts.push(p.clone());
  }
  // no kinks
  for (let pass = 0; pass < 3; pass++) {
    const q = pts.map((x) => x.clone());
    for (let i = 1; i < seg; i++) { pts[i].copy(q[i - 1]).add(q[i + 1]).multiplyScalar(0.25).addScaledVector(q[i], 0.5); clear(b, pts[i], gap * 0.8); }
  }
  return pts;
}
/** Soft waves, all the neighbours moving together. */
function wavy(b: Body, pts: THREE.Vector3[], L: number, size: number, phase: number, pitch: number, big: number) {
  const src = pts.map((q) => q.clone()); const n = pts.length - 1; const t = new THREE.Vector3(); const o = new THREE.Vector3(); const s = new THREE.Vector3();
  for (let i = 1; i <= n; i++) {
    const k = i / n; t.copy(src[Math.min(n, i + 1)]).sub(src[i - 1]).normalize(); outward(b, src[i], o); s.crossVectors(t, o).normalize(); o.crossVectors(s, t).normalize();
    const an = phase + (k * L / (pitch * big)) * TAU; const r = size * big * step(0.06, 0.5, k);
    pts[i].addScaledVector(s, Math.sin(an) * r).addScaledVector(o, (Math.cos(an) * 0.5 + 0.5) * r);
  }
}

function lay(b: Body, shape: Shape, opt: HairOptions): Card[] {
  const rand = seededRandom(71); const cards: Card[] = []; const big = Math.min(1.25, b.h / 0.235); const few = opt.low ? 0.72 : 1;
  const floor = b.top - shape.length * Math.min(0.29, b.h);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length) % list.length];
  const sides = () => { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const p = onScalp(b, s * (1.02 + 0.09 * i), 0.66 - 0.05 * i, 0.003 * big); const L = (p.y - floor) * (0.62 + 0.1 * i);
      const pts = fall(b, p, L, 18, (0.006 + 0.004 * i) * big, s * (0.55 + 0.1 * i)); wavy(b, pts, L, shape.curl ? 0.010 : 0.006 + 0.005 * shape.wave, i * 0.5, 0.13, big);
      cards.push({ pts, width: 0.024 * big, strip: shape.curl ? pick(LOOSE) : pick(STRAIGHT), layer: 0.9 + 0.1 * i, gap: 0.006 * big, tip: 0.5, turn: shape.curl ? s * 6 : 0, free: shape.curl });
  } };
  if (!shape.tied) {
    // from the inside out; the deepest give body, the top ones carry the strands you see
    const layers: Array<[number, number, number, number]> = shape.curl
      ? [[0.15, 24, 0.060, 0.004], [0.45, 34, 0.050, 0.010], [0.75, 38, 0.046, 0.016], [1, 34, 0.042, 0.022]]
      : [[0.15, 24, 0.062, 0.003], [0.5, 26, 0.056, 0.007], [0.8, 26, 0.050, 0.011], [1, 24, 0.044, 0.015]];
    const from = opt.swept ? 1.74 : opt.belowOnly ? 1.35 : 1.0; // round the head, where it starts beside the face
    for (const [layer, n0, width, gap] of layers) {
      const n = Math.round(n0 * few);
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5 + (rand() - 0.5) * 0.7) / n) * 2 - 1; const s = u < 0 ? -1 : 1; const a = s * (from + (Math.PI - from) * (1 - Math.abs(u)));
        const back = step(1.7, 2.6, Math.abs(a));
        const share = opt.swept ? 0.40 - 0.16 * back + 0.07 * rand() : opt.belowOnly ? 0.36 - 0.06 * back + 0.05 * rand() : 0.60 - 0.12 * back + (layer > 0.4 ? 0.10 : 0) * rand();
        const p = onScalp(b, a, share, gap * 0.5 * big);
        const L = Math.max(0.12, (p.y - floor) * (1.02 - 0.16 * rand()));
        // beside the face it comes forward over the shoulder; the rest goes down the back
        const front = Math.abs(a) < (opt.swept ? 2.0 : 1.62) + (rand() - 0.5) * 0.24;
        const rest = front ? s * (0.42 + 0.50 * rand()) : s * Math.min(3.1, Math.max(2.25, Math.abs(a) + (rand() - 0.4) * 0.35));
        const seg = shape.curl ? 22 : shape.wave > 0.5 ? 20 : 13; const pts = fall(b, p, L, seg, gap * big, rest);
        if (shape.curl) {
          const loose = rand() < 0.45;
          wavy(b, pts, L, loose ? 0.010 : 0.005, rand() * TAU, 0.075, big);
          cards.push({ pts, width: width * big * (loose ? 0.62 : 1.15), strip: loose ? pick(LOOSE) : pick(CURLS), layer: layer * (0.8 + 0.3 * rand()), gap: gap * big, tip: loose ? 0.6 : 1, turn: loose ? (rand() < 0.5 ? 1 : -1) * (5 + 3 * rand()) : (rand() - 0.5) * 1.6, flip: rand() < 0.5, free: true });
        } else {
          wavy(b, pts, L, shape.wave * 0.011, Math.abs(a) * 1.7 + rand() * 0.5, 0.15, big);
          cards.push({ pts, width: width * big, strip: pick(shape.wave > 0.5 ? LOOSE : STRAIGHT), layer: layer * (0.85 + 0.25 * rand()), gap: gap * big, tip: 0.74, flip: rand() < 0.5 });
        }
      }
    }
    // and over the crown, so short layers on top run on into the lengths
    if (!opt.swept && !opt.belowOnly) {
      const over = { ...b, skull: b.skull.map((r) => r + 0.021 * big) }; const n = Math.round((shape.curl ? 26 : 30) * few); const edge = 1.95;
      for (let i = 0; i < n; i++) {
        const u = ((i + rand()) / n) * 2 - 1; const s = u < 0 ? -1 : 1; const a = s * (edge + (Math.PI - edge) * (1 - Math.abs(u))); const gap = (0.001 + 0.007 * rand()) * big * (opt.hat ? 0.3 : 1);
        const p = onScalp(over, a, 0.62 + 0.33 * rand() * step(edge - 0.1, 2.6, Math.abs(a)), gap); const L = (p.y - floor) * (0.98 - 0.16 * rand()); const seg = shape.curl ? 26 : 20;
        const front = Math.abs(a) < 1.5 + (rand() - 0.5) * 0.24; const rest = front ? s * (0.42 + 0.5 * rand()) : s * Math.min(3.1, Math.max(2.25, Math.abs(a) + (rand() - 0.4) * 0.35));
        const pts = fall(over, p, L, seg, gap + 0.004 * big, rest); wavy(b, pts, L, shape.curl ? 0.006 : shape.wave * 0.010, Math.abs(a) * 1.7 + rand() * 0.5, shape.curl ? 0.075 : 0.15, big);
        cards.push({ pts, width: (shape.curl ? 0.052 : 0.046) * big, strip: pick(shape.curl ? CURLS : shape.wave > 0.5 ? LOOSE : STRAIGHT), layer: 0.9 + 0.2 * rand(), gap: 0.004, tip: 0.74, turn: shape.curl ? (rand() - 0.5) * 1.6 : 0, flip: rand() < 0.5, free: shape.curl });
      }
    }
    // single strands that got away, on top of everything
    if (!opt.belowOnly) for (let i = 0; i < Math.round(12 * few); i++) {
      const s = i % 2 ? 1 : -1; const a = s * (from + 0.1 + (Math.PI - from - 0.1) * rand()); const p = onScalp(b, a, opt.swept || opt.belowOnly ? 0.32 : 0.62, 0.012 * big); const L = (p.y - floor) * (0.95 + 0.12 * rand());
      const pts = fall(b, p, L, 16, 0.020 * big, Math.abs(a) < 1.8 ? s * 0.8 : a); wavy(b, pts, L, 0.008 + 0.006 * shape.wave, rand() * TAU, 0.17, big);
      cards.push({ pts, width: 0.05 * big, strip: pick(THIN), layer: 1.1, gap: 0.02 * big, tip: 1, flip: rand() < 0.5 });
    }
    // a few soft pieces beside the face when the rest is combed back
    if (opt.swept) sides();
  } else { tie(b, shape, opt, cards, rand, big, few, floor, pick); if (opt.soft && shape.tied !== 'afro' && shape.tied !== 'puffs') sides(); }
  if (shape.bangs && !opt.belowOnly) {
    // combed forward from the crown, stopping above the eyes, longer toward the temples
    for (let l = 0; l < 3; l++) { const n = Math.round([11, 11, 9][l]); for (let i = 0; i < n; i++) {
      const u = ((i + 0.5 + (rand() - 0.5) * 0.7) / n) * 2 - 1; const lift = (0.010 + 0.004 * l) * big;
      const p = onScalp(b, u * 1.05, 0.965 - 0.10 * u * u, lift); const to = onScalp(b, u * 0.98, 0.575 - 0.16 * Math.pow(Math.abs(u), 2.4) + 0.03 * rand(), lift * 0.7);
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 9; k++) { const q = k / 9; const x = p.clone().lerp(to, q); const dir = x.sub(b.c); const r = dir.length(); const want = skullAt(b, Math.atan2(dir.x, dir.z), Math.acos(dir.y / r)) + lift * (1.1 + 0.5 * Math.sin(q * 2.6) - 0.5 * q); pts.push(b.c.clone().addScaledVector(dir, want / r)); pts[k].x += Math.sin(q * 2.6) * 0.006 * u * big; }
      cards.push({ pts, width: (l === 2 ? 0.040 : 0.046) * big, strip: l === 2 ? WISP : pick(FRINGE), layer: 0.6 + 0.2 * l, gap: lift, tip: shape.curl ? 0.6 : 0.9, turn: shape.curl ? (rand() - 0.5) * 3 : 0, flip: rand() < 0.5 });
    } }
  }
  return cards;
}

/** A ponytail from the crown, or two plaits over the shoulders. */
function tie(b: Body, shape: Shape, opt: HairOptions, cards: Card[], rand: () => number, big: number, few: number, floor: number, pick: <T>(list: readonly T[]) => T) {
  if (shape.tied === 'afro' || shape.tied === 'puffs') {
    // thousands of tiny curls, standing out in every direction to one soft round shape
    const puff = shape.tied === 'puffs'; const balls = puff ? [-1, 1].map((s) => ({ o: onScalp(b, s * 1.75, 0.93, b.hw * 0.36), r: b.hw * 0.56 })) : [{ o: b.c.clone().add(new THREE.Vector3(0, b.h * 0.10, -b.hw * 0.10)), r: b.hw * 1.80 }];
    const up = new THREE.Vector3(); const side = new THREE.Vector3();
    for (const { o, r } of balls) {
      const n = Math.round((puff ? 130 : 620) * few);
      for (let i = 0; i < n; i++) {
        // spread evenly over a ball
        const y = 1 - (2 * (i + 0.5)) / n; const ring = Math.sqrt(1 - y * y); const an = i * 2.39996 + rand() * 0.3; const d = new THREE.Vector3(Math.sin(an) * ring, y, Math.cos(an) * ring);
        if (!puff) {
          // it starts at the hairline: nothing on the face, the ears stay half covered, and it closes at the nape
          const a = Math.atan2(d.x, d.z); const low = Math.abs(a) < 0.95 ? 0.44 - 0.10 * Math.abs(a) : Math.abs(a) < 1.25 ? 0.16 : Math.abs(a) < 1.75 ? -0.10 : -0.46;
          if (y < low + 0.10 * (rand() - 0.5)) continue;
        }
        const deep = i % 3 === 0; const size = r * (deep ? 0.88 : 0.95 + 0.06 * rand()); const root = puff ? o.clone().addScaledVector(d, r * 0.12) : (() => { const q = skullAt(b, Math.atan2(d.x, d.z), Math.acos(d.y)) ; return b.c.clone().addScaledVector(d, q); })();
        const end = o.clone().addScaledVector(d, size); side.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(d).normalize(); up.crossVectors(d, side);
        const pts: THREE.Vector3[] = []; const L = end.distanceTo(root); const turn = rand() * TAU;
        for (let k = 0; k <= 7; k++) { const q = k / 7; const w = 0.006 * big * step(0.1, 0.5, q); pts.push(root.clone().lerp(end, q).addScaledVector(side, Math.cos(q * L * 95 + turn) * w + (q * q) * 0.012 * big).addScaledVector(up, Math.sin(q * L * 95 + turn) * w)); }
        cards.push({ pts, width: 0.044 * big, strip: pick(TIGHT), layer: deep ? 0.25 : 0.75 + 0.35 * rand(), gap: 0, tip: 1.25, free: true, turn: (rand() - 0.5) * 3, flip: rand() < 0.5, round: o });
      }
    }
    return;
  }
  if (shape.tied === 'ponytail') {
    const o = onScalp(b, Math.PI, opt.hat ? 0.34 : 0.62, 0.012 * big); const out = o.clone().sub(b.c).setY(0).normalize();
    for (let i = 0; i < Math.round(46 * few); i++) {
      const an = rand() * TAU; const rr = Math.sqrt((i + 1) / 46); const L = (o.y - floor) * (1.0 + 0.14 * rand()); const m = 18; const pts: THREE.Vector3[] = []; const p = o.clone(); const d = out.clone().add(new THREE.Vector3(0, 0.35, 0)).normalize();
      for (let k = 0; k <= m; k++) {
        const q = k / m; const fat = b.hw * 0.40 * Math.sin(Math.min(1, q * 2.4 + 0.10) * 1.57) * (1 - 0.35 * q); const s = p.clone(); s.x += Math.cos(an) * rr * fat; s.z += Math.sin(an) * rr * fat * 0.6;
        clear(b, s, 0.006 * big); pts.push(s); d.lerp(DOWN, 0.27).normalize(); p.addScaledVector(d, L / m); clear(b, p, 0.03 * big);
      }
      wavy(b, pts, L, shape.wave * 0.012, an * 0.25, 0.17, big);
      cards.push({ pts, width: 0.046 * big, strip: pick(LOOSE), layer: 0.3 + 0.75 * rr, gap: 0.01, tip: 0.7, flip: rand() < 0.5 });
    }
    return;
  }
  for (const s of [-1, 1]) {
    const o = onScalp(b, s * 2.15, 0.28, 0.010 * big); const L = o.y - floor; const m = 40; const path = fall(b, o, L, m, 0.020 * big, s * 0.72);
    const f = new THREE.Vector3(); const u = new THREE.Vector3(); const t = new THREE.Vector3();
    for (let strand = 0; strand < 3; strand++) for (let j = 0; j < (opt.low ? 2 : 3); j++) {
      const pts = path.map((q, k) => {
        t.copy(path[Math.min(m, k + 1)]).sub(path[Math.max(0, k - 1)]).normalize(); outward(b, q, f); u.crossVectors(t, f).normalize();
        const an = (k / m) * 34 + (strand * TAU) / 3; const w = 0.0150 * big * (1 - 0.40 * (k / m));
        return q.clone().addScaledVector(u, Math.sin(an) * w + (j - 1) * w * 0.25).addScaledVector(f, Math.sin(an * 2) * w * 0.55 + j * w * 0.22);
      });
      cards.push({ pts, width: 0.026 * big, strip: pick(STRAIGHT), layer: 0.7 + 0.2 * j, gap: 0.01, tip: 0.8, free: true });
    }
  }
}

function outward(b: Body, p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const k = step(b.base + b.h * 0.35, b.base - 0.02, p.y);
  out.set(p.x - b.c.x, (p.y - b.c.y) * (1 - k), p.z - b.c.z);
  if (k > 0) { out.x += (p.x - b.nx - out.x) * k; out.z += (p.z - b.nz - out.z) * k; }
  return out.normalize();
}

/** All the cards as one mesh. */
function weave(b: Body, all: Card[], hatY = Infinity): THREE.BufferGeometry {
  // every third card comes first: someone far away is drawn with only those
  const cards = [0, 1, 2].flatMap((r) => all.filter((_, i) => i % 3 === r)); const near = Math.ceil(all.length / 3); const C = 4;
  let nv = 0; let ni = 0; let far = 0;
  cards.forEach((l, i) => { nv += l.pts.length * C; ni += l.pts.filter((p, n) => n && p.y < hatY).length * (C - 1) * 6; if (i < near) far = ni; });
  const pos = new Float32Array(nv * 3); const nor = new Float32Array(nv * 3); const uv = new Float32Array(nv * 2); const flow = new Float32Array(nv * 4); const along = new Float32Array(nv);
  const si = new Uint16Array(nv * 4); const sw = new Float32Array(nv * 4); const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const t = new THREE.Vector3(); const o = new THREE.Vector3(); const s = new THREE.Vector3(); const q = new THREE.Vector3(); const x = new THREE.Vector3(); let v = 0; let w = 0;
  for (const l of cards) {
    const n = l.pts.length; const first = v;
    for (let i = 0; i < n; i++) {
      const p = l.pts[i]; const k = i / (n - 1);
      t.copy(l.pts[Math.min(n - 1, i + 1)]).sub(l.pts[Math.max(0, i - 1)]).normalize();
      if (l.round) o.set(Math.sin(i * 1.7 + p.x * 90), Math.cos(p.y * 90), Math.sin(p.z * 90)); else outward(b, p, o); s.crossVectors(t, o); if (s.lengthSq() < 1e-6) s.set(1, 0, 0); s.normalize(); o.crossVectors(s, t).normalize();
      const an = (l.turn ?? 0) * k * k; q.copy(s).multiplyScalar(Math.cos(an)).addScaledVector(o, Math.sin(an));
      const half = (l.width / 2) * (1 - (1 - l.tip) * k * k);
      // the head carries the roots, the chest the tips
      const chest = 0.86 * step(b.base + b.h * 0.10, b.base - b.h * 0.75, p.y);
      for (let c = 0; c < C; c++) {
        const e = (c / (C - 1)) * 2 - 1; const at = v * 3;
        x.copy(p).addScaledVector(q, e * half);
        // the edges follow the head and shoulders round, they do not stick out flat
        if (!l.free) { x.addScaledVector(o, -half * e * e * 0.32); clear(b, x, l.gap * 0.6); } else x.addScaledVector(o, -half * e * e * 0.2);
        pos[at] = x.x; pos[at + 1] = x.y; pos[at + 2] = x.z;
        if (l.round) { const r = x.clone().sub(l.round).normalize(); nor[at] = r.x; nor[at + 1] = r.y; nor[at + 2] = r.z; }
        else {
        const nx = o.x + q.x * e * 0.45; const ny = o.y + q.y * e * 0.45; const nz = o.z + q.z * e * 0.45; const m = Math.hypot(nx, ny, nz) || 1;
        nor[at] = nx / m; nor[at + 1] = ny / m; nor[at + 2] = nz / m;
        }
        const side = l.flip ? 1 - c / (C - 1) : c / (C - 1);
        uv[v * 2] = l.strip[0] + l.strip[2] * side; uv[v * 2 + 1] = 1 - (l.strip[1] + l.strip[3] * k);
        flow[v * 4] = t.x; flow[v * 4 + 1] = t.y; flow[v * 4 + 2] = t.z; flow[v * 4 + 3] = l.layer; along[v] = k;
        si[v * 4] = 0; si[v * 4 + 1] = 1; sw[v * 4] = 1 - chest; sw[v * 4 + 1] = chest;
        v++;
      }
      if (i && l.pts[i].y < hatY) for (let c = 0; c < C - 1; c++) { const a = first + (i - 1) * C + c; idx[w++] = a; idx[w++] = a + 1; idx[w++] = a + C; idx[w++] = a + 1; idx[w++] = a + C + 1; idx[w++] = a + C; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('flow', new THREE.BufferAttribute(flow, 4)); g.setAttribute('along', new THREE.BufferAttribute(along, 1));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.userData.far = far;
  return g;
}

// --- the look of it -------------------------------------------------------------

let strands: THREE.Texture | null = null;
const loaded = { yes: false };
/** The strands, loaded the first time anyone needs them. */
export function strandTexture(): THREE.Texture {
  if (strands) return strands;
  strands = new THREE.TextureLoader().load('/lobby/hair/strands.webp', () => { loaded.yes = true; });
  strands.colorSpace = THREE.NoColorSpace; strands.anisotropy = 8;
  return strands;
}
function hairMaterial(hex: string): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.7, metalness: 0, envMapIntensity: 0.5, map: strandTexture(), alphaTest: 0.32, side: THREE.DoubleSide });
  hairEdge(mat);
  const lag = { value: new THREE.Vector3() }; const time = { value: 0 };
  mat.userData.lag = lag.value; mat.userData.time = time;
  mat.onBeforeCompile = (sh) => {
    litAsHair(sh);
    sh.uniforms.lag = lag; sh.uniforms.hairT = time;
    sh.vertexShader = `attribute vec4 flow; attribute float along; varying vec3 vFlow; varying float vLayer; varying float vAlong; uniform vec3 lag; uniform float hairT;\n${sh.vertexShader}`
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
        vec3 strandWay = flow.xyz;
        #ifdef USE_SKINNING
          strandWay = (skinMatrix * vec4(strandWay, 0.0)).xyz;
        #endif
        vFlow = normalMatrix * strandWay; vLayer = flow.w; vAlong = along;`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        float loose = along * along * step(0.3, skinWeight.y + 0.3);
        transformed += (lag + 0.0035 * vec3(sin(hairT * 1.3 + position.x * 9.0), 0.0, sin(hairT * 1.1 + position.x * 7.0 + 1.0))) * loose;`);
    sh.fragmentShader = `varying vec3 vFlow; varying float vLayer; varying float vAlong;\n${sh.fragmentShader}`
      .replace('#include <map_fragment>', `
        vec4 lock = texture2D(map, vMapUv);
        // small on screen, thin strands would vanish: keep them
        vec2 texel = vMapUv * 1024.0; float mip = max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
        diffuseColor.a = min(1.0, lock.a * (1.0 + 0.35 * mip));
        float strand = lock.r;
        // the roots come in strand by strand, not in a line
        diffuseColor.a *= smoothstep(0.0, 0.05, vAlong + (fract(sin(floor(vMapUv.x * 512.0) * 12.9898) * 43758.5453) - 0.75) * 0.07);
        float under = mix(0.62, 1.0, smoothstep(0.0, 0.9, vLayer));
        // darker at the roots, a little lighter toward the ends
        diffuseColor.rgb *= (0.25 + 1.25 * strand) * under * mix(0.78, 1.16, smoothstep(0.0, 0.8, vAlong));`)
      .replace('#include <opaque_fragment>', `
        // the band of light across hair: brightest where the strands are square to the light
        vec3 hT = normalize(vFlow); vec3 hV = normalize(vViewPosition);
        vec3 hH = normalize(hV + normalize(vec3(0.15, 0.95, 0.45)));
        float jitter = (strand - 0.6) * 0.35;
        float c1 = dot(hT, hH) + jitter; float c2 = dot(hT, hH) + jitter + 0.16;
        float s1 = pow(sqrt(max(0.0, 1.0 - c1 * c1)), 80.0); float s2 = pow(sqrt(max(0.0, 1.0 - c2 * c2)), 22.0);
        vec3 lightOn = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(0.02));
        outgoingLight += lightOn * under * strand * (vec3(0.045) * s1 + (diffuse * 0.35 + 0.008) * s2);
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'lobby-hair-5';
  return mat;
}

const woven = new Map<string, THREE.BufferGeometry>();
/** Gives a figure its hair. `who` names the character (for sharing); the figure must be in its rest pose. */
export function addHair(model: THREE.Object3D, who: string, hex: string, wanted: HairOptions): THREE.SkinnedMesh | null {
  const bone = (n: string) => (model.getObjectByName(n) ?? model.getObjectByName(`mixamorig${n}`)) as THREE.Bone | undefined;
  const opt = { ...wanted, low: wanted.low ?? smallDevice() };
  const head = bone('Head'); const chest = bone('Spine2') ?? bone('Spine1');
  if (!head || !chest) return null;
  const key = `${who}|${opt.cut}|${opt.hat}|${opt.swept}|${opt.belowOnly}|${!!opt.low}`;
  let g = woven.get(key);
  if (!g) {
    const t0 = performance.now();
    const b = measure(model, opt.belowOnly);
    if (!b) return null;
    g = weave(b, lay(b, SHAPES[opt.cut], opt), opt.hatY);
    woven.set(key, g);
    if (process.env.NODE_ENV === 'development') console.info(`hair ${key}: ${g.index!.count / 3 | 0} triangles, ${(performance.now() - t0).toFixed(0)} ms`);
  }
  const mat = hairMaterial(hex);
  const mesh = new THREE.SkinnedMesh(g, mat);
  mesh.name = 'LongHair'; mesh.userData.hair = true; mesh.frustumCulled = false;
  model.add(mesh);
  model.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([head, chest]), mesh.matrixWorld);
  // it trails a little behind its owner
  const last = new THREE.Vector3(); const now = new THREE.Vector3(); const pull = new THREE.Vector3(); const turn = new THREE.Quaternion(); let at = -1;
  const lag = mat.userData.lag as THREE.Vector3; const time = mat.userData.time as { value: number };
  const eye = new THREE.Vector3(); const shared = g;
  mesh.onBeforeRender = (_r, _s, camera) => {
    // a third of the locks is plenty across the room
    const away = eye.setFromMatrixPosition(camera.matrixWorld).distanceToSquared(now.setFromMatrixPosition(head.matrixWorld));
    shared.setDrawRange(0, !loaded.yes ? 0 : away > 81 ? shared.userData.far as number : Infinity);
    const t = performance.now() / 1000; const dt = t - at;
    if (dt < 0.004) return;
    time.value = t % 1000; now.setFromMatrixPosition(head.matrixWorld);
    if (at < 0 || dt > 0.25) lag.set(0, 0, 0);
    else {
      pull.copy(last).sub(now).divideScalar(dt).clampLength(0, 3).multiplyScalar(0.028);
      pull.applyQuaternion(model.getWorldQuaternion(turn).invert());
      lag.lerp(pull, Math.min(1, dt * 6));
    }
    last.copy(now); at = t;
  };
  return mesh;
}
