// Small helpers that write to the shared aim and camera objects. They live
// outside components so React's rules (no writing to props) stay happy: these
// objects are plain mutable refs shared with the 3D scene.

import type { MutableRefObject } from 'react';
import type * as THREE from 'three';
import type { View } from './stations';

export function setPoolDirection(aim: MutableRefObject<{ dx: number; dz: number }>, angleChange: number) {
  const a = aim.current;
  const ang = Math.atan2(a.dx, a.dz) + angleChange;
  a.dx = Math.sin(ang);
  a.dz = Math.cos(ang);
}

export function setPoolPower(aim: MutableRefObject<{ power: number }>, power: number) {
  aim.current.power = power;
}

export function nudgeDartAim(aim: MutableRefObject<{ x: number; y: number }>, dx: number, dy: number) {
  const a = aim.current;
  a.x = Math.max(-0.2, Math.min(0.2, a.x + dx));
  a.y = Math.max(-0.2, Math.min(0.2, a.y + dy));
}

export function setBowlAim(aim: MutableRefObject<{ x: number; curve: number }>, x: number, curve: number) {
  aim.current.x = x;
  aim.current.curve = curve;
}

export function setGameCamera(gameView: MutableRefObject<{ view: View | null }>, view: View) {
  gameView.current.view = view;
}

/** The terrace games: the view, where your body stands, and that you see yourself throw. */
export function setGameView(gameView: MutableRefObject<{ view: View | null; body: { x: number; z: number; r: number; seat: number | null } | null; self?: boolean }>, view: View, body: { x: number; z: number; r: number; seat: number | null } | null, self: boolean) {
  const g = gameView.current;
  if (!g.view) return;
  g.view = view; g.body = body; g.self = self;
}

export function markTextureDirty(t: THREE.Texture) {
  t.needsUpdate = true;
}
