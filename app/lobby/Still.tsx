'use client';
// Marks parts of the room that never move, so they can be joined into a few
// big shapes once everything has loaded (see stillMerge.ts). Anything inside
// that does move, or whose material changes, carries userData.live.

import { useEffect, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { joinStill, rest, type Joined } from './stillMerge';

const waiting = new Set<THREE.Object3D>();
let home: THREE.Object3D | null = null;
let joined: Joined[] = [];
function setHome(o: THREE.Object3D | null) { home = o; }

export function Still({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    waiting.add(g);
    return () => { waiting.delete(g); };
  }, []);
  return <group ref={ref}>{children}</group>;
}

/** Where the joined shapes live. */
export function StillHome() {
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    setHome(ref.current);
    return () => { setHome(null); for (const j of joined) j.dispose(); joined = []; };
  }, []);
  return <group ref={ref} userData={{ veil: 'club' }} />;
}

/** Joins everything that is waiting. Called once, behind the loading screen. */
export function settleStill() {
  if (!home || !waiting.size) return;
  try {
    const j = joinStill(waiting);
    if (j.meshes.length) home.add(...j.meshes);
    const wake = [...waiting].map((g) => rest(g));
    joined.push({ ...j, dispose: () => { for (const w of wake) w(); j.dispose(); } });
  } catch { /* drawn piece by piece, as before */ }
  waiting.clear();
}
