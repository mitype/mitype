'use client';
// The real lights that fall on people out on the terrace (the garden itself is
// lit when it is built, see gardenBake.ts). They are here from the very start,
// not loaded with the garden: adding a light later makes the graphics card
// prepare every material in the club all over again.

import { useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { DECK, FIRE, QUIET, WISH } from './gardenLayout';
import { isOutside } from './lobbyMath';
import { inCanoe, inForest } from './forestPath';
import { forest } from './forestState';
import { lensOf, selfie } from './selfie';
import type { SelfState } from './Club';

/** Places with their own warm light on people: x, y, z, and how strong if not the usual 30 (across a game court it has to reach both players). One light serves them all, moving to the one nearest you. */
const POOLS: ReadonlyArray<readonly [number, number, number, number?]> = [
  [17.2, 3.2, 2.6], [WISH.x - 0.6, 3.0, WISH.z], [QUIET.table.x, 2.9, QUIET.table.z], [16.4, 4, -12, 95], [25.3, 3.4, -14.2, 38], [36.5, 3.4, -12.4, 38], [30, 3, -4],
];
interface Glow { near: number; at: number; k: number; out: number; wood: number }

const EVENING = { sky: new THREE.Color('#ffd9bd'), ground: new THREE.Color('#6a4a44'), key: new THREE.Color('#ffc79a') };
const FOREST = { sky: new THREE.Color(), ground: new THREE.Color(), key: new THREE.Color() };
/** In the forest, people are lit by whatever is glowing beside them. */
function forestLight(sky: THREE.HemisphereLight | null, key: THREE.DirectionalLight | null, g: Glow, inside: boolean, dt: number) {
  g.wood += ((inside ? 1 : 0) - g.wood) * Math.min(1, dt * 2);
  if (!sky || !key) return;
  const k = g.wood;
  const [a, l, f] = [forest.soft, forest.lit, forest.from];
  FOREST.sky.setRGB(0.34 + a[0] * 2.4, 0.46 + a[1] * 2.4, 0.66 + a[2] * 2.4);
  FOREST.ground.setRGB(0.12 + a[0] * 1.6, 0.22 + a[1] * 1.6, 0.26 + a[2] * 1.6);
  FOREST.key.setRGB(0.20 + Math.min(3, l[0] * 3), 0.30 + Math.min(3, l[1] * 3), 0.55 + Math.min(3, l[2] * 3));
  const ease = Math.min(1, dt * 3);
  if (k < 0.004 && !selfie.now) { sky.color.copy(EVENING.sky); sky.groundColor.copy(EVENING.ground); key.color.copy(EVENING.key); key.position.set(20, 14, 8); return; }
  sky.color.lerp(scratch.copy(EVENING.sky).lerp(FOREST.sky, k), ease);
  sky.groundColor.lerp(scratch.copy(EVENING.ground).lerp(FOREST.ground, k), ease);
  key.color.lerp(scratch.copy(EVENING.key).lerp(FOREST.key, k), ease);
  way.set(20, 14, 8).normalize().lerp(toward.set(f[0], Math.max(0.15, f[1]), f[2]).normalize(), k).multiplyScalar(20);
  if (selfie.now) {
    // a selfie: the glow of the forest from behind, so dark hair and dark clothes stand out from the night
    const c = lensOf(selfie.now, performance.now(), 0); const l = Math.hypot(c.tx - c.x, c.tz - c.z) || 1;
    way.set((c.tx - c.x) / l * 16 - (c.tz - c.z) / l * 9, 12, (c.tz - c.z) / l * 16 + (c.tx - c.x) / l * 9);
    key.color.lerp(RIM, ease);
  }
  key.position.lerp(way, ease);
}
/** The pool light's colour, and a phone screen's. */
const WARM = new THREE.Color('#ffc489');
const SCREEN = new THREE.Color('#ffe4cc');
const RIM = new THREE.Color(0.45, 1.1, 1.5);
const scratch = new THREE.Color();
const way = new THREE.Vector3();
const toward = new THREE.Vector3();

function setLight(l: THREE.Light | null, v: number) { if (l) l.intensity = v; }

function glowNearby(l: THREE.PointLight | null, g: Glow, x: number, z: number, dt: number, studio: boolean) {
  if (!l) return;
  if (studio) {
    // My look: light from above and a little behind, so hair and shoulders stand out
    g.near += (13 - g.near) * Math.min(1, dt * 5);
    l.color.copy(SCREEN);
    l.position.set(x - 0.5, 2.75, z + 0.35);
    l.intensity = g.near;
    return;
  }
  const snap = selfie.now;
  if (snap) {
    // the screen's own glow on your faces, from just above the camera
    const c = lensOf(snap, performance.now(), 0);
    l.position.set(c.x + (c.x - c.tx) * 0.25, c.y + 0.42, c.z + (c.z - c.tz) * 0.25);
    g.near += (3.9 - g.near) * Math.min(1, dt * 6);
    l.color.copy(SCREEN);
    l.intensity = g.near;
    return;
  }
  if (inForest(x, z)) {
    l.color.copy(WARM);
    // out here it goes along with you, like the canoe's own lamps: friends beside you have faces, not outlines
    g.k = Math.max(0, g.k - dt * 2.5);
    g.near += ((inCanoe(x, z) ? 7.5 : 4.2) - g.near) * Math.min(1, dt * 2);
    l.position.set(x, 1.55, z);
    l.intensity = g.near;
    return;
  }
  g.near = 0;
  l.color.copy(WARM);
  let best = 0;
  let bestD = Infinity;
  POOLS.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[2] - z) - (i === g.at ? 1.5 : 0); if (d < bestD) { bestD = d; best = i; } });
  // fade down, move, fade up
  if (best !== g.at) { g.k -= dt * 2.5; if (g.k <= 0) { g.k = 0; g.at = best; } } else g.k = Math.min(1, g.k + dt * 2.5);
  const p = POOLS[g.at];
  l.position.set(p[0], p[1], p[2]);
  l.intensity = (p[3] ?? 30) * g.k;
}

/** Evening light on people outside comes up as you step out, and leaves the club's own lighting alone. */
function dusk(g: Glow, outside: boolean, dt: number): number {
  g.out += ((outside ? 1 : 0) - g.out) * Math.min(1, dt * 2.5);
  return g.out;
}

export function GardenLights({ selfRef }: { selfRef: MutableRefObject<SelfState> }) {
  const fire = useRef<THREE.PointLight>(null);
  const pool = useRef<THREE.PointLight>(null);
  const sky = useRef<THREE.HemisphereLight>(null);
  const key = useRef<THREE.DirectionalLight>(null);
  const glow = useRef<Glow>({ near: 0, at: 0, k: 1, out: 0, wood: 0 });
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const me = selfRef.current;
    const out = dusk(glow.current, isOutside(me.x), dt);
    setLight(sky.current, 1.5 * out);
    setLight(key.current, 0.9 * out);
    forestLight(sky.current, key.current, glow.current, inForest(me.x, me.z), dt);
    glowNearby(pool.current, glow.current, me.x, me.z, dt, !!me.studio);
    setLight(fire.current, 16 + 2.2 * Math.sin(t * 9.1) + 0.8 * Math.sin(t * 14.7 + 1));
  });
  return (
    <>
      <pointLight ref={fire} position={[FIRE.x, DECK.height + 1, FIRE.z]} intensity={16} distance={9} decay={2} color="#ff9a55" />
      <pointLight ref={pool} position={[17.2, 3.2, 2.6]} intensity={26} distance={13} decay={2} color="#ffc489" />
      <hemisphereLight ref={sky} args={['#ffd9bd', '#6a4a44', 0]} />
      <directionalLight ref={key} position={[20, 14, 8]} intensity={0} color="#ffc79a" />
    </>
  );
}
