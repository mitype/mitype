// Painted textures for the garden, drawn once on a canvas (nothing to download).

import * as THREE from 'three';
import { canvas, toTexture } from './atriumTextures';
import { seededRandom } from './lobbyMath';

function clampEdges(t: THREE.CanvasTexture): THREE.CanvasTexture {
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  return t;
}

function repeating(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = toTexture(c, 1, 1);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Smooth random values that tile: `cells` bumps across, layered `octaves` deep, 0 to 1. */
export function tileNoise(size: number, cells: number, octaves: number, seed: number, stretch = 1): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const nx = cells << o;
    const ny = Math.max(1, Math.round((cells << o) * stretch));
    const rand = seededRandom(seed + o * 101);
    const grid = Float32Array.from({ length: nx * ny }, () => rand());
    // the columns are the same on every row: work them out once
    const left = new Int32Array(size); const right = new Int32Array(size); const blend = new Float32Array(size);
    for (let x = 0; x < size; x++) { const fx = (x / size) * nx; const x0 = Math.floor(fx); const tx = fx - x0; left[x] = x0 % nx; right[x] = (x0 + 1) % nx; blend[x] = tx * tx * (3 - 2 * tx); }
    const row = new Float32Array(nx);
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * ny;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      const r0 = (y0 % ny) * nx;
      const r1 = ((y0 + 1) % ny) * nx;
      for (let i = 0; i < nx; i++) row[i] = (grid[r0 + i] + (grid[r1 + i] - grid[r0 + i]) * sy) * amp;
      const at = y * size;
      for (let x = 0; x < size; x++) { const a = row[left[x]]; out[at + x] += a + (row[right[x]] - a) * blend[x]; }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * Riven sandstone paving of mixed sizes (tiles every 3 m): every stone has its
 * own tone, a worn, slightly uneven face, chipped edges and sanded joints.
 */
export function flagstoneTexture(low: boolean): THREE.CanvasTexture {
  const S = low ? 512 : 1024;
  const [c, ctx] = canvas(S, S);
  if (!ctx) return repeating(c);
  const rand = seededRandom(41);
  const N = 6;
  const owner = new Int16Array(N * N).fill(-1);
  const stones: Array<{ x: number; y: number; w: number; h: number; tone: number; warm: number; tilt: number; turn: number }> = [];
  const sizes: Array<[number, number]> = [[2, 2], [3, 2], [2, 1], [1, 2], [2, 3]];
  const fits = (i: number, j: number, w: number, h: number) => {
    for (let a = 0; a < w; a++) for (let b = 0; b < h; b++) if (i + a >= N || j + b >= N || owner[(j + b) * N + i + a] >= 0) return false;
    return true;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (owner[j * N + i] >= 0) continue;
    const start = Math.floor(rand() * sizes.length);
    let pick: [number, number] = [1, 1];
    for (let k = 0; k < sizes.length; k++) {
      const s = sizes[(start + k) % sizes.length];
      if (fits(i, j, s[0], s[1])) { pick = s; break; }
    }
    for (let a = 0; a < pick[0]; a++) for (let b = 0; b < pick[1]; b++) owner[(j + b) * N + i + a] = stones.length;
    stones.push({ x: i, y: j, w: pick[0], h: pick[1], tone: 0.72 + rand() * 0.26, warm: rand(), tilt: (rand() - 0.5) * 0.12, turn: rand() * 6.28 });
  }
  const broad = tileNoise(S, 5, 4, 11);
  const layers = tileNoise(S, 3, 5, 23, 4);
  const grain = tileNoise(S, 96, 2, 31);
  const ragged = tileNoise(S, 34, 3, 47);
  const img = ctx.createImageData(S, S);
  const u = S / N;
  const joint = S * 0.0052;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const p = y * S + x;
    const st = stones[owner[Math.floor(y / u) * N + Math.floor(x / u)]];
    const dx = Math.min(x - st.x * u, (st.x + st.w) * u - x);
    const dy = Math.min(y - st.y * u, (st.y + st.h) * u - y);
    // rounded corners, and an edge that wanders a little
    const round = S * 0.016;
    let edge = Math.min(dx, dy);
    if (dx < round && dy < round) edge = round - Math.hypot(round - dx, round - dy);
    edge += (ragged[p] - 0.5) * S * 0.007;
    let r: number;
    let g: number;
    let b: number;
    if (edge < joint) {
      const v = 0.34 + grain[p] * 0.2;
      r = v * 1.02; g = v * 0.92; b = v * 0.78;
    } else {
      // look up the noise from a different place for each stone, so no pattern carries across
      const q = mod(y + st.y * 91, S) * S + mod(x + st.x * 137, S);
      const face = (broad[q] - 0.5) * 0.3 + (layers[q] - 0.5) * 0.26 + (grain[p] - 0.5) * 0.16;
      const lean = ((x / u - st.x) / st.w - 0.5) * Math.cos(st.turn) * st.tilt + ((y / u - st.y) / st.h - 0.5) * Math.sin(st.turn) * st.tilt;
      // worn arrises: a light rim, then a hint of shade
      const rim = Math.max(0, 1 - (edge - joint) / (S * 0.006));
      const soft = Math.max(0, 1 - (edge - joint) / (S * 0.03));
      const v = Math.min(1, Math.max(0.2, st.tone * (0.86 + face + lean) + rim * 0.07 - soft * 0.07));
      const iron = Math.max(0, layers[q] - 0.56) * 1.3 * st.warm;
      r = v * (1.0 + iron * 0.12); g = v * (0.95 - iron * 0.12); b = v * (0.87 - iron * 0.34 - st.warm * 0.05);
    }
    img.data[p * 4] = Math.min(255, r * 255);
    img.data[p * 4 + 1] = g * 255;
    img.data[p * 4 + 2] = b * 255;
    img.data[p * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return repeating(c);
}

/** Fine stone grain with no joints, for cut paving and concrete (tiles every 1.6 m). */
export function grainTexture(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  if (!ctx) return repeating(c);
  const a = tileNoise(S, 4, 5, 71);
  const f = tileNoise(S, 80, 2, 72);
  const img = ctx.createImageData(S, S);
  for (let p = 0; p < S * S; p++) {
    const v = 214 + (a[p] - 0.5) * 78 + (f[p] - 0.5) * 46;
    img.data[p * 4] = v;
    img.data[p * 4 + 1] = v * 0.98;
    img.data[p * 4 + 2] = v * 0.95;
    img.data[p * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return repeating(c);
}

/** Close cut lawn (tiles every 2.4 m): thousands of blades over soft patches of light and shade. */
export function lawnTexture(): THREE.CanvasTexture {
  const S = 768;
  const [c, ctx] = canvas(S, S);
  if (!ctx) return repeating(c);
  const patch = tileNoise(S, 4, 4, 7);
  const img = ctx.createImageData(S, S);
  for (let p = 0; p < S * S; p++) {
    const v = 92 + (patch[p] - 0.5) * 70;
    img.data[p * 4] = v * 0.84;
    img.data[p * 4 + 1] = v;
    img.data[p * 4 + 2] = v * 0.56;
    img.data[p * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const rand = seededRandom(7);
  ctx.lineCap = 'round';
  for (let i = 0; i < 30000; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const p = Math.floor(y) * S + Math.floor(x);
    const l = 88 + rand() * 88 + (patch[p] - 0.5) * 80;
    const hue = rand();
    ctx.strokeStyle = `rgba(${l * (0.74 + hue * 0.22)}, ${l}, ${l * (0.42 + hue * 0.16)}, 0.62)`;
    ctx.lineWidth = 0.8 + rand() * 0.9;
    const a = -1.57 + (rand() - 0.5) * 1.9;
    const len = 4 + rand() * 8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.5, y + Math.sin(a) * len * 0.5, x + Math.cos(a) * len + (rand() - 0.5) * 3, y + Math.sin(a) * len);
    ctx.stroke();
  }
  return repeating(c);
}

/** River pebbles for the planted beds (tiles every 1.2 m). */
export function pebbleTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(13);
    ctx.fillStyle = '#2f2923';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 2100; i++) {
      const l = 86 + rand() * 105;
      const warm = rand() * 0.14;
      const x = rand() * S;
      const y = rand() * S;
      const a = rand() * 3;
      const rx = 6 + rand() * 8;
      const ry = 5 + rand() * 4;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        const px = x + ox;
        const py = y + oy;
        if (px < -16 || px > S + 16 || py < -16 || py > S + 16) continue;
        ctx.fillStyle = 'rgba(14, 11, 9, 0.55)';
        ctx.beginPath();
        ctx.ellipse(px + 1.5, py + 2.5, rx, ry, a, 0, 7);
        ctx.fill();
        const g = ctx.createRadialGradient(px - rx * 0.3, py - ry * 0.4, 1, px, py, rx * 1.15);
        g.addColorStop(0, `rgb(${l * 1.16}, ${l * (1.1 - warm * 0.4)}, ${l * (1.02 - warm)})`);
        g.addColorStop(1, `rgb(${l * 0.66}, ${l * 0.61}, ${l * (0.56 - warm * 0.4)})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, a, 0, 7);
        ctx.fill();
      }
    }
  }
  return repeating(c);
}

/** Small crushed stone for the cornhole court (tiles every 1 m): every stone has a lit side, a dark side and a shadow. */
export function gravelTexture(): THREE.CanvasTexture {
  const S = 1024;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(29);
    ctx.fillStyle = '#7d7061';
    ctx.fillRect(0, 0, S, S);
    const N = 6200;
    for (let i = 0; i < N; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = 5 + Math.pow(rand(), 2) * 8;
      const a = rand() * 6.28;
      const n = 5 + Math.floor(rand() * 3);
      const pts: Array<[number, number]> = [];
      for (let k = 0; k < n; k++) {
        const t = a + (k / n) * 6.283;
        const q = r * (0.72 + rand() * 0.4);
        pts.push([Math.cos(t) * q * 1.15, Math.sin(t) * q * 0.88]);
      }
      const l = 140 + rand() * 72;
      const warm = rand();
      const tint = (m: number) => `rgb(${l * m * (0.98 + warm * 0.06)}, ${l * m * (0.94 - warm * 0.02)}, ${l * m * (0.88 - warm * 0.14)})`;
      const draw = (ox: number, oy: number, k: number, fill: string) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        pts.forEach(([px, py], j) => { if (j) ctx.lineTo(ox + px * k, oy + py * k); else ctx.moveTo(ox + px * k, oy + py * k); });
        ctx.fill();
      };
      for (const ox of x < 16 ? [x, x + S] : x > S - 16 ? [x, x - S] : [x]) for (const oy of y < 16 ? [y, y + S] : y > S - 16 ? [y, y - S] : [y]) {
        draw(ox + 1.6, oy + 2.4, 1.04, 'rgba(40, 32, 26, 0.42)');
        draw(ox, oy, 1, tint(0.82));
        draw(ox - r * 0.1, oy - r * 0.14, 0.74, tint(1));
        draw(ox - r * 0.2, oy - r * 0.24, 0.34, tint(1.14));
      }
    }
  }
  return repeating(c);
}

/**
 * Rice paper over a wire frame, folded and waiting: soft pleats down the
 * sides, two hoops showing through, fibres in the sheet (once round the lantern).
 */
export function lanternPaperTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = canvas(S, S);
  if (!ctx) return repeating(c);
  const cloud = tileNoise(S, 5, 4, 141);
  const fibre = tileNoise(S, 40, 3, 142, 0.25);
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const p = y * S + x;
    const v = 1 - y / S;
    // flat panels between four taped corners, with the crisp creases of paper that was folded flat
    const u = x / S;
    const corner = Math.abs(mod(u * 4 + 0.5, 1) - 0.5) / 4;
    const mid = Math.abs(mod(u * 4, 1) - 0.5) / 4;
    const crease = (d: number, w: number) => Math.exp(-Math.pow(d / w, 2));
    let l = 232 + (cloud[p] - 0.5) * 22 + (fibre[p] - 0.5) * 30;
    l *= 1 - 0.2 * crease(corner, 0.0035) + 0.07 * crease(corner - 0.007, 0.004);
    l *= 1 - 0.13 * crease(mid, 0.0022) + 0.06 * crease(mid - 0.004, 0.003);
    for (const h of [0.24, 0.48, 0.72]) l *= 1 - 0.12 * crease(v - h, 0.0028) + 0.06 * crease(v - h - 0.006, 0.004);
    l *= 0.8 + 0.2 * Math.min(1, v * 6);
    img.data[p * 4] = Math.min(255, l * 1.03);
    img.data[p * 4 + 1] = l * 0.955;
    img.data[p * 4 + 2] = l * 0.83;
    img.data[p * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // a brushed sprig of leaves on each side, in faded red ink, and a painted band at the foot
  const rand = seededRandom(143);
  ctx.lineCap = 'round';
  for (let side = 0; side < 4; side++) {
    ctx.save();
    // drawn in centimetres: the paper is wrapped round, so across and up have different scales
    ctx.translate((side + 0.5) * (S / 4), S * 0.80);
    ctx.scale(S * 0.0067, S * 0.0150);
    const lean = 3 + rand() * 4;
    const stem = (q: number): [number, number] => [-3 + lean * q * q * 1.6, -27 * q];
    ctx.strokeStyle = 'rgba(150, 62, 40, 0.62)'; ctx.lineWidth = 0.42;
    ctx.beginPath(); ctx.moveTo(...stem(0));
    for (let k = 1; k <= 8; k++) ctx.lineTo(...stem(k / 8));
    ctx.stroke();
    for (let k = 0; k < 8; k++) {
      const [x, y] = stem(0.16 + k * 0.115); const way = k % 2 ? 1 : -1; const L = 7.2 * (1 - 0.055 * k);
      ctx.save();
      ctx.translate(x, y); ctx.rotate(way * (0.95 - k * 0.05));
      ctx.fillStyle = `rgba(${150 + rand() * 30}, ${62 + rand() * 22}, 40, ${0.42 + rand() * 0.22})`;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(L * 0.34, -L * 0.45, 0, -L); ctx.quadraticCurveTo(-L * 0.34, -L * 0.45, 0, 0); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(160, 70, 42, 0.5)'; ctx.fillRect(0, S * 0.905, S, 3); ctx.fillRect(0, S * 0.925, S, 7);
  return repeating(c);
}

/** Raked sand for the horseshoe pits (tiles every 1.5 m). */
export function sandTexture(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  if (!ctx) return repeating(c);
  const a = tileNoise(S, 5, 4, 91);
  const f = tileNoise(S, 128, 1, 92);
  const img = ctx.createImageData(S, S);
  for (let p = 0; p < S * S; p++) {
    const v = 206 + (a[p] - 0.5) * 60 + (f[p] - 0.5) * 84;
    img.data[p * 4] = v;
    img.data[p * 4 + 1] = v * 0.94;
    img.data[p * 4 + 2] = v * 0.82;
    img.data[p * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return repeating(c);
}

/** Living bark: long grey brown ridges with darker furrows between them (tiles). */
export function gardenBarkTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = canvas(S, S);
  if (!ctx) return repeating(c);
  const wander = tileNoise(S, 4, 3, 61);
  const plates = tileNoise(S, 22, 3, 62, 0.16);
  const fine = tileNoise(S, 64, 2, 63, 0.3);
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const p = y * S + x;
    const sx = mod(Math.round(x + (wander[p] - 0.5) * 46), S);
    const ridge = plates[y * S + sx];
    const furrow = Math.min(1, Math.max(0, (ridge - 0.36) / 0.24));
    const v = 104 + furrow * 40 + (fine[p] - 0.5) * 74 + (wander[p] - 0.5) * 44;
    img.data[p * 4] = v * 0.94;
    img.data[p * 4 + 1] = v * 0.93;
    img.data[p * 4 + 2] = v * 0.9;
    img.data[p * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return repeating(c);
}

/** One leaf: lighter on one side of its midrib, darker toward the stem, with fine side veins. */
function leaf(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, L: number, narrow: number, l: number, hue: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  const shape = (side: number) => {
    ctx.beginPath();
    ctx.moveTo(-L, 0);
    ctx.bezierCurveTo(-L * 0.45, side * L * narrow * 1.25, L * 0.35, side * L * narrow, L, 0);
    ctx.closePath();
  };
  for (const side of [1, -1]) {
    const k = side > 0 ? 1 : 0.8;
    const g = ctx.createLinearGradient(-L, 0, L, 0);
    g.addColorStop(0, `rgb(${l * k * (0.62 + hue * 0.1)}, ${l * k * 0.72}, ${l * k * 0.56})`);
    g.addColorStop(1, `rgb(${l * k * (0.88 + hue * 0.12)}, ${l * k}, ${l * k * (0.8 - hue * 0.14)})`);
    ctx.fillStyle = g;
    shape(side);
    ctx.fill();
  }
  if (L > 9) {
    ctx.strokeStyle = `rgba(${l * 1.1}, ${l * 1.15}, ${l * 0.95}, 0.55)`;
    ctx.lineWidth = Math.max(0.6, L * 0.045);
    ctx.beginPath();
    ctx.moveTo(-L * 0.95, 0);
    ctx.lineTo(L * 0.9, 0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(30, 44, 26, 0.28)';
    ctx.lineWidth = Math.max(0.5, L * 0.025);
    for (let i = -2; i <= 2; i++) {
      const px = i * L * 0.3;
      for (const s of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px + L * 0.24, s * L * narrow * 0.62);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/** A twig thick with small leaves, light grey green so each plant tints its own. */
export function sprigTexture(seed: number, leaves: number, size: number, narrow: number, S = 512): THREE.CanvasTexture {
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(seed);
    for (let i = 0; i < leaves; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.pow(rand(), 0.62) * S * 0.43;
      leaf(ctx, S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, a + (rand() - 0.5) * 1.9, size * (0.7 + rand() * 0.6), narrow, 105 + (i / leaves) * 105 + rand() * 36, rand());
    }
  }
  return clampEdges(toTexture(c, 1, 1));
}

/** A spray of small five petalled blossom, with a few young leaves showing between. */
export function blossomTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(88);
    for (let i = 0; i < 16; i++) {
      const a = rand() * 6.28;
      const d = rand() * S * 0.36;
      ctx.globalAlpha = 1;
      leaf(ctx, S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, a, 24, 0.46, 96, 0.9);
    }
    for (let i = 0; i < 74; i++) {
      const a = rand() * 6.28;
      const d = Math.pow(rand(), 0.6) * S * 0.42;
      const x = S / 2 + Math.cos(a) * d;
      const y = S / 2 + Math.sin(a) * d;
      const R = 21 + rand() * 11;
      const l = 168 + (i / 74) * 56 + rand() * 30;
      const turn = rand() * 6.28;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.scale(1, 0.62 + rand() * 0.38);
      for (let p = 0; p < 5; p++) {
        ctx.save();
        ctx.rotate((p / 5) * 6.283);
        const g = ctx.createLinearGradient(0, 0, R, 0);
        g.addColorStop(0, `rgb(${l * 0.86}, ${l * 0.42}, ${l * 0.55})`);
        g.addColorStop(0.45, `rgb(${l}, ${l * 0.8}, ${l * 0.86})`);
        g.addColorStop(1, `rgb(${l}, ${l * 0.9}, ${l * 0.93})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(R * 0.3, -R * 0.52, R * 0.95, -R * 0.42, R * 0.93, 0);
        ctx.bezierCurveTo(R * 0.95, R * 0.42, R * 0.3, R * 0.52, 0, 0);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = `rgb(${l}, ${l * 0.78}, ${l * 0.4})`;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.13, 0, 7);
      ctx.fill();
      ctx.restore();
    }
  }
  return clampEdges(toTexture(c, 1, 1));
}

/** Solid foliage with no gaps, for the inside of hedges and shrubs (tiles). */
export function foliageTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(33);
    ctx.fillStyle = '#28341f';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const a = rand() * 6.28;
      const L = 11 + rand() * 8;
      const l = 48 + (i / 2600) * 104 + rand() * 34;
      const hue = rand();
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        if (x + ox < -20 || x + ox > S + 20 || y + oy < -20 || y + oy > S + 20) continue;
        leaf(ctx, x + ox, y + oy, a, L, 0.62, l, hue);
      }
    }
  }
  return repeating(c);
}

/** An original cut metal screen: woven bars, seen on the panels behind the fire bench. */
export function screenTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);
    ctx.globalCompositeOperation = 'destination-out';
    const N = 7;
    const u = (S - 24) / N;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const across = (i + j) % 2 === 0;
        for (let k = 0; k < 3; k++) {
          const x = 12 + i * u;
          const y = 12 + j * u;
          const o = (k + 0.5) * (u / 3) - 6;
          if (across) ctx.fillRect(x + 5, y + o, u - 10, 11);
          else ctx.fillRect(x + o, y + 5, 11, u - 10);
        }
      }
    }
  }
  return clampEdges(toTexture(c, 1, 1));
}

/** Small carved wooden sign on the lantern stand. */
export function wishSignTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 128);
  if (ctx) {
    ctx.fillStyle = '#6e4628';
    ctx.fillRect(0, 0, 512, 128);
    const rand = seededRandom(4);
    for (let i = 0; i < 70; i++) {
      ctx.strokeStyle = `rgba(${rand() > 0.5 ? '255, 214, 160' : '40, 20, 8'}, ${0.04 + rand() * 0.07})`;
      ctx.lineWidth = 1 + rand() * 2;
      const y = rand() * 128;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(160, y + (rand() - 0.5) * 14, 340, y + (rand() - 0.5) * 14, 512, y + (rand() - 0.5) * 6);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'italic 600 66px Georgia, "Times New Roman", serif';
    ctx.fillStyle = 'rgba(30, 14, 5, 0.75)';
    ctx.fillText('Make a wish', 256, 63);
    ctx.fillStyle = '#ffe2b0';
    ctx.fillText('Make a wish', 256, 67);
  }
  return clampEdges(toTexture(c, 1, 1));
}
