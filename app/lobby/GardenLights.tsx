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
import type { SelfState } from './Club';

/** Places with their own warm light on people: x, y, z. One light serves them all, moving to the one nearest you. */
const POOLS: ReadonlyArray<readonly [number, number, number]> = [
  [17.2, 3.2, 2.6], [WISH.x - 0.6, 3.0, WISH.z], [QUIET.table.x, 2.9, QUIET.table.z], [16.4, 3.4, -15], [25.3, 3.4, -15.4], [36.4, 3.4, -14.4], [30, 3, -4],
];
interface Glow { at: number; k: number; out: number }

function setLight(l: THREE.Light | null, v: number) { if (l) l.intensity = v; }

function glowNearby(l: THREE.PointLight | null, g: Glow, x: number, z: number, dt: number) {
  if (!l) return;
  let best = 0;
  let bestD = Infinity;
  POOLS.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[2] - z) - (i === g.at ? 1.5 : 0); if (d < bestD) { bestD = d; best = i; } });
  // fade down, move, fade up
  if (best !== g.at) { g.k -= dt * 2.5; if (g.k <= 0) { g.k = 0; g.at = best; } } else g.k = Math.min(1, g.k + dt * 2.5);
  const p = POOLS[g.at];
  l.position.set(p[0], p[1], p[2]);
  l.intensity = 30 * g.k;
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
  const glow = useRef<Glow>({ at: 0, k: 1, out: 0 });
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const me = selfRef.current;
    const out = dusk(glow.current, isOutside(me.x), dt);
    setLight(sky.current, 1.5 * out);
    setLight(key.current, 0.9 * out);
    glowNearby(pool.current, glow.current, me.x, me.z, dt);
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
