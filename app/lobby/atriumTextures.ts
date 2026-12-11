// Textures for the atrium, painted on small canvases in the browser instead
// of downloaded as images. Everything is seeded, so the room looks the same
// on every visit. Call these inside useMemo and dispose the result on unmount.

import * as THREE from 'three';
import { seededRandom } from './lobbyMath';

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

export function toTexture(c: HTMLCanvasElement, repeatX = 1, repeatY = 1, color = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 4;
  return t;
}

/** Warm herringbone wood floor, like the Book Club room. */
export function woodFloorTexture(day: boolean): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 512);
  if (ctx) {
    const rand = seededRandom(11);
    const base = day ? [178, 116, 70] : [150, 88, 48];
    ctx.fillStyle = `rgb(${base.join(',')})`;
    ctx.fillRect(0, 0, 512, 512);
    const plankL = 128;
    const plankW = 32;
    for (let row = -2; row < 20; row++) {
      for (let col = -2; col < 10; col++) {
        const shade = (rand() - 0.5) * 34;
        ctx.fillStyle = `rgb(${base.map((v) => Math.max(0, Math.min(255, Math.round(v + shade)))).join(',')})`;
        ctx.save();
        const x = col * plankL + (row % 2) * plankW;
        const y = row * plankW;
        ctx.translate(x, y);
        ctx.rotate(row % 2 ? Math.PI / 4 : -Math.PI / 4);
        ctx.fillRect(0, 0, plankL - 2, plankW - 2);
        ctx.strokeStyle = 'rgba(40, 20, 8, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(0, 0, plankL - 2, plankW - 2);
        ctx.restore();
      }
    }
    // fine grain
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rand() > 0.5 ? '#000' : '#fff';
      ctx.fillRect(rand() * 512, rand() * 512, 1 + rand() * 6, 1);
    }
    ctx.globalAlpha = 1;
  }
  return toTexture(c, 6, 6);
}

/** Vertical wood grain for the walls. */
export function wallWoodTexture(day: boolean): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 256);
  if (ctx) {
    const rand = seededRandom(5);
    ctx.fillStyle = day ? '#b87a48' : '#9a5f34';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 160; i++) {
      const x = rand() * 256;
      ctx.strokeStyle = `rgba(${rand() > 0.5 ? '255,220,180' : '60,30,10'}, ${0.04 + rand() * 0.08})`;
      ctx.lineWidth = 1 + rand() * 3;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + rand() * 8 - 4, 85, x + rand() * 8 - 4, 170, x + rand() * 6 - 3, 256);
      ctx.stroke();
    }
  }
  return toTexture(c, 2, 2);
}

/** A ring of forest seen through the windows, painted on the inside of a cylinder. */
export function forestTexture(day: boolean): THREE.CanvasTexture {
  const W = 2048;
  const H = 512;
  const [c, ctx] = canvas(W, H);
  if (ctx) {
    const rand = seededRandom(day ? 21 : 22);
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    if (day) {
      sky.addColorStop(0, '#8fc3ee');
      sky.addColorStop(0.55, '#cfe6f5');
      sky.addColorStop(1, '#e9f0e6');
    } else {
      sky.addColorStop(0, '#0d1433');
      sky.addColorStop(0.5, '#2a2a66');
      sky.addColorStop(0.8, '#6a4a86');
      sky.addColorStop(1, '#2a2340');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    if (!day) {
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.3 + rand() * 0.7})`;
        ctx.fillRect(rand() * W, rand() * H * 0.45, 1.5, 1.5);
      }
    }
    // three layers of pines, far to near
    const layers = day
      ? ['#7fa58a', '#4f7d5c', '#2f5a3c']
      : ['#2a3352', '#1a2238', '#0d1322'];
    layers.forEach((color, li) => {
      ctx.fillStyle = color;
      // About 25 canvas pixels per metre on the forest ring; the windows see
      // roughly 0 to 6 m, so trees are 2 to 6 m tall and the sky shows above.
      const baseY = H * (0.66 + li * 0.06);
      const count = 80 + li * 30;
      for (let i = 0; i < count; i++) {
        const x = (i / count) * W + rand() * 20;
        const h = (40 + rand() * 75) * (1 + li * 0.3);
        const w = h * 0.32;
        for (let tier = 0; tier < 4; tier++) {
          const ty = baseY - h + (tier * h) / 4.5;
          const tw = w * (0.45 + tier * 0.2);
          ctx.beginPath();
          ctx.moveTo(x, ty);
          ctx.lineTo(x - tw / 2, ty + h / 2.6);
          ctx.lineTo(x + tw / 2, ty + h / 2.6);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.fillRect(0, baseY, W, H - baseY);
    });
  }
  return toTexture(c, 2, 1);
}

/** Sky dome seen through the skylight: stars at night, soft clouds by day. */
export function skyTexture(day: boolean): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const [c, ctx] = canvas(W, H);
  if (ctx) {
    const rand = seededRandom(day ? 31 : 32);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    if (day) {
      g.addColorStop(0, '#5aa2e6');
      g.addColorStop(0.5, '#a9d2f2');
      g.addColorStop(1, '#e9f2f6');
    } else {
      g.addColorStop(0, '#060a1f');
      g.addColorStop(0.45, '#141d4a');
      g.addColorStop(0.75, '#3a2f6e');
      g.addColorStop(1, '#4a3560');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (day) {
      for (let i = 0; i < 26; i++) {
        const x = rand() * W;
        const y = rand() * H * 0.5;
        for (let p = 0; p < 7; p++) {
          const r = 18 + rand() * 30;
          const cg = ctx.createRadialGradient(x + p * 16, y + rand() * 8, 0, x + p * 16, y, r);
          cg.addColorStop(0, 'rgba(255,255,255,0.55)');
          cg.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = cg;
          ctx.fillRect(x + p * 16 - r, y - r, r * 2, r * 2);
        }
      }
    } else {
      for (let i = 0; i < 700; i++) {
        const s = rand() < 0.08 ? 2.2 : 1.2;
        ctx.fillStyle = `rgba(255,${235 + Math.round(rand() * 20)},${215 + Math.round(rand() * 40)},${0.35 + rand() * 0.65})`;
        ctx.fillRect(rand() * W, rand() * H * 0.7, s, s);
      }
    }
  }
  const t = toTexture(c, 1, 1);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** One leaf on a transparent background, used for the tree, plants and vines. */
export function leafTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 128);
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.translate(64, 64);
    ctx.rotate(-Math.PI / 4);
    const g = ctx.createLinearGradient(-50, 0, 50, 0);
    // light grey so the material colour tints it (day and night greens)
    g.addColorStop(0, '#c9d4c2');
    g.addColorStop(1, '#ffffff');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-54, 0);
    ctx.bezierCurveTo(-30, -34, 30, -34, 54, 0);
    ctx.bezierCurveTo(30, 34, -30, 34, -54, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60, 80, 55, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-54, 0);
    ctx.lineTo(54, 0);
    ctx.stroke();
  }
  const t = toTexture(c, 1, 1);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Bark: dark vertical ridges. */
export function barkTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 256);
  if (ctx) {
    const rand = seededRandom(41);
    ctx.fillStyle = '#5a4030';
    ctx.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 90; i++) {
      const x = rand() * 128;
      ctx.strokeStyle = `rgba(${rand() > 0.6 ? '120,95,70' : '30,20,12'}, ${0.3 + rand() * 0.5})`;
      ctx.lineWidth = 1 + rand() * 4;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + rand() * 16 - 8, 90, x + rand() * 16 - 8, 170, x, 256);
      ctx.stroke();
    }
    // moss patches
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(90, 120, 50, ${0.15 + rand() * 0.25})`;
      ctx.beginPath();
      ctx.arc(rand() * 128, rand() * 256, 4 + rand() * 10, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return toTexture(c, 2, 6);
}

/**
 * Builds a normal map (surface relief) from a painted texture: darker
 * pixels are treated as grooves. Gives wood planks, grain and bark real
 * depth under the lights without downloading extra images.
 */
export function reliefFrom(source: THREE.CanvasTexture, strength = 2): THREE.CanvasTexture {
  const src = source.image as HTMLCanvasElement;
  const w = src.width;
  const h = src.height;
  const [c, ctx] = canvas(w, h);
  const sctx = src.getContext('2d');
  if (ctx && sctx) {
    const data = sctx.getImageData(0, 0, w, h).data;
    const height = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      height[i] = (data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114) / 255;
    }
    const out = ctx.createImageData(w, h);
    const at = (x: number, y: number) => height[((y + h) % h) * w + ((x + w) % w)];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
        const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
        const len = Math.hypot(dx, dy, 1);
        const o = (y * w + x) * 4;
        out.data[o] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
        out.data[o + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
        out.data[o + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
        out.data[o + 3] = 255;
      }
    }
    ctx.putImageData(out, 0, 0);
  }
  const t = toTexture(c, source.repeat.x, source.repeat.y, false);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Glowing sign text, for the sign above the bar. */
export function signTexture(text: string, color: string): { texture: THREE.CanvasTexture; aspect: number } {
  const H = 160;
  const [probe, pctx] = canvas(8, 8);
  void probe;
  const font = `700 ${Math.round(H * 0.62)}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  let width = 800;
  if (pctx) {
    pctx.font = font;
    width = Math.ceil(pctx.measureText(text).width + H * 0.8);
  }
  const [c, ctx] = canvas(width, H);
  if (ctx) {
    ctx.clearRect(0, 0, width, H);
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = color;
    ctx.shadowBlur = H * 0.18;
    ctx.fillStyle = color;
    ctx.fillText(text, width / 2, H / 2);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.85;
    ctx.fillText(text, width / 2, H / 2);
  }
  const t = toTexture(c, 1, 1);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return { texture: t, aspect: width / H };
}

export function disposeAll(items: Array<{ dispose: () => void }>): void {
  for (const i of items) i.dispose();
}
