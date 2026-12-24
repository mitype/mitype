// Painted textures for the garden, drawn once on a canvas (nothing to download).

import * as THREE from 'three';
import { canvas, toTexture } from './atriumTextures';
import { seededRandom } from './lobbyMath';

function clampEdges(t: THREE.CanvasTexture): THREE.CanvasTexture {
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function repeating(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = toTexture(c, 1, 1);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Large natural flagstones of mixed sizes (tiles every 3 m). */
export function flagstoneTexture(): THREE.CanvasTexture {
  const S = 768;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(41);
    ctx.fillStyle = '#4a453f';
    ctx.fillRect(0, 0, S, S);
    // stones laid on a 6 by 6 grid, joined into bigger ones
    const N = 6;
    const u = S / N;
    const taken = new Set<string>();
    const sizes: Array<[number, number]> = [[2, 2], [3, 2], [2, 1], [1, 2], [2, 3], [1, 1]];
    const fits = (i: number, j: number, w: number, h: number) => {
      for (let a = 0; a < w; a++) for (let b = 0; b < h; b++) if (i + a >= N || j + b >= N || taken.has(`${i + a},${j + b}`)) return false;
      return true;
    };
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        if (taken.has(`${i},${j}`)) continue;
        const start = Math.floor(rand() * 5);
        let pick: [number, number] = [1, 1];
        for (let k = 0; k < sizes.length; k++) {
          const s = sizes[(start + k) % sizes.length];
          if (fits(i, j, s[0], s[1])) { pick = s; break; }
        }
        for (let a = 0; a < pick[0]; a++) for (let b = 0; b < pick[1]; b++) taken.add(`${i + a},${j + b}`);
        const x = i * u + 3;
        const y = j * u + 3;
        const w = pick[0] * u - 6;
        const h = pick[1] * u - 6;
        const tone = 172 + rand() * 46;
        const warm = rand() * 16;
        ctx.fillStyle = `rgb(${tone + warm}, ${tone}, ${tone - warm - 6})`;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 5 + rand() * 7);
        ctx.fill();
        ctx.save();
        ctx.clip();
        for (let k = 0; k < 60; k++) {
          const l = rand() > 0.5 ? 255 : 60;
          ctx.fillStyle = `rgba(${l}, ${l - 10}, ${l - 25}, ${0.02 + rand() * 0.05})`;
          ctx.beginPath();
          ctx.ellipse(x + rand() * w, y + rand() * h, 8 + rand() * 46, 4 + rand() * 18, rand() * 0.8, 0, 7);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(255, 246, 230, 0.35)';
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, w, h + 6);
        ctx.restore();
      }
    }
  }
  return repeating(c);
}

/** Clipped lawn, with soft mowing stripes (tiles every 2 m). */
export function lawnTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(7);
    ctx.fillStyle = '#8f9f78';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 15000; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const l = 95 + rand() * 130;
      ctx.strokeStyle = `rgba(${l * 0.86}, ${l}, ${l * 0.62}, 0.55)`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 5, y - 3 - rand() * 7);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255, 255, 220, 0.10)';
    ctx.fillRect(0, 0, S / 2, S);
  }
  return repeating(c);
}

/** River pebbles for the planted beds (tiles every 1.2 m). */
export function pebbleTexture(): THREE.CanvasTexture {
  const S = 384;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(13);
    ctx.fillStyle = '#2c2723';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 1500; i++) {
      const l = 90 + rand() * 120;
      const x = rand() * S;
      const y = rand() * S;
      const a = rand() * 3;
      const rx = 5 + rand() * 7;
      const ry = 4 + rand() * 4;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        if (x + ox < -14 || x + ox > S + 14 || y + oy < -14 || y + oy > S + 14) continue;
        ctx.fillStyle = `rgb(${l}, ${l * 0.95}, ${l * 0.88})`;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, rx, ry, a, 0, 7);
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 16, 14, 0.7)';
        ctx.stroke();
      }
    }
  }
  return repeating(c);
}

/** A sprig of many small leaves, light grey so each plant tints its own. */
export function sprigTexture(seed: number, leaves: number, size: number, narrow: number): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(seed);
    for (let i = 0; i < leaves; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.pow(rand(), 0.6) * S * 0.4;
      const l = 120 + (i / leaves) * 110 + rand() * 25;
      ctx.save();
      ctx.translate(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d);
      ctx.rotate(a + (rand() - 0.5) * 1.6);
      ctx.fillStyle = `rgb(${l * 0.94}, ${l}, ${l * 0.84})`;
      const L = size * (0.7 + rand() * 0.6);
      ctx.beginPath();
      ctx.moveTo(-L, 0);
      ctx.quadraticCurveTo(0, -L * narrow, L, 0);
      ctx.quadraticCurveTo(0, L * narrow, -L, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40, 55, 35, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-L, 0);
      ctx.lineTo(L, 0);
      ctx.stroke();
      ctx.restore();
    }
  }
  return clampEdges(toTexture(c, 1, 1));
}

/** A garden rose seen from the front: layered round petals. */
export function roseTexture(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(5);
    for (let ring = 0; ring < 6; ring++) {
      const r = 40 - ring * 7;
      const petals = 7 - Math.floor(ring / 2);
      for (let i = 0; i < petals; i++) {
        const a = (i / petals) * Math.PI * 2 + ring * 0.6 + rand() * 0.3;
        const l = 205 + (ring % 2) * 26 + rand() * 20 - (ring > 3 ? 45 : 0);
        ctx.fillStyle = `rgb(${l}, ${l * 0.97}, ${l * 0.95})`;
        ctx.strokeStyle = 'rgba(120, 50, 50, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(64 + Math.cos(a) * r * 0.55, 64 + Math.sin(a) * r * 0.55, r * 0.62, r * 0.5, a + Math.PI / 2, 0, 7);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  return clampEdges(toTexture(c, 1, 1));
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
