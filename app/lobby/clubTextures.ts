// Textures for the club, painted on small canvases in the browser instead of
// downloaded as images. Seeded, so the room looks the same on every visit.
// Call these inside useMemo and dispose the result on unmount.

import * as THREE from 'three';
import { seededRandom } from './lobbyMath';
import { canvas, toTexture } from './atriumTextures';
import { SEAL_GOLD, SEAL_GREEN, drawNeonSeal } from './sevenOaksLogo';

/** Large polished stone tiles, dark with a faint cloudy grain. */
export function floorTilesTexture(width: number, depth: number): THREE.CanvasTexture {
  const S = 1024;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(41);
    ctx.fillStyle = '#2a2a33';
    ctx.fillRect(0, 0, S, S);
    // cloudy grain
    for (let i = 0; i < 900; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = 20 + rand() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const light = rand() > 0.5;
      g.addColorStop(0, light ? 'rgba(70,70,84,0.10)' : 'rgba(10,10,16,0.12)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // fine speckle
    for (let i = 0; i < 9000; i++) {
      const v = 30 + Math.floor(rand() * 50);
      ctx.fillStyle = `rgba(${v},${v},${v + 8},0.35)`;
      ctx.fillRect(rand() * S, rand() * S, 1.2, 1.2);
    }
    // 4 x 4 tiles with thin dark joints
    const n = 4;
    const step = S / n;
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        const shade = (rand() - 0.5) * 0.08;
        ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(0,0,0,${-shade})`;
        ctx.fillRect(col * step, row * step, step, step);
      }
    }
    ctx.strokeStyle = 'rgba(8,8,12,0.9)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo(i * step, S);
      ctx.moveTo(0, i * step);
      ctx.lineTo(S, i * step);
      ctx.stroke();
    }
  }
  // each texture repeat covers 4.8 m (four 1.2 m tiles)
  return toTexture(c, width / 4.8, depth / 4.8);
}

/**
 * The rooms seen through the glass side walls: dim lounges with glowing
 * screens, neon lines and a few people, slightly soft as if behind glass.
 */
export function neighbourRoomTexture(seed: number): THREE.CanvasTexture {
  const W = 1024;
  const H = 256;
  const [c, ctx] = canvas(W, H);
  if (ctx) {
    const rand = seededRandom(seed);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0b0a1c');
    bg.addColorStop(0.6, '#1a1030');
    bg.addColorStop(1, '#2a0f2a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.filter = 'blur(2px)';
    // big glowing screens
    for (let i = 0; i < 5; i++) {
      const x = 40 + i * 200 + rand() * 40;
      const w = 90 + rand() * 60;
      const y = 50 + rand() * 30;
      const h = 60 + rand() * 30;
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, '#1b4fd1');
      g.addColorStop(0.5, '#6fd6ff');
      g.addColorStop(1, '#2a2fa8');
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(x, y, w, h);
    }
    ctx.globalAlpha = 1;
    // neon lines
    ctx.strokeStyle = '#ff3e9a';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#ff3e9a';
    ctx.shadowBlur = 14;
    for (const y of [26, 34]) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // tables and people, as soft silhouettes
    ctx.fillStyle = 'rgba(6,4,14,0.85)';
    for (let i = 0; i < 14; i++) {
      const x = rand() * W;
      const h = 70 + rand() * 30;
      ctx.beginPath();
      ctx.ellipse(x, H - h + 8, 7, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x - 9, H - h + 16, 18, h - 20);
    }
    for (let i = 0; i < 6; i++) {
      const x = rand() * W;
      ctx.fillRect(x - 30, H - 58, 60, 5);
      ctx.fillRect(x - 3, H - 58, 6, 58);
    }
    ctx.filter = 'none';
    // floor glow
    const fg = ctx.createLinearGradient(0, H - 30, 0, H);
    fg.addColorStop(0, 'rgba(255,62,154,0)');
    fg.addColorStop(1, 'rgba(255,62,154,0.35)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, H - 30, W, 30);
  }
  const t = toTexture(c, 1, 1);
  t.wrapS = THREE.ClampToEdgeWrapping;
  return t;
}

/** The welcome screen by the door. */
export function welcomeScreenTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 576;
  const [c, ctx] = canvas(W, H);
  if (ctx) {
    // The Seven Oaks Social Club welcome: the neon seal on black, the name in gold.
    ctx.fillStyle = '#0b0809';
    ctx.fillRect(0, 0, W, H);
    drawNeonSeal(ctx, 34, 92, 392);
    const font = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillStyle = SEAL_GOLD;
    ctx.font = `800 74px ${font}`;
    ctx.fillText('Seven Oaks', 470, 96);
    ctx.font = `700 24px ${font}`;
    ctx.fillStyle = SEAL_GREEN;
    ctx.fillText('S O C I A L   C L U B', 474, 182);
    ctx.fillStyle = 'rgba(216,178,106,0.45)';
    ctx.fillRect(472, 228, 300, 3);
    ctx.fillStyle = '#f3efe6';
    ctx.font = `500 32px ${font}`;
    const lines = [
      'Grab a drink at the bar',
      'Dance on the stage',
      'Pull up a seat anywhere',
      'Say hi to someone new',
    ];
    lines.forEach((line, i) => ctx.fillText(line, 474, 262 + i * 56));
  }
  const t = toTexture(c, 1, 1);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Dark acoustic wall slats. */
export function slatTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 64;
  const [c, ctx] = canvas(W, H);
  if (ctx) {
    ctx.fillStyle = '#121019';
    ctx.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 16) {
      const g = ctx.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, '#1d1a26');
      g.addColorStop(0.7, '#17141f');
      g.addColorStop(1, '#09080d');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 14, H);
    }
  }
  return toTexture(c, 6, 1);
}

/** White marble with soft grey veins, for counter tops. */
export function marbleTexture(repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const S = 1024;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(77);
    ctx.fillStyle = '#eeedf1';
    ctx.fillRect(0, 0, S, S);
    // cloudy depth
    for (let i = 0; i < 260; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = 40 + rand() * 160;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${200 + rand() * 30},${200 + rand() * 30},${210 + rand() * 30},0.18)`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // veins: wandering lines, a few strong and many faint
    for (let v = 0; v < 26; v++) {
      let x = rand() * S;
      let y = rand() * S;
      let a = rand() * Math.PI * 2;
      const strong = v < 6;
      ctx.strokeStyle = strong ? 'rgba(120,118,132,0.45)' : 'rgba(150,148,162,0.22)';
      ctx.lineWidth = strong ? 1.6 + rand() * 1.4 : 0.6 + rand() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const steps = 60 + Math.floor(rand() * 90);
      for (let i = 0; i < steps; i++) {
        a += (rand() - 0.5) * 0.5;
        x += Math.cos(a) * 9;
        y += Math.sin(a) * 9;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  return toTexture(c, repeatX, repeatY);
}

/**
 * The front of the bar: dark lacquered vertical flutes, lit from below by a
 * strip of pink light, so the glow is strongest at the floor and fades upward.
 * Used as the emissive map (glow) and the colour map.
 */
export function barFrontTextures(length: number): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const W = 64;
  const H = 512;
  const [c, ctx] = canvas(W, H);
  const [g, gtx] = canvas(W, H);
  if (ctx && gtx) {
    // one flute: shaded like a half round rib
    const rib = ctx.createLinearGradient(0, 0, W, 0);
    rib.addColorStop(0, '#07050a');
    rib.addColorStop(0.35, '#2a1f2c');
    rib.addColorStop(0.55, '#3a2b3c');
    rib.addColorStop(1, '#09060b');
    ctx.fillStyle = rib;
    ctx.fillRect(0, 0, W, H);
    // the glow: bright at the bottom, fading up, brighter on the rib crest
    const up = gtx.createLinearGradient(0, H, 0, 0);
    up.addColorStop(0, 'rgba(255,60,150,1)');
    up.addColorStop(0.18, 'rgba(255,60,150,0.55)');
    up.addColorStop(0.55, 'rgba(255,60,150,0.12)');
    up.addColorStop(1, 'rgba(255,60,150,0.02)');
    gtx.fillStyle = '#000';
    gtx.fillRect(0, 0, W, H);
    gtx.fillStyle = up;
    gtx.fillRect(0, 0, W, H);
    gtx.globalCompositeOperation = 'multiply';
    const crest = gtx.createLinearGradient(0, 0, W, 0);
    crest.addColorStop(0, '#202020');
    crest.addColorStop(0.5, '#ffffff');
    crest.addColorStop(1, '#202020');
    gtx.fillStyle = crest;
    gtx.fillRect(0, 0, W, H);
  }
  // about 12 cm per flute
  const repeat = Math.max(1, Math.round(length / 0.12));
  const map = toTexture(c, repeat, 1);
  const glow = toTexture(g, repeat, 1);
  map.wrapT = THREE.ClampToEdgeWrapping;
  glow.wrapT = THREE.ClampToEdgeWrapping;
  return { map, glow };
}

/**
 * The back bar wall: backlit onyx. Warm pink light glowing through stone,
 * brightest in bands just above each glass shelf, with soft natural veining.
 */
export function backBarTexture(shelfYs: number[], bottom: number, height: number): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const [c, ctx] = canvas(W, H);
  if (ctx) {
    const rand = seededRandom(19);
    ctx.fillStyle = '#3a0f26';
    ctx.fillRect(0, 0, W, H);
    // light bands behind each shelf (LED strips just above the glass)
    for (const y of shelfYs) {
      const py = H - ((y - bottom) / height) * H;
      const band = ctx.createLinearGradient(0, py - 120, 0, py + 6);
      band.addColorStop(0, 'rgba(255,120,190,0)');
      band.addColorStop(0.75, 'rgba(255,120,190,0.55)');
      band.addColorStop(1, 'rgba(255,190,220,0.9)');
      ctx.fillStyle = band;
      ctx.fillRect(0, py - 120, W, 126);
    }
    // onyx: cloudy patches and fine wavy veins
    for (let i = 0; i < 220; i++) {
      const x = rand() * W;
      const y = rand() * H;
      const r = 30 + rand() * 120;
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      const light = rand() > 0.45;
      gr.addColorStop(0, light ? 'rgba(255,170,210,0.16)' : 'rgba(40,5,25,0.22)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let v = 0; v < 40; v++) {
      let x = rand() * W;
      let y = rand() * H;
      ctx.strokeStyle = `rgba(255,${190 + rand() * 50},${220 + rand() * 30},${0.08 + rand() * 0.14})`;
      ctx.lineWidth = 0.8 + rand() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let i = 0; i < 50; i++) {
        x += 10 + rand() * 6;
        y += Math.sin(i * 0.4 + v) * 3 + (rand() - 0.5) * 4;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // darker towards the ends of the wall
    const ends = ctx.createLinearGradient(0, 0, W, 0);
    ends.addColorStop(0, 'rgba(0,0,0,0.5)');
    ends.addColorStop(0.15, 'rgba(0,0,0,0)');
    ends.addColorStop(0.85, 'rgba(0,0,0,0)');
    ends.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = ends;
    ctx.fillRect(0, 0, W, H);
  }
  const t = toTexture(c);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** A fine woven upholstery pattern, used to make a bump map for fabric. */
export function weaveTexture(repeat: number): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  if (ctx) {
    const rand = seededRandom(5);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, S, S);
    const step = 4;
    for (let y = 0; y < S; y += step) {
      for (let x = 0; x < S; x += step) {
        const over = ((x + y) / step) % 2 === 0;
        const v = (over ? 150 : 100) + Math.floor((rand() - 0.5) * 40);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, step - 1, step - 1);
      }
    }
  }
  return toTexture(c, repeat, repeat, false);
}

/** The DJ's laptop: two decks of music software, each with a waveform. */
export function djScreenTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 320;
  const [c, ctx] = canvas(W, H);
  if (ctx) {
    const rand = seededRandom(23);
    ctx.fillStyle = '#0a0c12';
    ctx.fillRect(0, 0, W, H);
    // header bar
    ctx.fillStyle = '#151a24';
    ctx.fillRect(0, 0, W, 22);
    for (const [col, colour] of ['#ff3d9a', '#5fe6ff'].entries()) {
      const y0 = 34 + col * 62;
      ctx.fillStyle = '#10141c';
      ctx.fillRect(8, y0, W - 16, 52);
      // waveform
      ctx.fillStyle = colour;
      for (let x = 0; x < W - 16; x += 2) {
        const amp = (0.25 + 0.75 * Math.abs(Math.sin(x * 0.045 + col * 2) * Math.sin(x * 0.011))) * (0.6 + rand() * 0.4) * 22;
        ctx.fillRect(8 + x, y0 + 26 - amp, 1.4, amp * 2);
      }
      // playhead
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(W / 2, y0 - 2, 2, 56);
    }
    // two deck panels with a big jog wheel each, and the track list
    for (const k of [0, 1]) {
      const cx = 64 + k * 384;
      ctx.strokeStyle = k === 0 ? '#ff3d9a' : '#5fe6ff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, 205, 40, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#1b2130';
      ctx.beginPath();
      ctx.arc(cx, 205, 30, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let r = 0; r < 6; r++) {
      ctx.fillStyle = r === 1 ? '#23324a' : r % 2 ? '#121722' : '#0f131c';
      ctx.fillRect(132, 168 + r * 22, 248, 20);
      ctx.fillStyle = '#7f8ba3';
      ctx.fillRect(140, 175 + r * 22, 60 + rand() * 120, 5);
    }
  }
  return toTexture(c);
}
