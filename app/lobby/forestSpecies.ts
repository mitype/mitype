// The plants of the glowing forest, each an original Seven Oaks design. They
// are real shapes (petals, ribs, gills, curled stems), not pictures, so they
// hold up when you lean in close.

import * as THREE from 'three';
import { Shape, v3 } from './forestKit';
import { seededRandom } from './lobbyMath';

/** 0: close up, 1: a few steps away, 2: across the water. */
export type Level = 0 | 1 | 2;

const K = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const UP = v3(0, 1, 0);
const ONE = K('#ffffff');
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Glass bulb: a leaning teardrop, clear at the tip, lit from its heart. About 0.5 m. */
export function glassBulb(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const lean = (y: number): [number, number] => [0.34 * y * y, 0.05 * Math.sin(y * 7)];
  // a clear outer skin, dim, with fine ribs in the glass
  s.lathe([[0.024, 0], [0.032, 0.04], [0.095, 0.11], [0.140, 0.21], [0.132, 0.32], [0.082, 0.42], [0.034, 0.49], [0.012, 0.54], [0.002, 0.565]], l === 2 ? 8 : low ? 14 : 26,
    (k) => K('#4aa0a8', 0.10 + 0.05 * k), (k) => 0.09 + 0.30 * Math.exp(-Math.pow((k - 0.32) / 0.2, 2)) + 0.12 * smooth(0.88, 1, k), (a, k) => 1 + 0.05 * Math.cos(a * 8) * Math.sin(k * 3.1), 0.2, lean);
  // the burning thread inside shows as a bright band low in the bulb
  s.lathe([[0.03, 0.075], [0.102, 0.115], [0.1235, 0.15], [0.1435, 0.205], [0.1425, 0.235], [0.139, 0.262]], l === 2 ? 8 : low ? 14 : 26, () => K('#4aa0a8', 0.1), (k) => 0.16 + 0.75 * Math.pow(Math.sin(k * 3.1416), 2), (a, k) => 1 + 0.05 * Math.cos(a * 8) * Math.sin((0.2 + k * 0.3) * 3.1), 0.2, lean);
  // a ruff of dark leaves where it leaves the ground
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05;
    const d = v3(Math.cos(a), 0, Math.sin(a));
    s.blade([v3(0, 0.01, 0), d.clone().multiplyScalar(0.09).setY(0.08), d.clone().multiplyScalar(0.2).setY(0.07 + 0.03 * (i % 2)), d.clone().multiplyScalar(0.27).setY(0.0)], (t) => 0.036 * Math.sin(Math.min(1, t * 1.15) * 2.9 + 0.15), 0.3, 2, low ? 3 : 5, UP, (_u, t) => K('#24584a', 0.6 + 0.5 * t), () => 0);
  }
  return s;
}

/** Bonnet mushroom: ridged cap, glowing gills, a pale bending stem. 1 unit is the height. */
function bonnet(s: Shape, x: number, z: number, h: number, r: number, bx: number, bz: number, l: Level) {
  const low = l > 0;
  const from = s.count;
  const sides = l === 2 ? 6 : low ? 10 : 18;
  const top = v3(bx, h, bz);
  s.tube([v3(0, 0, 0), v3(bx * 0.05, h * 0.35, bz * 0.05), v3(bx * 0.45, h * 0.72, bz * 0.45), top], (t) => r * (0.17 - 0.05 * t + 0.08 * Math.exp(-t * 14)), l === 2 ? 3 : low ? 4 : 8, l === 2 ? 2 : low ? 4 : 8, () => K('#c9d8d2', 0.62), (t) => 0.10 + 0.55 * t * t * t, (t) => t * 0.3);
  const cap = new Shape();
  const n = 26;
  cap.lathe(l === 2 ? [[r, 0], [r * 0.75, r * 0.6], [0.0005, r * 0.96]] : low ? [[r, -0.02 * r], [r * 0.9, r * 0.38], [r * 0.5, r * 0.78], [0.0005, r * 0.965]] : [[r * 1.0, -0.02 * r], [r * 0.985, r * 0.10], [r * 0.86, r * 0.42], [r * 0.62, r * 0.70], [r * 0.32, r * 0.87], [r * 0.1, r * 0.95], [0.0005, r * 0.965]], sides,
    (k) => K(k < 0.25 ? '#8d9a96' : '#6d6a62', 0.55 + 0.25 * k), (k) => 0.20 * Math.exp(-k * 7), (a, k) => 1 + 0.022 * Math.cos(a * n) * (1 - k), 0.3);
  // gills: light pours out here
  cap.lathe(low ? [[r * 0.12, r * 0.42], [r * 0.62, r * 0.26], [r * 0.995, -0.02 * r]] : [[r * 0.12, r * 0.42], [r * 0.3, r * 0.40], [r * 0.62, r * 0.26], [r * 0.88, r * 0.07], [r * 0.995, -0.02 * r]], sides, () => K('#dff6f4', 0.6), (k) => 1.05 - 0.5 * k, undefined, 0.3);
  const tilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(bz * 0.9 / h * 0.6, 0, -bx * 0.9 / h * 0.6)).setPosition(top.x, top.y - r * 0.2, top.z);
  s.join(cap, tilt);
  s.move(new THREE.Matrix4().makeTranslation(x, 0, z), from);
}
export function mushrooms(seed: number, count: number, l: Level): Shape {
  const s = new Shape();
  const rand = seededRandom(seed);
  for (let i = 0; i < count; i++) {
    const k = 1 - i / count;
    const a = i * 2.4 + rand();
    const d = 0.03 + (1 - k) * 0.24;
    const h = 0.10 + 0.32 * k * (0.75 + rand() * 0.35);
    const r = 0.035 + 0.055 * k * (0.8 + rand() * 0.4);
    bonnet(s, Math.cos(a) * d, Math.sin(a) * d, h, r, Math.cos(a) * h * (0.12 + rand() * 0.2), Math.sin(a) * h * (0.12 + rand() * 0.2), l);
  }
  return s;
}

/** Sea star flower: dozens of soft curling fingers round a burning heart. About 0.9 m across. */
export function starFlower(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const rand = seededRandom(71);
  const rings: Array<[number, number, number]> = l === 2 ? [[6, 0.26, 0.4], [9, 0.46, 0.2]] : low ? [[9, 0.24, 0.42], [12, 0.38, 0.30], [13, 0.5, 0.16]] : [[13, 0.22, 0.44], [18, 0.36, 0.34], [22, 0.48, 0.22], [18, 0.54, 0.08]];
  rings.forEach(([n, out, up], ring) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + ring * 0.37 + (rand() - 0.5) * 0.22;
      const o = out * (0.85 + rand() * 0.3);
      const u = up * (0.8 + rand() * 0.4);
      const c = Math.cos(a); const z = Math.sin(a);
      const curl = (rand() - 0.35) * 0.16;
      const b = a + (rand() - 0.5) * 0.5;
      s.tube([v3(c * 0.03, 0.05, z * 0.03), v3(c * o * 0.45, 0.07 + u * 0.55, z * o * 0.45), v3(c * o * 0.85, 0.06 + u * 0.95, z * o * 0.85), v3(Math.cos(b) * (o + 0.1), 0.06 + u + curl, Math.sin(b) * (o + 0.1))],
        (t) => (l === 2 ? 0.034 : 0.021) * (1 - 0.72 * t) * (1 + 0.35 * Math.sin(Math.min(1, t * 1.6) * 3.1)), low ? 3 : 5, l === 2 ? 3 : low ? 4 : 7, (t) => K('#7a2a72', 0.9 - 0.4 * t), (t) => 0.10 + 1.25 * Math.pow(1 - t, 1.7) + 0.55 * smooth(0.9, 1, t), (t) => t * 0.8);
    }
  });
  s.lathe([[0.001, 0.2], [0.05, 0.18], [0.085, 0.12], [0.07, 0.04], [0.05, 0]], low ? 10 : 16, () => K('#ffd0ec', 0.6), () => 1.7);
  return s;
}

/** Sword fan: broad pointed blades with light running up their veins. About 1.2 m tall. */
export function swordFan(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const rand = seededRandom(81);
  const n = l === 2 ? 7 : low ? 11 : 17;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4;
    const inner = 1 - i / n;
    const L = 0.62 + 0.62 * inner * (0.8 + rand() * 0.4);
    const out = 0.78 - 0.55 * inner;
    const c = Math.cos(a); const z = Math.sin(a);
    const w = (0.055 + 0.03 * rand()) * (l === 2 ? 1.5 : 1);
    s.blade([v3(c * 0.03, 0, z * 0.03), v3(c * L * out * 0.32, L * 0.42, z * L * out * 0.32), v3(c * L * out * 0.72, L * 0.8, z * L * out * 0.72), v3(c * L * out * 1.1, L * (0.98 - out * 0.35), z * L * out * 1.1)],
      (t) => w * Math.pow(Math.max(0, Math.sin(Math.min(1, 0.18 + t * 0.84) * 3.1416)), 0.7) * (1 - 0.25 * t) + 0.001, 0.42, low ? 2 : 4, l === 2 ? 4 : low ? 6 : 10, v3(-c * 0.5, 1, -z * 0.5).normalize(),
      (_u, t) => K('#2a6f8c', 0.5 + 0.5 * t), (u, t) => 0.85 * Math.exp(-t * 2.2) + 0.12 + 0.28 * smooth(0.36, 0.5, Math.abs(u - 0.5)) * (1 - 0.6 * t), (t) => t * t * 0.7);
  }
  return s;
}

/** Elephant ear: huge dark leaves on tall stalks, a thin line of light along the veins. */
export function elephantEar(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const rand = seededRandom(91);
  const n = low ? 5 : 7;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + 0.4;
    const h = 0.55 + 0.75 * (1 - i / n) + rand() * 0.15;
    const o = 0.2 + 0.32 * (i / n) + rand() * 0.1;
    const c = Math.cos(a); const z = Math.sin(a);
    const L = 0.62 + rand() * 0.25;
    const base = v3(c * o, h, z * o);
    s.tube([v3(c * 0.03, 0, z * 0.03), v3(c * o * 0.3, h * 0.55, z * o * 0.3), base], (t) => 0.02 - 0.009 * t, l === 2 ? 3 : 5, l === 2 ? 2 : 5, () => K('#3b2a4a', 0.7), () => 0.03, (t) => t * 0.3);
    s.blade([base.clone().addScaledVector(v3(c, 0, z), -0.14).setY(h + 0.02), base.clone().addScaledVector(v3(c, 0, z), L * 0.3).setY(h + 0.05), base.clone().addScaledVector(v3(c, 0, z), L * 0.7).setY(h - 0.10), base.clone().addScaledVector(v3(c, 0, z), L).setY(h - 0.36)],
      (t) => 0.31 * L * 1.5 * Math.pow(Math.max(0, Math.sin(Math.min(1, 0.10 + t * 0.92) * 3.1416)), 0.62) * (1 - 0.35 * t) + 0.002, -0.16 + 0.05 * rand(), l === 2 ? 2 : low ? 4 : 8, l === 2 ? 4 : low ? 7 : 12, UP,
      () => K('#2f6a5c', 0.85), (u) => 0.16 + 0.5 * smooth(0.46, 0.5, Math.abs(u - 0.5)), (t) => 0.3 + t * 0.7);
  }
  return s;
}

/** Fern: arching fronds with real leaflets, fine at the tips. */
export function fern(l: Level, seed = 101): Shape {
  const low = l > 0;
  const s = new Shape();
  const rand = seededRandom(seed);
  const n = l === 2 ? 6 : low ? 8 : 10;
  const pairs = l === 2 ? 5 : low ? 9 : 15;
  const broad = l === 2 ? 2.6 : low ? 1.55 : 1;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + rand() * 0.4;
    const L = 0.72 + rand() * 0.4;
    const lift = 0.5 + rand() * 0.3;
    const c = Math.cos(a); const z = Math.sin(a);
    const pts = [v3(c * 0.02, 0, z * 0.02), v3(c * L * 0.28, lift * 0.75, z * L * 0.28), v3(c * L * 0.68, lift * 0.92, z * L * 0.68), v3(c * L * 1.05, lift * 0.5, z * L * 1.05)];
    if (l < 2) s.tube(pts, (t) => 0.009 * (1 - 0.8 * t), 3, low ? 4 : 6, () => K('#3a4a2a', 0.6), () => 0, (t) => t);
    const curve = new THREE.CatmullRomCurve3(pts);
    for (let j = 1; j <= pairs; j++) {
      const t = 0.12 + (j / pairs) * 0.87;
      const p = curve.getPoint(t); const d = curve.getTangent(t);
      const side = v3(0, 0, 0).crossVectors(d, UP).normalize();
      const l = 0.235 * L * Math.sin(Math.min(1, 0.22 + t * 0.82) * 3.1416) + 0.012;
      for (const k of [-1, 1]) {
        const tip = p.clone().addScaledVector(side, k * l).addScaledVector(d, l * 0.42).add(v3(0, -l * 0.28, 0));
        const m = p.clone().lerp(tip, 0.5).add(v3(0, l * 0.09, 0));
        s.blade([p, m, tip], (q) => 0.017 * broad * Math.sin(Math.min(1, 0.2 + q * 0.8) * 3.1416) + 0.0008, 0.12, 1, l === 2 ? 1 : 2, UP, (_u, q) => K('#3f8060', 0.7 + 0.4 * q), (_u, q) => 0.05 + 0.5 * smooth(0.6, 1, q) * smooth(0.45, 1, t), () => t);
      }
    }
  }
  return s;
}

/** Coil: a fiddlehead stem that rolls into a spiral, freckled with light. */
export function coil(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const make = (x: number, z: number, h: number, turn: number) => {
    const pts: THREE.Vector3[] = [v3(x, 0, z), v3(x, h * 0.45, z), v3(x, h * 0.85, z)];
    const N = 26;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * 6.283 * 2.35;
      const r = h * 0.17 * Math.pow(1 - (i / N) * 0.92, 1.1);
      const cx = Math.cos(turn); const cz = Math.sin(turn);
      const u = h * 0.17 - Math.cos(a) * r; const w = Math.sin(a) * r;
      pts.push(v3(x + cx * u, h + w, z + cz * u));
    }
    s.tube(pts, (t) => h * 0.032 * (1 - 0.72 * t), l === 2 ? 3 : low ? 5 : 8, l === 2 ? 16 : low ? 28 : 56, (t) => K('#4d2f6e', 0.8 + 0.3 * t), (t) => 0.35 + 0.8 * t, (t) => t * 0.25, undefined, 0.05);
  };
  make(0, 0, 1.15, 0.3); make(0.16, 0.12, 0.78, 2.2); make(-0.13, 0.15, 0.6, 4.2);
  return s;
}

/** Tube reeds: hollow stems that bend outward, brightest at their open ends. */
export function tubeReeds(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const rand = seededRandom(111);
  const n = l === 2 ? 6 : low ? 9 : 13;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4; const c = Math.cos(a); const z = Math.sin(a);
    const h = 0.6 + 0.75 * rand(); const o = 0.12 + 0.42 * (i / n);
    s.tube([v3(c * 0.05, 0, z * 0.05), v3(c * o * 0.35, h * 0.5, z * o * 0.35), v3(c * o * 0.8, h * 0.95, z * o * 0.8), v3(c * o * 1.45, h * (0.98 + 0.12 * rand()), z * o * 1.45)],
      (t) => (0.02 + 0.012 * t + 0.016 * smooth(0.80, 0.93, t)) * Math.sqrt(Math.max(0.0004, 1 - Math.pow(Math.max(0, (t - 0.93) / 0.07), 2))), l === 2 ? 4 : low ? 6 : 10, l === 2 ? 5 : low ? 9 : 18, (t) => K('#6a3d9a', 0.55 + 0.3 * t), (t) => 0.07 + 0.30 * t * t + 0.75 * Math.pow(t, 7), (t) => t * 0.6);
  }
  return s;
}

/** Lantern pod: a papery fruit on a gnarled stalk, held in a net of dark vines. */
export function lanternPod(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const stalk = (x: number, z: number, h: number, r: number) => {
    s.tube([v3(x, -0.05, z), v3(x + 0.03, h * 0.4, z), v3(x - 0.02, h, z)], (t) => 0.075 - 0.02 * t, l === 2 ? 5 : 8, l === 2 ? 2 : 8, () => K('#4a4038', 0.7), () => 0, () => 0, (a, t) => 1 + 0.18 * Math.sin(a * 4 + t * 9));
    const p = new Shape();
    p.lathe([[0.05, 0], [r * 0.62, r * 0.25], [r * 0.98, r * 0.85], [r, r * 1.35], [r * 0.82, r * 2.0], [r * 0.5, r * 2.4], [r * 0.3, r * 2.5]], l === 2 ? 8 : low ? 14 : 24, () => K('#e8d88a', 0.4), (k) => 0.34 + 0.46 * Math.sin(k * 3.1416), (a) => 1 + 0.03 * Math.cos(a * 5));
    s.join(p, new THREE.Matrix4().makeTranslation(x - 0.02, h - 0.03, z));
  };
  stalk(0, 0, 0.72, 0.17); stalk(0.42, 0.2, 0.42, 0.14);
  return s;
}

/** Moon bell: a wide hanging blossom in two pleated tiers, trailing long lit threads. Hangs from y = 0; radius 1. */
export function moonBell(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const rand = seededRandom(121);
  const sides = l === 2 ? 14 : low ? 30 : 64;
  const scallop = (n: number, d: number) => (a: number, k: number) => 1 + d * Math.abs(Math.sin(a * n * 0.5)) * k * k;
  s.tube([v3(0, 0.6, 0), v3(0.03, 0.3, 0), v3(0, 0.02, 0)], (t) => 0.022 + 0.05 * t * t, 7, 6, () => K('#3a2440', 0.7), (t) => 0.2 * t);
  s.lathe([[0.05, 0.03], [0.22, 0.02], [0.5, -0.05], [0.78, -0.18], [0.95, -0.34], [0.99, -0.42]], sides, () => K('#a34fb0', 0.5), (k) => 0.72 * Math.exp(-k * 2.4) + 0.12 + 0.42 * smooth(0.90, 1, k), scallop(14, 0.07), 0.12, undefined, true);
  s.lathe([[0.05, -0.02], [0.2, -0.07], [0.42, -0.2], [0.56, -0.38], [0.6, -0.52]], sides, () => K('#d86fc0', 0.5), (k) => 1.0 * Math.exp(-k * 1.5) + 0.12, scallop(11, 0.09), 0.16, undefined, true);
  s.lathe([[0.001, -0.42], [0.07, -0.38], [0.12, -0.26], [0.09, -0.1], [0.05, -0.02]], 14, () => K('#ffd8f0', 0.6), () => 1.8);
  const n = l === 2 ? 9 : low ? 20 : 46;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4; const r = 0.08 + 0.46 * Math.sqrt(i / n); const L = (0.7 + rand() * 1.7) * (1.15 - r * 0.8);
    const c = Math.cos(a) * r; const z = Math.sin(a) * r;
    const w = (rand() - 0.5) * 0.14; const q = (rand() - 0.5) * 0.14;
    s.tube([v3(c * 0.6, -0.22, z * 0.6), v3(c * 1.02 + w, -0.3 - L * 0.35, z * 1.02 + q), v3(c - w, -0.3 - L * 0.7, z - q), v3(c + w * 1.4, -0.3 - L, z + q * 1.4)],
      (t) => (l === 2 ? 0.014 : 0.0075) * (1 - 0.6 * t) + 0.007 * smooth(0.95, 1, t), 3, l === 2 ? 3 : low ? 4 : 9, () => K('#e0a0e8', 0.4), (t) => 0.62 * Math.exp(-t * 1.8) + 0.10 + 0.9 * smooth(0.94, 1, t), (t) => t * 1.2);
  }
  return s;
}

/** Shelf fungus: grows out of a trunk toward +z, light under its lip. */
export function shelf(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  [[0, 0, 0.22], [0.12, -0.16, 0.16], [-0.1, 0.15, 0.13]].forEach(([x, y, r]) => {
    const n = low ? 9 : 16;
    const at = (top: boolean) => (u: number, v: number, o: THREE.Vector3) => {
      const a = (u - 0.5) * 3.0; const rr = r * v * (1 + 0.05 * Math.sin(a * 5));
      o.set(x + Math.sin(a) * rr, y + (top ? 0.05 * r * 6 * (1 - v * v) + 0.02 * v : -0.01 - 0.10 * r * (1 - v) * 3), Math.cos(a) * rr * 0.9);
    };
    s.sheet(n, 4, at(true), (_u, v) => K(v > 0.7 ? '#9fb7a8' : '#5b4a3c', 0.7), (_u, v) => 0.25 * smooth(0.8, 1, v));
    s.sheet(n, 3, at(false), () => K('#d8f4e8', 0.5), (_u, v) => 0.4 + 0.75 * v, undefined, undefined, true);
  });
  return s;
}

/** Lily pad with a turned up rim and a notch. Radius 1. */
export function lilyPad(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  s.sheet(low ? 20 : 34, 5, (u, v, o) => {
    const a = 0.16 + u * 5.96; const r = Math.pow(v, 0.8);
    o.set(Math.cos(a) * r, 0.012 + 0.075 * smooth(0.86, 1, r) + 0.01 * Math.sin(a * 9) * r, Math.sin(a) * r);
  }, (_u, v) => K(v > 0.86 ? '#7a3f5c' : '#24594a', 0.8), (_u, v) => 0.05 + 0.32 * smooth(0.82, 1, v));
  return s;
}
/** Water lily: cupped petals round a lit heart. Radius about 0.3. */
export function waterLily(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  for (const [n, out, up, w] of [[6, 0.12, 0.2, 0.05], [8, 0.2, 0.17, 0.06], [low ? 8 : 10, 0.29, 0.1, 0.06]] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + out * 9; const c = Math.cos(a); const z = Math.sin(a);
      s.blade([v3(c * 0.02, 0.02, z * 0.02), v3(c * out * 0.6, 0.03 + up * 0.45, z * out * 0.6), v3(c * out, 0.03 + up, z * out)], (t) => w * Math.sin(Math.min(1, 0.12 + t * 0.86) * 3.1416) + 0.001, 0.5, 2, low ? 3 : 5, v3(-c * 0.6, 1, -z * 0.6).normalize(), () => K('#b9c9ff', 0.6), (_u, t) => 0.95 - 0.6 * t + 0.25 * smooth(0.85, 1, t), () => 0);
    }
  }
  s.lathe([[0.001, 0.11], [0.03, 0.1], [0.04, 0.05], [0.02, 0.01]], 10, () => K('#fff0b0', 0.8), () => 1.5);
  return s;
}

/** Tiny five petalled ground flowers in a loose patch. */
export function sparkle(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const rand = seededRandom(131);
  for (let i = 0; i < (low ? 7 : 13); i++) {
    const x = (rand() - 0.5) * 0.6; const z = (rand() - 0.5) * 0.6; const h = 0.05 + rand() * 0.13;
    s.tube([v3(x * 0.8, 0, z * 0.8), v3(x * 0.9, h * 0.5, z * 0.9), v3(x, h, z)], () => 0.003, 3, 2, () => K('#2f5a3f', 0.8), () => 0.05);
    for (let p = 0; p < 5; p++) {
      const a = p * 1.2566 + i; const c = Math.cos(a) * 0.03; const q = Math.sin(a) * 0.03;
      s.blade([v3(x, h, z), v3(x + c * 0.6, h + 0.012, z + q * 0.6), v3(x + c, h + 0.006, z + q)], (t) => 0.0125 * Math.sin(Math.min(1, 0.2 + t * 0.75) * 3.1416), 0.2, 1, 2, UP, () => K('#c8e8ff', 0.6), (_u, t) => 1.3 - 0.7 * t, () => 0.3);
    }
  }
  return s;
}

/** A tuft of fine arching grass. */
export function tuft(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const rand = seededRandom(141);
  for (let i = 0; i < (l === 2 ? 8 : low ? 14 : 26); i++) {
    const a = rand() * 6.283; const h = 0.22 + rand() * 0.34; const o = 0.06 + rand() * 0.26; const c = Math.cos(a); const z = Math.sin(a);
    s.blade([v3(c * 0.03, 0, z * 0.03), v3(c * o * 0.35, h * 0.7, z * o * 0.35), v3(c * o, h * (0.95 - o), z * o)], (t) => (l === 2 ? 0.014 : 0.007) * (1 - t) + 0.0006, 0.3, 1, l === 2 ? 2 : 4, UP, (_u, t) => K('#3e7a4e', 0.45 + 0.75 * t), () => 0, (t) => t * t);
  }
  return s;
}

/** A vine strung with drops of light. Hangs from y = 0, 1 unit long. */
export function dewVine(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const rand = seededRandom(151);
  const pts = Array.from({ length: 6 }, (_, i) => v3((rand() - 0.5) * 0.05, -i / 5, (rand() - 0.5) * 0.05));
  s.tube(pts, (t) => 0.0045 * (1 - 0.6 * t), 3, low ? 5 : 10, () => K('#1f2a24', 0.8), () => 0, (t) => t);
  const c = new THREE.CatmullRomCurve3(pts);
  const n = l === 2 ? 7 : low ? 10 : 15;
  for (let i = 1; i <= n; i++) {
    const p = c.getPoint(i / n);
    const b = new Shape().lathe((l === 2 ? [[0.0005, 0.010], [0.010, -0.006], [0.0004, -0.02]] : [[0.0005, 0.006], [0.0045, 0.002], [0.006, -0.004], [0.0004, -0.012]]), low ? 3 : 5, () => ONE.clone().multiplyScalar(0.4), () => 1.2, undefined, i / n);
    s.join(b, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z));
  }
  return s;
}

/** Ground cover: a low mat of small round leaves, some turned to the light. */
export function clover(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const rand = seededRandom(161);
  for (let i = 0; i < (l === 2 ? 9 : low ? 18 : 34); i++) {
    const a = rand() * 6.283; const d = Math.sqrt(rand()) * 0.42; const x = Math.cos(a) * d; const z = Math.sin(a) * d; const h = 0.03 + rand() * 0.075; const r = (0.022 + rand() * 0.022) * (l === 2 ? 1.7 : low ? 1.25 : 1);
    for (let k = 0; k < 3; k++) {
      const q = a + k * 2.094; const c = Math.cos(q); const w = Math.sin(q);
      s.blade([v3(x, h, z), v3(x + c * r * 0.8, h + r * 0.35, z + w * r * 0.8), v3(x + c * r * 1.7, h + r * 0.1, z + w * r * 1.7)], (t) => r * 0.8 * Math.max(0, Math.sin(Math.min(1, 0.1 + t * 0.85) * 3.1416)) + 0.001, 0.25, low ? 1 : 2, low ? 1 : 2, UP, (_u, t) => K('#3d8a55', 0.55 + 0.5 * t), () => 0, () => 0.2);
    }
  }
  return s;
}

/** Garden phlox: domed heads of small flat flowers on leafy stems. */
export function phlox(l: Level): Shape {
  const low = l > 0;
  const s = new Shape();
  const rand = seededRandom(171);
  for (let h = 0; h < 5; h++) {
    const a = h * 2.4; const x = Math.cos(a) * 0.1 * h * 0.8; const z = Math.sin(a) * 0.1 * h * 0.8; const y = 0.42 + rand() * 0.22; const R = 0.10 + rand() * 0.03;
    s.tube([v3(x * 0.3, 0, z * 0.3), v3(x * 0.8, y * 0.6, z * 0.8), v3(x, y, z)], () => 0.006, 4, 4, () => K('#3a6a3a', 0.8), () => 0, (t) => t * 0.4);
    for (let i = 0; i < 5; i++) { const q = i * 2.4 + h; const ly = 0.08 + i * 0.07; const c = Math.cos(q); const w = Math.sin(q); s.blade([v3(x * 0.7, ly, z * 0.7), v3(x * 0.7 + c * 0.07, ly + 0.05, z * 0.7 + w * 0.07), v3(x * 0.7 + c * 0.15, ly + 0.01, z * 0.7 + w * 0.15)], (t) => 0.02 * Math.max(0, Math.sin(Math.min(1, 0.1 + t * 0.88) * 3.1416)) + 0.001, 0.2, 1, 3, UP, () => K('#3f8a4a', 0.8), () => 0, () => 0.2); }
    const n = l === 2 ? 7 : low ? 16 : 30;
    const wide = l === 2 ? 2 : low ? 1.35 : 1;
    for (let i = 0; i < n; i++) {
      const v = 1 - (i + 0.5) / n * 0.95; const q = i * 2.39996; const sr = Math.sqrt(1 - v * v); const N = v3(Math.cos(q) * sr, v, Math.sin(q) * sr); const p = v3(x, y - 0.02, z).addScaledVector(N, R);
      const e1 = v3(0, 0, 0).crossVectors(N, Math.abs(N.y) > 0.9 ? v3(1, 0, 0) : UP).normalize(); const e2 = v3(0, 0, 0).crossVectors(N, e1);
      const tone = 0.75 + rand() * 0.35;
      for (let k = 0; k < 5; k++) { const b = k * 1.2566 + i; const d = e1.clone().multiplyScalar(Math.cos(b)).addScaledVector(e2, Math.sin(b)); s.blade([p, p.clone().addScaledVector(d, 0.012 * wide).addScaledVector(N, 0.004), p.clone().addScaledVector(d, 0.025 * wide).addScaledVector(N, 0.001)], (t) => 0.0095 * wide * Math.max(0, Math.sin(Math.min(1, 0.15 + t * 0.78) * 3.1416)) + 0.0005, 0.1, 1, low ? 1 : 2, N, (_u, t) => K('#ffffff', tone * (0.7 + 0.35 * t)), () => 0, () => 0.4); }
    }
  }
  return s;
}

// --- stranger things, further in ----------------------------------------------------------------

/** Parasol tree: a mushroom as tall as a room, its gills lit like a lampshade. 1 unit is the height. */
export function parasol(l: Level): Shape {
  const s = new Shape();
  const n = l === 2 ? 14 : l ? 30 : 64;
  const lean = (y: number): [number, number] => [0.10 * y * y, 0.05 * Math.sin(y * 3)];
  s.lathe([[0.085, -0.03], [0.062, 0.04], [0.040, 0.16], [0.030, 0.4], [0.028, 0.65], [0.036, 0.8], [0.06, 0.86]], l === 2 ? 6 : l ? 10 : 18, (k) => K('#8fa6b4', 0.34 + 0.2 * k), (k) => 0.05 + 0.5 * k * k * k, (a, k) => 1 + 0.10 * Math.cos(a * 7) * (1 - k), 0.02, lean);
  // a skirt left from when it opened
  s.lathe([[0.034, 0.70], [0.075, 0.655], [0.105, 0.59], [0.115, 0.56]], l === 2 ? 8 : l ? 16 : 32, () => K('#b5c9d2', 0.4), (k) => 0.10 + 0.45 * smooth(0.7, 1, k), (a, k) => 1 + 0.10 * Math.sin(a * 9) * k, 0.05, lean, true);
  const cap = (a: number, k: number) => 1 + 0.035 * Math.sin(a * 5 + 1) * (1 - k) + 0.012 * Math.cos(a * 34) * (1 - k);
  s.lathe([[0.46, 0.76], [0.455, 0.79], [0.40, 0.875], [0.28, 0.945], [0.14, 0.985], [0.0005, 1.0]], n, (k) => K(k < 0.3 ? '#5f8f9a' : '#3a4d6b', 0.5 + 0.3 * k), (k) => 0.30 * Math.exp(-k * 7) + 0.05, cap, 0.03, lean);
  s.lathe([[0.055, 0.865], [0.15, 0.872], [0.29, 0.845], [0.41, 0.79], [0.46, 0.758]], n, () => K('#dff6f4', 0.5), (k) => 1.0 - 0.62 * k, (a, k) => cap(a, 1 - k), 0.03, lean);
  // drips of light round the rim
  const drops = l === 2 ? 0 : l ? 14 : 30;
  for (let i = 0; i < drops; i++) {
    const a = (i / drops) * 6.283; const [bx, bz] = lean(0.76); const c = Math.cos(a) * 0.45 + bx; const z = Math.sin(a) * 0.45 + bz; const d = 0.05 + 0.10 * Math.abs(Math.sin(i * 7.7));
    s.tube([v3(c, 0.765, z), v3(c, 0.765 - d * 0.5, z), v3(c, 0.765 - d, z)], (t) => 0.0016 + 0.0042 * smooth(0.75, 1, t), 4, 4, () => K('#c0f0ff', 0.4), (t) => 0.2 + 1.1 * smooth(0.7, 1, t), (t) => 0.1 + t * 0.2);
  }
  return s;
}

/** Reef tree: a branching thing like coral grown on land, light gathering at its tips. About 2.2 m. */
export function reefTree(l: Level): Shape {
  const s = new Shape();
  const rand = seededRandom(181);
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number) => {
    const bend = v3(rand() - 0.5, 0.35, rand() - 0.5).multiplyScalar(0.55);
    const mid = from.clone().addScaledVector(dir, len * 0.5).addScaledVector(bend, len * 0.12);
    const end = from.clone().addScaledVector(dir, len).addScaledVector(bend, len * 0.35);
    const last = depth === (l === 2 ? 2 : 3);
    const base = (3 - depth) / 3;
    // the last twigs swell and close in a round bud
    const bud = (t: number) => (last ? (1 + 0.85 * smooth(0.55, 0.86, t)) * Math.sqrt(Math.max(0.0004, 1 - Math.pow(Math.max(0, (t - 0.84) / 0.16), 2))) : 1);
    s.tube([from, mid, end], (t) => r * (1 - 0.35 * t) * bud(t), l === 2 ? 4 : l ? 6 : 9, l === 2 ? 4 : l ? 7 : last ? 12 : 8, (t) => K('#4b3f78', 0.45 + 0.25 * (1 - base) + 0.2 * t),
      (t) => (last ? 0.10 + 0.78 * smooth(0.3, 1, t) : 0.05 + 0.07 * depth), () => 0.03 * depth, l ? undefined : (a, t) => 1 + 0.10 * Math.sin(a * 5 + t * 14) + 0.05 * Math.sin(a * 3 - t * 31));
    if (last) return;
    const kids = depth === 0 ? 4 : 3;
    for (let i = 0; i < kids; i++) {
      const a = (i / kids) * 6.283 + rand() * 0.9; const out = 0.55 + rand() * 0.35;
      const d = end.clone().sub(mid).normalize().multiplyScalar(0.75).add(v3(Math.cos(a) * out, 0.45, Math.sin(a) * out)).normalize();
      grow(end.clone().addScaledVector(dir, -r * 0.4), d, len * (0.66 + rand() * 0.16), r * 0.58, depth + 1);
    }
  };
  grow(v3(0, -0.05, 0), v3(0.06, 1, 0.04).normalize(), 0.72, 0.085, 0);
  return s;
}

/** Ribbon weed: tall translucent ribbons that turn as they rise, edges lit, swaying as if under water. About 2.4 m. */
export function ribbon(l: Level): Shape {
  const s = new Shape();
  const rand = seededRandom(191);
  const n = l === 2 ? 3 : l ? 5 : 7;
  for (let i = 0; i < n; i++) {
    const a0 = i * 2.4; const x0 = Math.cos(a0) * 0.14 * Math.sqrt(i); const z0 = Math.sin(a0) * 0.14 * Math.sqrt(i);
    const H = 1.35 + rand() * 1.1; const turns = 0.75 + rand() * 0.6; const W = 0.045 + rand() * 0.045; const ph = rand() * 6; const lean = (rand() - 0.5) * 0.5;
    s.sheet(l === 2 ? 2 : l ? 4 : 6, l === 2 ? 9 : l ? 22 : 64, (u, v, o) => {
      const a = ph + v * turns * 6.283; const w = W * (0.35 + 0.65 * Math.sin(Math.min(1, v * 2.2) * 1.5708)) * (1 - 0.9 * smooth(0.72, 1, v)) * (1 + 0.16 * Math.sin(v * 17 + ph)) * (u - 0.5) * 2;
      const ruffle = (0.030 * Math.sin(v * 31 + ph) + 0.014 * Math.sin(v * 71 + ph * 2)) * Math.pow(Math.abs(u - 0.5) * 2, 2);
      o.set(x0 + Math.cos(a) * w + lean * v * v + 0.07 * Math.sin(v * 5 + ph) + Math.sin(a) * ruffle, v * H, z0 + Math.sin(a) * w + 0.07 * Math.cos(v * 4 + ph) - Math.cos(a) * ruffle);
    }, (_u, v) => K('#1c5a66', 0.16 + 0.16 * v), (u, v) => 0.10 + 0.34 * v * v + 0.34 * smooth(0.22, 0.5, Math.abs(u - 0.5)) * (0.2 + 0.8 * v) + 0.42 * Math.exp(-Math.pow((u - 0.5) * 11, 2)) * (0.25 + 0.75 * v), (_u, v) => v * v * 4);
  }
  return s;
}

/** Dew pitcher: slender lidded jugs, freckled, with a pool of light inside. About 0.8 m. */
export function pitcher(l: Level): Shape {
  const s = new Shape();
  const rand = seededRandom(201);
  const n = l === 2 ? 3 : l ? 4 : 6;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + 0.3; const h = 0.42 + 0.4 * rand(); const o = 0.05 + 0.10 * i * 0.7; const c = Math.cos(a) * o; const z = Math.sin(a) * o;
    const bend = (y: number): [number, number] => [c + Math.cos(a) * y * y * 0.55, z + Math.sin(a) * y * y * 0.55];
    const sides = l === 2 ? 7 : l ? 12 : 22;
    s.lathe([[0.012, 0], [0.026, h * 0.2], [0.052, h * 0.5], [0.066, h * 0.75], [0.058, h * 0.93], [0.082, h], [0.092, h * 0.985]], sides, (k) => K(k > 0.85 ? '#b04a7c' : '#4a7a5a', 0.6), (k) => 0.12 + 0.55 * smooth(0.35, 0.8, k) + 0.4 * smooth(0.93, 1, k), (q, k) => 1 + 0.05 * Math.cos(q * 2) * k, 0.15, bend);
    s.lathe([[0.003, h * 0.62], [0.050, h * 0.66], [0.056, h * 0.93]], sides, () => K('#fff0c0', 0.5), (k) => 1.35 - 1.0 * k, undefined, 0.15, bend, true);
    const [tx, tz] = bend(h); const back = v3(-Math.cos(a), 0, -Math.sin(a));
    s.blade([v3(tx, h, tz).addScaledVector(back, 0.075), v3(tx, h + 0.09, tz).addScaledVector(back, 0.06), v3(tx, h + 0.135, tz).addScaledVector(back, -0.05), v3(tx, h + 0.10, tz).addScaledVector(back, -0.13)], (t) => 0.075 * Math.max(0, Math.sin(Math.min(1, 0.12 + t * 0.86) * 3.1416)) + 0.001, -0.25, l === 2 ? 1 : 4, l === 2 ? 3 : 7, UP, () => K('#6a8f5a', 0.6), (u) => 0.12 + 0.4 * smooth(0.36, 0.5, Math.abs(u - 0.5)), () => 0.2);
  }
  return s;
}

/** Plume: a feather standing on a quill, its barbs tipped with light. About 1.5 m. */
export function plume(l: Level): Shape {
  const s = new Shape();
  const rand = seededRandom(211);
  for (let i = 0; i < (l === 2 ? 2 : 3); i++) {
    const a = i * 2.3; const H = 0.9 + rand() * 0.6; const c = Math.cos(a); const z = Math.sin(a); const o = 0.10 * i;
    const pts = [v3(c * o, 0, z * o), v3(c * (o + 0.04), H * 0.4, z * (o + 0.04)), v3(c * (o + 0.16), H * 0.78, z * (o + 0.16)), v3(c * (o + 0.42), H, z * (o + 0.42))];
    s.tube(pts, (t) => 0.012 * (1 - 0.8 * t), l === 2 ? 3 : 5, l === 2 ? 3 : 8, () => K('#d8c8e8', 0.5), (t) => 0.1 + 0.4 * t, (t) => t);
    const curve = new THREE.CatmullRomCurve3(pts); const barbs = l === 2 ? 10 : l ? 22 : 44; const side = v3(-z, 0, c);
    for (let k = 1; k <= barbs; k++) {
      const t = 0.24 + (k / barbs) * 0.76; const p = curve.getPoint(t); const d = curve.getTangent(t); const L = 0.26 * Math.sin(Math.min(1, 0.15 + (t - 0.24) * 1.12) * 3.1416) + 0.02;
      for (const q of [-1, 1]) s.blade([p, p.clone().addScaledVector(side, q * L * 0.6).addScaledVector(d, L * 0.35), p.clone().addScaledVector(side, q * L).addScaledVector(d, L * 0.95).add(v3(0, -L * 0.25, 0))], (w) => (l === 2 ? 0.017 : l ? 0.009 : 0.0055) * (1 - 0.6 * w), 0.1, 1, l === 2 ? 1 : 3, UP, () => K('#9a78c8', 0.55), (_u, w) => 0.10 + 1.1 * smooth(0.7, 1, w), () => t * 1.2);
    }
  }
  return s;
}

/** Glow quartz: a burst of six sided crystals, clouded, lit from the root. About 0.7 m. */
export function quartz(l: Level): Shape {
  const s = new Shape();
  const rand = seededRandom(221);
  const n = l === 2 ? 4 : l ? 7 : 11;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4; const tilt = 0.12 + 0.75 * Math.sqrt(i / n); const H = (0.72 - 0.42 * (i / n)) * (0.8 + 0.4 * rand()); const r = 0.035 + 0.05 * (1 - i / n) * (0.7 + rand() * 0.5);
    const dir = v3(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)); const e1 = v3(0, 0, 0).crossVectors(dir, Math.abs(dir.y) > 0.95 ? v3(1, 0, 0) : UP).normalize(); const e2 = v3(0, 0, 0).crossVectors(dir, e1);
    const at = (k: number, y: number, w: number) => v3(0, 0, 0).addScaledVector(dir, y * H).addScaledVector(e1, Math.cos((k / 6) * 6.283) * r * w).addScaledVector(e2, Math.sin((k / 6) * 6.283) * r * w);
    for (let k = 0; k < 6; k++) {
      // flat faces: each has its own corners, so every edge is crisp
      const [A, B] = [at(k, -0.08, 0.86), at(k + 1, -0.08, 0.86)]; const [C, D] = [at(k, 0.74 + 0.05 * (k % 2), 1), at(k + 1, 0.74 + 0.05 * ((k + 1) % 2), 1)]; const T = at(0, 1, 0);
      const face = (p: THREE.Vector3, q: THREE.Vector3, u: THREE.Vector3, w: THREE.Vector3, g0: number, g1: number) => s.sheet(1, l === 2 ? 1 : 3, (x, y, o) => o.copy(p).lerp(q, x).lerp(u.clone().lerp(w, x), y), (_x, y) => K('#5f90b8', 0.18 + 0.12 * y), (_x, y) => g0 + (g1 - g0) * y, undefined, undefined, true);
      face(A, B, C, D, 0.92, 0.14 + 0.05 * (k % 3));
      face(C, D, T, T, 0.16 + 0.05 * (k % 3), 0.42);
    }
  }
  return s;
}

/** Lantern frog: sits very still on a lily pad, throat and back freckles lit. About 0.13 m. */
export function frog(l: Level): Shape {
  const s = new Shape();
  const n = l === 2 ? 6 : l ? 10 : 18;
  const ball = (x: number, y: number, z: number, a: number, b: number, c: number, col: string, g: (u: number, v: number) => number, pitch = 0) => {
    const from = s.count;
    s.sheet(n, Math.round(n * 0.6), (u, v, o) => { const p = u * 6.28318; const t = 0.001 + v * 3.1396; o.set(Math.cos(p) * Math.sin(t) * a, Math.cos(t) * b, Math.sin(p) * Math.sin(t) * c); }, () => K(col, 0.8), g, undefined, undefined, true);
    s.move(new THREE.Matrix4().makeRotationZ(pitch).setPosition(x, y, z), from);
  };
  const spots = (u: number, v: number) => (v < 0.5 && Math.sin(u * 31) * Math.sin(v * 27) > 0.72 ? 1.2 : 0.06);
  ball(0, 0.045, 0, 0.066, 0.038, 0.045, '#2f7a4c', spots, 0.42);
  ball(0.052, 0.068, 0, 0.036, 0.026, 0.038, '#358556', (_u, v) => (v > 0.62 ? 0.75 : 0.05));
  for (const q of [-1, 1]) {
    ball(0.055, 0.092, q * 0.024, 0.012, 0.012, 0.012, '#e8c860', () => 0.9);
    ball(-0.03, 0.022, q * 0.05, 0.042, 0.020, 0.018, '#2a6e44', () => 0.05, -0.2);
    ball(0.045, 0.018, q * 0.038, 0.012, 0.026, 0.011, '#2a6e44', () => 0.05, 0.3);
  }
  return s;
}
