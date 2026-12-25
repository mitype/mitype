// Surfaces for the forest, worked out once: bark, rock, planks, leaves. Each
// keeps its height as well as its colour, so light can pick out the relief.

import * as THREE from 'three';
import { canvas } from './atriumTextures';
import { tileNoise } from './gardenTextures';
import { seededRandom } from './lobbyMath';

const mod = (a: number, n: number) => ((a % n) + n) % n;

function pack(S: number, fill: (p: number, x: number, y: number, out: number[]) => void, H = S): THREE.DataTexture {
  const d = new Uint8Array(S * H * 4);
  const o = [0, 0, 0, 0];
  for (let y = 0; y < H; y++) for (let x = 0; x < S; x++) {
    const p = y * S + x;
    fill(p, x, y, o);
    for (let k = 0; k < 4; k++) d[p * 4 + k] = Math.max(0, Math.min(255, o[k] * 255));
  }
  const t = new THREE.DataTexture(d, S, H, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Old rainforest bark: deep braided ridges, cracks across them, lichen in patches. */
export function bark(S: number): THREE.DataTexture {
  const wander = tileNoise(S, 4, 4, 501);
  const ridge = tileNoise(S, 14, 4, 502, 0.18);
  const fine = tileNoise(S, 48, 3, 503, 0.45);
  const crack = tileNoise(S, 7, 4, 504, 2.4);
  const lichen = tileNoise(S, 6, 5, 505);
  return pack(S, (p, x, y, o) => {
    const q = y * S + mod(Math.round(x + (wander[p] - 0.5) * S * 0.16), S);
    const r = 1 - Math.abs(ridge[q] * 2 - 1);
    let h = Math.pow(r, 1.5) * 0.82 + (fine[p] - 0.5) * 0.34;
    h -= Math.max(0, 0.06 - Math.abs(crack[p] - 0.5)) * 5.5;
    h = Math.min(1, Math.max(0, h));
    const l = Math.max(0, lichen[p] - 0.56) * 3.4 * h;
    o[0] = 0.24 + h * 0.36 + l * 0.05; o[1] = 0.20 + h * 0.31 + l * 0.26; o[2] = 0.18 + h * 0.28 + l * 0.17; o[3] = h;
  });
}

/** Weathered stone and wet earth. */
export function rock(S: number): THREE.DataTexture {
  const broad = tileNoise(S, 4, 5, 521);
  const split = tileNoise(S, 5, 5, 522, 0.6);
  const grit = tileNoise(S, 64, 2, 523);
  return pack(S, (p, _x, _y, o) => {
    const vein = Math.max(0, 0.05 - Math.abs(split[p] - 0.5)) * 9;
    const h = Math.min(1, Math.max(0, broad[p] * 1.1 - vein + (grit[p] - 0.5) * 0.3));
    o[0] = 0.27 + h * 0.34; o[1] = 0.28 + h * 0.34; o[2] = 0.31 + h * 0.35; o[3] = h;
  });
}

/** Leaf litter, roots and dark soil under the plants. */
export function soil(S: number): THREE.DataTexture {
  const a = tileNoise(S, 7, 5, 531);
  const b = tileNoise(S, 40, 3, 532);
  const r = tileNoise(S, 6, 4, 533, 1.6);
  return pack(S, (p, _x, _y, o) => {
    const root = Math.max(0, 0.03 - Math.abs(r[p] - 0.5)) * 18;
    const h = Math.min(1, a[p] * 0.55 + b[p] * 0.45 + root * 0.35);
    o[0] = 0.17 + h * 0.26; o[1] = 0.145 + h * 0.23; o[2] = 0.12 + h * 0.17; o[3] = h;
  });
}

/** Boardwalk timber: long grain, a knot here and there, grey where feet have worn it. One plank across the picture. */
export function timber(S: number): THREE.DataTexture {
  const grain = tileNoise(S, 3, 5, 541, 26);
  const tone = tileNoise(S, 3, 4, 542, 3);
  const pores = tileNoise(S, 14, 2, 543, 9);
  const rand = seededRandom(544);
  const knots = Array.from({ length: 5 }, () => ({ x: rand() * S, y: rand() * S, r: 5 + rand() * 8 }));
  return pack(S, (p, x, y, o) => {
    let bend = 0;
    let knot = 0;
    for (const k of knots) {
      const dx = Math.min(Math.abs(x - k.x), S - Math.abs(x - k.x)) / 2.6;
      const dy = y - k.y;
      const d = Math.hypot(dx, dy) / k.r;
      bend += Math.sign(dy) * Math.exp(-d * d * 0.25) * k.r * 0.7;
      knot = Math.max(knot, 1 - d);
    }
    const q = mod(Math.round(y + bend), S) * S + x;
    const g = grain[q];
    const h = Math.min(1, Math.max(0, 0.3 + (g - 0.35) * 1.5 + (pores[q] - 0.5) * 0.25));
    const l = 0.30 + h * 0.30 + (tone[p] - 0.5) * 0.18 - Math.max(0, knot) * 0.2;
    o[0] = l * 1.18; o[1] = l * 0.95; o[2] = l * 0.75; o[3] = h;
  });
}

/** The skin of a big leaf: midrib, side veins, fine net between them. u runs across, v along. */
export function leafSkin(S: number): THREE.DataTexture {
  const n = tileNoise(S, 6, 4, 551);
  const net = tileNoise(S, 22, 3, 552);
  return pack(S, (p, x, y, o) => {
    const u = x / S - 0.5;
    const v = y / S;
    const mid = Math.exp(-Math.pow(u * 34, 2));
    const w = mod(v * 11 - Math.abs(u) * 6.5, 1);
    const vein = Math.exp(-Math.pow((w - 0.5) * 12, 2)) * (1 - mid);
    const puff = Math.sin(w * Math.PI);
    const h = Math.min(1, 0.32 + puff * 0.34 + mid * 0.4 + vein * -0.16 + (net[p] - 0.5) * 0.26);
    const l = 0.42 + puff * 0.16 + (n[p] - 0.5) * 0.24 + mid * 0.22 + vein * 0.12 + (net[p] - 0.5) * 0.12;
    o[0] = l * 0.78; o[1] = l; o[2] = l * 0.72; o[3] = h;
  });
}

function cutout(S: number, draw: (ctx: CanvasRenderingContext2D, rand: () => number) => void, seed: number): THREE.CanvasTexture {
  const [c, ctx] = canvas(S, S);
  if (ctx) draw(ctx, seededRandom(seed));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** One pointed leaflet with a lit side, a shaded side and a midrib. */
function leaflet(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, L: number, wide: number, l: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  for (const s of [1, -1]) {
    const k = s > 0 ? 1 : 0.7;
    const g = ctx.createLinearGradient(0, 0, L, 0);
    g.addColorStop(0, `rgb(${l * k * 0.6}, ${l * k * 0.72}, ${l * k * 0.6})`);
    g.addColorStop(1, `rgb(${l * k * 0.86}, ${l * k}, ${l * k * 0.84})`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(L * 0.25, s * L * wide * 1.2, L * 0.7, s * L * wide * 0.8, L, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = `rgba(${l * 1.15}, ${l * 1.2}, ${l * 1.05}, 0.6)`;
  ctx.lineWidth = Math.max(0.7, L * 0.03);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(L * 0.94, 0);
  ctx.stroke();
  ctx.restore();
}

/** A bough of canopy leaves, drooping from its twigs. */
export function bough(S: number): THREE.CanvasTexture {
  return cutout(S, (ctx, rand) => {
    ctx.lineCap = 'round';
    const twigs: Array<[number, number, number]> = [];
    // one branch crossing the card, with side shoots that leave it one after
    // the other and all lean the way it grows (never spokes from a middle)
    const stem = (t: number): [number, number] => [S * (0.10 + 0.78 * t), S * (0.60 - 0.20 * t + 0.10 * Math.sin(t * 3.6))];
    ctx.strokeStyle = '#2b241d';
    ctx.lineWidth = S * 0.010;
    ctx.beginPath();
    ctx.moveTo(...stem(0));
    for (let k = 1; k <= 12; k++) ctx.lineTo(...stem(k / 12));
    ctx.stroke();
    for (let i = 0; i < 15; i++) {
      const at = 0.06 + (i / 15) * 0.92;
      const [x0, y0] = stem(at);
      const side = i % 2 ? 1 : -1;
      const a = -0.25 + side * (0.95 - 0.45 * at) + (rand() - 0.5) * 0.3;
      const L = S * (0.36 - 0.20 * at + rand() * 0.07) * (at < 0.15 ? 0.75 : 1);
      ctx.lineWidth = S * 0.005;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      const bend = -side * 0.28;
      ctx.quadraticCurveTo(x0 + Math.cos(a) * L * 0.5, y0 + Math.sin(a) * L * 0.5, x0 + Math.cos(a + bend) * L, y0 + Math.sin(a + bend) * L);
      ctx.stroke();
      for (let k = 0; k < 13; k++) { const t = 0.10 + (k / 13) * 0.92; const q = a + bend * t; twigs.push([x0 + Math.cos(q) * L * t, y0 + Math.sin(q) * L * t, q]); }
    }
    for (let k = 0; k < 9; k++) { const [x, y] = stem(0.35 + k * 0.08); twigs.push([x, y, -0.2]); }
    twigs.forEach(([x, y, a], i) => { for (const s of [-1, 1, 0]) leaflet(ctx, x, y, a + s * (0.6 + rand() * 0.6), S * (0.042 + rand() * 0.03), 0.27, 110 + (i / twigs.length) * 70 + rand() * 70); });
  }, 561);
}

/** Hanging moss: many fine strands of different lengths. */
export function beard(S: number): THREE.CanvasTexture {
  return cutout(S, (ctx, rand) => {
    ctx.lineCap = 'round';
    for (let i = 0; i < 260; i++) {
      // thick in the middle, a few loose strands at the sides
      const x = S * (0.5 + (rand() + rand() - 1) * 0.47);
      const L = S * (0.3 + rand() * 0.68) * (1 - Math.pow(Math.abs(x / S - 0.5) * 1.95, 1.6) * 0.86);
      const l = 90 + rand() * 120;
      ctx.strokeStyle = `rgb(${l * 0.8}, ${l}, ${l * 0.82})`;
      ctx.lineWidth = S * (0.002 + rand() * 0.004);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (rand() - 0.5) * S * 0.07, L * 0.4, x + (rand() - 0.5) * S * 0.07, L * 0.7, x + (rand() - 0.5) * S * 0.05, L);
      ctx.stroke();
    }
  }, 571);
}
