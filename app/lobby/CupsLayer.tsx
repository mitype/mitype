'use client';
// Every cup in the club: drinks Bunny has served on the counter and drinks
// people have put down. A freshly served drink slides along the counter from
// Bunny's side to the customer.

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CUP_BASE, makeCup } from './houseDrink';
import { SERVE_FROM_X, type Cup } from './clubCups';

const SLIDE_MS = 900;

function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    mats.forEach((x) => x.dispose());
  });
}

/** Places a cup group (a module function, so components never write to refs they were given). */
function setX(g: THREE.Object3D, x: number) { g.position.x = x; }

function CupModel({ cup }: { cup: Cup }) {
  const obj = useMemo(() => makeCup(cup.k), [cup.k]);
  useEffect(() => () => disposeTree(obj), [obj]);
  const group = useRef<THREE.Group>(null);
  const [born] = useState(() => performance.now());
  // Freshly served: slides from Bunny's side until it reaches the customer.
  const [sliding, setSliding] = useState(!!cup.s);
  useFrame(() => {
    const g = group.current;
    if (!g || !sliding) return;
    const t = Math.min(1, (performance.now() - born) / SLIDE_MS);
    const ease = 1 - (1 - t) * (1 - t) * (1 - t);
    setX(g, SERVE_FROM_X + (cup.x - SERVE_FROM_X) * ease);
    if (t >= 1) setSliding(false);
  });
  return (
    <group ref={group} position={[sliding ? SERVE_FROM_X : cup.x, cup.y + CUP_BASE[cup.k], cup.z]}>
      <primitive object={obj} />
    </group>
  );
}

/** All cups: yours and everyone else's (by owner). */
export function CupsLayer({ mine, others }: { mine: readonly Cup[]; others: Record<string, Cup[]> }) {
  return (
    <group>
      {mine.map((c) => <CupModel key={`me:${c.id}`} cup={c} />)}
      {Object.entries(others).flatMap(([owner, cups]) => cups.map((c) => <CupModel key={`${owner}:${c.id}`} cup={c} />))}
    </group>
  );
}
