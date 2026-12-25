// Where the room is drawn on the screen when a panel takes part of it. On a
// phone a game's panel covers half the picture, and the pins, the cue ball or
// the dartboard used to end up behind it. The picture is moved, and drawn a
// little smaller, so what you play sits in the part that is free.

import type { Camera, PerspectiveCamera } from 'three';

export interface Panel { left: number; top: number; right: number; bottom: number; /** What is played is small in the picture: draw it this much larger. */ zoom?: number }
/** `s`: how large the scene is drawn. `x`, `y`: where its middle goes, in dots from the middle of the screen. */
export interface Frame { s: number; x: number; y: number }

const FULL: Frame = { s: 1, x: 0, y: 0 };
/** The row of buttons along the top. */
const TOP = 56;

/** The best free part of a `w` by `h` screen beside `p`, and how to draw the scene in it. */
export function frameBeside(w: number, h: number, p: Panel | null): Frame {
  if (!p || !(w > 0 && h > 0) || p.right <= p.left || p.bottom <= p.top) return FULL;
  const free = [
    { l: 0, t: TOP, r: w, b: p.top },
    { l: 0, t: TOP, r: p.left, b: h },
    { l: p.right, t: TOP, r: w, b: h },
  ].map((f) => ({ ...f, w: Math.max(0, f.r - f.l), h: Math.max(0, f.b - f.t) }));
  // the roomiest one that is not just a strip
  const worth = (f: { w: number; h: number }) => Math.min(f.w / w, f.h / h) * 2 + (f.w * f.h) / (w * h);
  const best = free.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  if (best.w < 60 || best.h < 60) return FULL;
  const s = Math.min(1, Math.max(0.5, Math.sqrt((best.w / w) * (best.h / h)) * 1.02)) * (p.zoom ?? 1);
  return { s, x: (best.l + best.r) / 2 - w / 2, y: (best.t + best.b) / 2 - h / 2 };
}

const now: Frame = { ...FULL };
const space: { panel: Panel | null } = { panel: null };
/** The game panel tells where it is (null: gone). */
export function setGamePanel(p: Panel | null) { space.panel = p; }
export const gamePanel = () => space.panel;

/** Glides the picture into its place. `k`: how much of the way this frame (0 to 1). */
export function frameView(cam: Camera, w: number, h: number, to: Frame | null, k: number) {
  const pc = cam as PerspectiveCamera;
  if (!pc.isPerspectiveCamera) return;
  const g = to ?? FULL;
  if (g === FULL && !pc.view?.enabled) return;
  now.s += (g.s - now.s) * k; now.x += (g.x - now.x) * k; now.y += (g.y - now.y) * k;
  if (g === FULL && Math.abs(now.s - 1) < 0.002 && Math.abs(now.x) < 0.5 && Math.abs(now.y) < 0.5) {
    Object.assign(now, FULL);
    pc.clearViewOffset();
    return;
  }
  const fw = w * now.s; const fh = h * now.s;
  const x = fw / 2 - (w / 2 + now.x); const y = fh / 2 - (h / 2 + now.y);
  const v = pc.view;
  if (v?.enabled && v.fullWidth === fw && v.fullHeight === fh && v.offsetX === x && v.offsetY === y && v.width === w && v.height === h) return;
  pc.setViewOffset(fw, fh, x, y, w, h);
}
